// 서버는 처리했는데 응답만 끊긴 경우: 같은 턴 번호로 다시 보내도 턴을 두 번 쓰지 않는다
import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment } from "../server/engine/judgment";

const judge = () => vi.fn<AppDeps["judge"]>(async () => ({ judgment: { ...neutralJudgment(), triggersMet: ["performance_evidence"] }, fallback: false, cached: false }));
let n = 0;
const act: AppDeps["act"] = async () => ({ text: `대답 ${++n}`, source: "llm", violations: [] });

async function begin(over: Partial<AppDeps>) {
  const a = createApp({ admin: null, act, ...over });
  const s = await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 }).expect(201);
  const base = `/api/sessions/${s.body.sessionId}`;
  return { a, base, max: s.body.maxTurns as number, say: (text: string, turn?: number) => request(a).post(`${base}/turns`).send({ text, turn }) };
}

describe("응답이 끊긴 턴 다시 보내기", () => {
  it("이미 처리한 턴이면 같은 대답을 주고 턴·기록·AI 호출이 늘지 않는다", async () => {
    const j = judge();
    const { a, base, say } = await begin({ judge: j });
    const first = await say("매출이 늘었어요", 1).expect(200);
    expect(first.body).not.toHaveProperty("replayOf");
    const again = await say("매출이 많이 늘었어요", 1).expect(200);
    expect(again.body).toEqual({ ...first.body, replayOf: "매출이 늘었어요" });
    expect(j).toHaveBeenCalledTimes(1);
    const v = await request(a).get(base).expect(200);
    expect(v.body.turn).toBe(1);
    expect(v.body.history).toHaveLength(3);
    // 다음 턴은 평소처럼 이어진다
    expect((await say("다음 말", 2).expect(200)).body.turn).toBe(2);
  });

  it("마지막 턴의 응답이 끊겨도 끝난 결과를 다시 받는다", async () => {
    const { say, max } = await begin({ judge: async () => ({ judgment: neutralJudgment(), fallback: false, cached: false }) });
    let last;
    for (let t = 1; t <= max; t++) {
      last = await say("그렇군요", t).expect(200);
      if (last.body.ended) break;
    }
    expect(last!.body.ended).not.toBeNull();
    const again = await say("그렇군요", last!.body.turn).expect(200);
    expect(again.body.ended).toBe(last!.body.ended);
    await say("그렇군요").expect(409);
  });

  it("AI가 실패한 턴은 처리된 것이 아니라서, 같은 번호로 새로 처리한다", async () => {
    const j = judge();
    j.mockRejectedValueOnce(new Error("503"));
    const { say } = await begin({ judge: j });
    await say("매출이 늘었어요", 1).expect(502);
    const r = await say("매출이 늘었어요", 1).expect(200);
    expect(r.body.turn).toBe(1);
    expect(r.body).not.toHaveProperty("replayOf");
  });

  it("안전 안내의 응답이 끊겨도 안내를 다시 받는다", async () => {
    const { say } = await begin({ judge: async () => ({ judgment: { ...neutralJudgment(), risk: "self_harm" }, fallback: false, cached: false }) });
    const first = await say("돌려 말한 위험 신호", 1).expect(200);
    expect(first.body.safety).not.toBeNull();
    expect((await say("다시", 1).expect(200)).body).toEqual(first.body);
  });

  it("빈 말과 잘못된 턴 번호는 그대로 거절한다", async () => {
    const { say } = await begin({ judge: judge() });
    await say("   ", 1).expect(400);
    await say("네", 0).expect(400);
  });

  it("역할 바꾸기도 턴을 두 번 쓰지 않는다", async () => {
    const swapActor = vi.fn(async () => ({ reply: "네.", risk: "none" as const, done: false }));
    const { a, base, say, max } = await begin({ judge: async () => ({ judgment: neutralJudgment(), fallback: false, cached: false }), swapActor });
    for (let t = 1; t <= max; t++) if ((await say("그렇군요", t).expect(200)).body.ended) break;
    await request(a).post(`${base}/swap`).expect(201);
    const turn = (text: string, t: number) => request(a).post(`${base}/swap/turns`).send({ text, turn: t });
    const first = await turn("안 됩니다", 1).expect(200);
    const calls = swapActor.mock.calls.length;
    expect((await turn("안 됩니다", 1).expect(200)).body).toEqual(first.body);
    expect(swapActor).toHaveBeenCalledTimes(calls);
    expect((await turn("그래도요", 2).expect(200)).body.turn).toBe(2);
  });
});

describe("되감기 응답이 끊긴 경우", () => {
  const neutral: AppDeps["judge"] = async () => ({ judgment: neutralJudgment(), fallback: false, cached: false });
  async function finished() {
    const g = await begin({ judge: neutral });
    for (let t = 1; t <= g.max; t++) if ((await g.say("그렇군요", t).expect(200)).body.ended) break;
    return { ...g, rewind: (turn: number, attempt?: number) => request(g.a).post(`${g.base}/rewind`).send({ turn, attempt }) };
  }

  it("같은 순간을 다시 누르면 되감은 화면을 다시 주고, 시도 횟수는 늘지 않는다", async () => {
    const { rewind, say } = await finished();
    const first = await rewind(2, 1).expect(200);
    expect(first.body).toMatchObject({ attempt: 2, rewoundFrom: 2, turn: 1 });
    expect((await rewind(2, 1).expect(200)).body).toEqual(first.body);
    // 다른 순간을 누르면 어디로 되감았는지 알려 준다
    expect((await rewind(1, 1).expect(409)).body.error).toContain("2턴");
    // 새로 말한 뒤에는 옛 화면의 되감기를 받지 않는다
    await say("다시 말해 볼게요", 2).expect(200);
    await rewind(2, 1).expect(409);
  });
});

describe("너무 큰 요청", () => {
  it("서버 오류가 아니라 너무 길다고 알려 준다", async () => {
    const { say } = await begin({ judge: judge() });
    expect((await say("가".repeat(7000), 1).expect(413)).body.error).toContain("너무 길어요");
  });
});
