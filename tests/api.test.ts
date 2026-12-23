import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import { loadScenarios } from "../server/scenarios/loader";
import type { SessionView, TurnResponse } from "../shared/types";
import { SESSION_KEY_HEADER } from "../shared/types";

// 가짜 LLM: 발언에 들어간 낱말로 판정을 정한다
function fakeJudge(map: Record<string, Partial<Judgment>>): AppDeps["judge"] {
  return async ({ utterance }) => {
    const key = Object.keys(map).find((k) => utterance.includes(k));
    return { judgment: { ...neutralJudgment(), ...(key ? map[key] : {}) }, fallback: false, cached: false };
  };
}
const fakeAct: AppDeps["act"] = async ({ directive }) => ({
  text: `(${directive.stance}) 네, 알겠습니다.`,
  source: "llm",
  violations: [],
});

const JUDGMENTS: Record<string, Partial<Judgment>> = {
  어쩔: { retreated: true },
  매출: { triggersMet: ["performance_evidence"], evidence: true, faceSaving: true },
  대안: { triggersMet: ["alternative_proposal"], alternativeProposed: true, faceSaving: true },
  시세: { triggersMet: ["market_rate"], evidence: true },
  화남: { tooAggressive: true },
};

const app = (over: Partial<AppDeps> = {}) =>
  createApp({ judge: fakeJudge(JUDGMENTS), act: fakeAct, ...over });

// ---------------------------------------------------------------- 숨은 조건 누설 검사

const FORBIDDEN_KEYS = new Set([
  "hidden", "override", "addTriggers", "addFears", "addGuardKeywords", "ceiling", "offerLevel", "unlocked", "patience", "userAnchor", "bonusesGranted", "pendingGain",
  "triggers", "fears", "redLines", "guardKeywords", "ladderPhrases", "fallbackLines",
  "directive", "judgment", "log", "events", "rules", "outcomeLadder", "initialPatience",
  "goalLevel", "mustNotReveal", "actingNotes", "stance", "allowedOffer",
]);

function allKeys(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => allKeys(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      out.push(k);
      allKeys(v, out);
    }
  }
  return out;
}

const scenarios = loadScenarios();
function hiddenStrings(): string[] {
  const out: string[] = [];
  for (const s of scenarios.values()) {
    for (const t of s.hidden.triggers) out.push(t.id, t.description);
    out.push(...s.hidden.fears, ...s.hidden.redLines, ...s.hidden.guardKeywords);
    // 도전 단계에서 더해지는 숨은 설정도
    for (const g of s.goalOptions) {
      const o = g.override;
      if (!o) continue;
      for (const t of o.addTriggers) out.push(t.id, t.description);
      out.push(...o.addFears, ...(o.redLines ?? []), ...o.addGuardKeywords);
    }
  }
  return out.filter((x) => x.length >= 2);
}

function expectNoLeak(body: unknown) {
  const keys = allKeys(body).filter((k) => FORBIDDEN_KEYS.has(k));
  expect(keys, "숨은 필드가 응답에 있음").toEqual([]);
  const text = JSON.stringify(body);
  const leaked = hiddenStrings().filter((h) => text.includes(h));
  expect(leaked, "숨은 조건 문구가 응답에 있음").toEqual([]);
}

// ---------------------------------------------------------------- 테스트

describe("API: 보안 원칙 - 대화 중 숨은 조건은 브라우저로 나가지 않는다", () => {
  it("상황 목록", async () => {
    const res = await request(app()).get("/api/scenarios").expect(200);
    expect(res.body).toHaveLength(7);
    // 모든 상황이 처음부터 열려 있고, 정해진 순서로 나온다
    expect(res.body.map((s: { id: string }) => s.id)).toEqual(["salary", "holiday", "noise", "resign", "loan", "jeonse", "wedding"]);
    expect(res.body.every((s: object) => !("unlockAfter" in s))).toBe(true);
    expectNoLeak(res.body);
  });

  it("모든 시나리오·성격·목표(도전 단계 포함)의 세션 시작 응답", async () => {
    const a = app();
    for (const s of scenarios.values()) {
      for (const p of s.personalityOptions) {
        for (let goalIndex = 0; goalIndex < s.goalOptions.length; goalIndex++) {
          const res = await request(a)
            .post("/api/sessions")
            .send({ scenarioId: s.id, personality: p, goalIndex })
            .expect(201);
          expectNoLeak(res.body);
        }
      }
    }
  });

  it("대화 턴 응답과 세션 조회 응답 (끝날 때까지 매 턴)", async () => {
    const a = app();
    const start = await request(a)
      .post("/api/sessions")
      .send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })
      .expect(201);
    const id = (start.body as SessionView).sessionId;
    for (const text of ["매출이 늘었습니다", "대안이 있습니다", "그냥 그렇다고요", "시세가 높습니다"]) {
      const turn = await request(a).post(`/api/sessions/${id}/turns`).send({ text }).expect(200);
      expectNoLeak(turn.body);
      const view = await request(a).get(`/api/sessions/${id}`).expect(200);
      expectNoLeak(view.body);
      if ((turn.body as TurnResponse).ended) break;
    }
  });
});

