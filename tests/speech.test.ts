import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { SessionStore } from "../server/session/store";
import { neutralJudgment } from "../server/engine/judgment";
import { speakingRate, voiceFor } from "../server/tts/voice";
import type { SpeechRequest } from "../server/tts/google";
import type { SessionView } from "../shared/types";

const fakeAct: AppDeps["act"] = async ({ directive }) => ({ text: `(${directive.stance}) 알겠어요.`, source: "llm", violations: [] });
const judge: AppDeps["judge"] = async ({ utterance }) => ({
  judgment: { ...neutralJudgment(), tooAggressive: utterance.includes("화남") },
  fallback: false,
  cached: false,
});

function setup() {
  const calls: SpeechRequest[] = [];
  const store = new SessionStore();
  const app = createApp({
    judge,
    act: fakeAct,
    store,
    synthesize: async (r) => {
      calls.push(r);
      return Buffer.from(`mp3:${r.text}`);
    },
  });
  return { app, calls, store };
}

async function start(app: ReturnType<typeof createApp>, scenarioId = "salary", personality = "rank") {
  return (await request(app).post("/api/sessions").send({ scenarioId, personality, goalIndex: 0 }).expect(201)).body as SessionView;
}

describe("상대 목소리", () => {
  it("음성 키가 없으면 세션에 voice=false, 음성 주소는 404", async () => {
    const app = createApp({ judge, act: fakeAct, synthesize: null });
    const s = await start(app);
    expect(s.voice).toBe(false);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/0`).expect(404);
  });

  it("이 대화의 상대 대사만 읽는다: 첫 대사(0번)와 대답은 되고, 내 말·없는 번호는 404", async () => {
    const { app, calls } = setup();
    const s = await start(app);
    expect(s.voice).toBe(true);
    const first = await request(app).get(`/api/sessions/${s.sessionId}/speech/0`).expect(200);
    expect(first.headers["content-type"]).toContain("audio/mpeg");
    expect(String(first.body)).toBe(`mp3:${s.history[0]!.text}`);

    await request(app).post(`/api/sessions/${s.sessionId}/turns`).send({ text: "화남 진짜 너무하시네요" }).expect(200);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/1`).expect(404); // 내 말
    await request(app).get(`/api/sessions/${s.sessionId}/speech/9`).expect(404);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/abc`).expect(404);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/2`).expect(200);
    // 짜증 난 턴의 대답은 빠르게
    expect(calls.at(-1)!.speakingRate).toBe(speakingRate("annoyed"));
    expect(calls.at(-1)!.speakingRate).toBeGreaterThan(1);
  });

  it("같은 대사를 다시 들으면 새로 만들지 않고, 글자 수를 세션 비용 기록에 남긴다", async () => {
    const { app, calls, store } = setup();
    const s = await start(app);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/0`).expect(200);
    await request(app).get(`/api/sessions/${s.sessionId}/speech/0`).expect(200);
    expect(calls).toHaveLength(1);
    const usage = store.get(s.sessionId)!.usage;
    expect(usage.ttsCalls).toBe(1);
    expect(usage.ttsChars).toBe(s.history[0]!.text.length);
  });

  it("합성이 실패하면 502와 한국어 안내 (대화는 계속할 수 있다)", async () => {
    const app = createApp({ judge, act: fakeAct, synthesize: async () => { throw new Error("quota"); } });
    const s = await start(app);
    const res = await request(app).get(`/api/sessions/${s.sessionId}/speech/0`).expect(502);
    expect(res.body.error).toContain("목소리");
    await request(app).post(`/api/sessions/${s.sessionId}/turns`).send({ text: "안녕하세요" }).expect(200);
  });

  it("목소리는 캐릭터 성별과 성격으로 고른다 (어머니는 여성, 팀장은 남성, 성격마다 다름)", () => {
    const mom = voiceFor({ ageBand: "60s", gender: "female", archetype: "부모" }, "jeong");
    const boss = voiceFor({ ageBand: "40s", gender: "unspecified", archetype: "직장 상사" }, "rulebook");
    const bossRank = voiceFor({ ageBand: "40s", gender: "unspecified", archetype: "직장 상사" }, "rank");
    expect(mom).toMatch(/^ko-KR-Chirp3-HD-/);
    expect(new Set([mom, boss, bossRank]).size).toBe(3);
  });
});