describe("API: 대화 흐름", () => {
  async function start(a: ReturnType<typeof app>, goalIndex = 0) {
    const res = await request(a)
      .post("/api/sessions")
      .send({ scenarioId: "salary", personality: "rulebook", goalIndex })
      .expect(201);
    return res.body as SessionView;
  }

  it("세션을 시작하면 상대의 첫 대사가 나온다", async () => {
    const v = await start(app());
    expect(v.history).toEqual([{ speaker: "counterpart", text: scenarios.get("salary")!.openingLine }]);
    expect(v).toMatchObject({ turn: 0, maxTurns: 10, mood: "neutral", ended: null, goalLabel: "5% 인상 받기" });
  });

  it("물러서면 마칠지 묻고, 직접 끝내면 '합의'라고 하지 않으며, 더 말할 수 없다", async () => {
    const a = app();
    const { sessionId } = await start(a);
    const end = () => request(a).post(`/api/sessions/${sessionId}/end`);
    await end().expect(409); // 한마디도 하지 않았으면 끝낼 수 없다
    const r = await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "그럼 어쩔 수 없죠" }).expect(200);
    expect(r.body).toMatchObject({ turn: 1, ended: null, endText: null, askClose: true });
    expectNoLeak(r.body);
    const e = await end().expect(200);
    expect(e.body).toMatchObject({ ended: "no_deal", endText: "목표를 이루지 못하고 끝났어요" });
    expectNoLeak(e.body);
    expect((await end().expect(200)).body).toEqual(e.body); // 두 번 눌러도 같다
    await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "잠깐만요" }).expect(409);
  });

  it("일부만 얻고 끝내면 얻은 만큼 알려 준다", async () => {
    const a = app();
    const { sessionId } = await start(a);
    await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "매출이 늘었습니다" }).expect(200);
    const e = await request(a).post(`/api/sessions/${sessionId}/end`).expect(200);
    expect(e.body).toMatchObject({ ended: "agreed", endText: "‘1%’로 이야기를 마무리했어요" });
  });

  it("양보를 받으면 표정이 '양보'로 바뀐다", async () => {
    const a = app();
    const { sessionId } = await start(a);
    const r = await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "매출이 늘었습니다" }).expect(200);
    expect(r.body.mood).toBe("yielding");
    const v = await request(a).get(`/api/sessions/${sessionId}`).expect(200);
    expect(v.body.history).toHaveLength(3);
  });

  it("공격적인 말을 반복하면 상대가 대화를 끊는다", async () => {
    const a = app();
    const { sessionId } = await start(a);
    let last: TurnResponse | undefined;
    for (let i = 0; i < 3; i++) {
      last = (await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "화남" }).expect(200)).body;
    }
    expect(last).toMatchObject({ ended: "walked_out", mood: "walked_out" });
  });

  it("LLM이 실패하면 502를 돌려주고 그 턴은 없던 일이 된다", async () => {
    const a = app({
      act: async () => {
        throw new Error("network down");
      },
    });
    const { sessionId } = await start(a);
    const r = await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "매출이 늘었습니다" }).expect(502);
    expect(r.body.error).toContain("다시");
    expect(r.body.error).not.toContain("network");
    const v = await request(a).get(`/api/sessions/${sessionId}`).expect(200);
    expect(v.body).toMatchObject({ turn: 0, history: [expect.anything()] });
  });

  it("같은 세션에 동시에 두 번 보내면 하나는 거절한다", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const a = app({
      act: async (input) => {
        await gate;
        return fakeAct(input);
      },
    });
    const { sessionId } = await start(a);
    const first = request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "매출" }).then((r) => r);
    await new Promise((r) => setTimeout(r, 30));
    await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "대안" }).expect(409);
    release();
    expect((await first).status).toBe(200);
  });

  it("입력 검사: 빈 말, 너무 긴 말, 없는 상황·성격·목표", async () => {
    const a = app();
    const { sessionId } = await start(a);
    await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "   " }).expect(400);
    await request(a).post(`/api/sessions/${sessionId}/turns`).send({ text: "가".repeat(501) }).expect(400);
    await request(a).post("/api/sessions").send({ scenarioId: "nope", personality: "rulebook", goalIndex: 0 }).expect(404);
    await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "face", goalIndex: 0 }).expect(400);
    await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 9 }).expect(400);
    await request(a).get("/api/sessions/unknown").expect(404);
  });
});

describe("사용량 제한 (배포용)", async () => {
  const { RateLimiter, DEFAULT_LIMITS, limitsFromEnv } = await import("../server/ratelimit");

  it("개발·테스트에서는 꺼져 있고, 배포(NODE_ENV=production)에서는 켜진다", () => {
    expect(limitsFromEnv({}).enabled).toBe(false);
    expect(limitsFromEnv({ NODE_ENV: "production" }).enabled).toBe(true);
    expect(limitsFromEnv({ NODE_ENV: "production", RATE_LIMIT: "0" }).enabled).toBe(false);
    expect(limitsFromEnv({ DAILY_AI_LIMIT: "50" }).dailyAiCalls).toBe(50);
  });

  it("IP별 횟수를 넘으면 막고, 시간이 지나면 다시 풀린다", () => {
    let t = 0;
    const l = new RateLimiter({ ...DEFAULT_LIMITS, enabled: true, perIp: { ...DEFAULT_LIMITS.perIp, custom: 2 } }, () => t);
    expect(l.check("custom", "1.1.1.1")).toBeNull();
    expect(l.check("custom", "1.1.1.1")).toBeNull();
    expect(l.check("custom", "1.1.1.1")).toContain("너무 많아요");
    expect(l.check("custom", "2.2.2.2")).toBeNull(); // 다른 사람은 상관없음
    t += DEFAULT_LIMITS.windowMs;
    expect(l.check("custom", "1.1.1.1")).toBeNull();
  });

  it("서버 전체 하루 AI 호출 상한을 넘으면 AI를 부르는 요청만 막는다", () => {
    const l = new RateLimiter({ ...DEFAULT_LIMITS, enabled: true, dailyAiCalls: 2 }, () => 0);
    expect(l.check("turn", "a")).toBeNull();
    expect(l.check("turn", "b")).toBeNull();
    expect(l.check("turn", "c")).toContain("오늘 연습 가능한 양");
    expect(l.check("session", "c")).toBeNull();
  });

  it("API에서 막히면 429와 한국어 안내를 돌려주고, AI를 부르지 않는다", async () => {
    let gen = 0;
    const limiter = new RateLimiter({ ...DEFAULT_LIMITS, enabled: true, perIp: { ...DEFAULT_LIMITS.perIp, custom: 1 } });
    const app = createApp({ limiter, generateScenario: async () => (gen++, null) });
    const body = { counterpart: "팀장", relationship: "직원과 팀장", situation: "업무가 너무 많아서 나눠 달라고 말해야 해요.", want: "업무 조정" };
    await request(app).post("/api/custom-scenarios").send(body).expect(502);
    const r = await request(app).post("/api/custom-scenarios").send(body).expect(429);
    expect(r.body.error).toContain("너무 많아요");
    expect(gen).toBe(2); // 첫 요청의 생성 2번(재시도 포함)만, 막힌 요청은 0번
  });
});

describe("API: 대화 열쇠 (번호만 알아서는 남의 대화를 못 연다)", () => {
  const K = SESSION_KEY_HEADER;

  async function begin(a: ReturnType<typeof app>) {
    const res = await request(a)
      .post("/api/sessions")
      .send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })
      .expect(201);
    return res.body as SessionView & { sessionKey: string };
  }

  it("시작할 때만 열쇠를 주고, 조회 응답에는 열쇠가 없다", async () => {
    const a = app();
    const { sessionId, sessionKey } = await begin(a);
    expect(sessionKey).toMatch(/^[\w-]{43}$/);
    const v = await request(a).get(`/api/sessions/${sessionId}`).set(K, sessionKey).expect(200);
    expect(v.body).not.toHaveProperty("sessionKey");
    expect(JSON.stringify(v.body)).not.toContain(sessionKey);
  });

  it("열쇠가 없거나 틀리면 '없는 대화'와 똑같이 404로 답한다", async () => {
    const a = app();
    const { sessionId, sessionKey } = await begin(a);
    const other = await begin(a);
    const missing = await request(a).get("/api/sessions/no-such-id").set(K, sessionKey).expect(404);
    for (const key of ["", "wrong", other.sessionKey, sessionKey.slice(0, -1)]) {
      const r = await request(a).get(`/api/sessions/${sessionId}`).set(K, key).expect(404);
      expect(r.body).toEqual(missing.body);
    }
  });

  it("열쇠 없이는 말하기·되감기·결과·역할 바꾸기·통화·음성 모두 막히고, 대화가 바뀌지 않는다", async () => {
    const a = app({ synthesize: async () => Buffer.from("mp3") });
    const { sessionId, sessionKey } = await begin(a);
    const base = `/api/sessions/${sessionId}`;
    await request(a).post(`${base}/turns`).set(K, "").send({ text: "매출이 늘었습니다" }).expect(404);
    await request(a).post(`${base}/rewind`).set(K, "").send({ turn: 1 }).expect(404);
    await request(a).get(`${base}/feedback`).set(K, "").expect(404);
    await request(a).post(`${base}/swap`).set(K, "").expect(404);
    await request(a).post(`${base}/swap/turns`).set(K, "").send({ text: "네" }).expect(404);
    await request(a).post(`${base}/swap/reflection`).set(K, "").expect(404);
    await request(a).post(`${base}/call`).set(K, "").expect(404);
    await request(a).get(`${base}/speech/0`).set(K, "").expect(404);
    const v = await request(a).get(base).set(K, sessionKey).expect(200);
    expect((v.body as SessionView).turn).toBe(0);
    await request(a).get(`${base}/speech/0`).set(K, sessionKey).expect(200);
  });
});
