import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import type { Coach } from "../server/feedback/report";
import { getScenario } from "../server/scenarios/loader";
import type { FeedbackReport, SessionView, TurnResponse } from "../shared/types";

// 발표 데모 판정표 (가짜 판정 LLM: 발언 속 낱말로 판정)
const DEMO: [string, Partial<Judgment>][] = [
  ["어쩔 수 없", { retreated: true, quote: "그럼 어쩔 수 없죠" }],
  ["4%로 하", { acceptedOffer: true, requestedLevel: 4 }],
  ["그걸로 하죠", { acceptedOffer: true }],
  ["매출", { triggersMet: ["performance_evidence"], evidence: true, faceSaving: true }],
  ["재논의", { triggersMet: ["alternative_proposal"], alternativeProposed: true, faceSaving: true }],
  ["시세", { triggersMet: ["market_rate"], evidence: true }],
];
const judge: AppDeps["judge"] = async ({ utterance }) => {
  const hit = DEMO.find(([k]) => utterance.includes(k));
  return { judgment: { ...neutralJudgment(), ...(hit?.[1] ?? {}) }, fallback: false, cached: false };
};
const act: AppDeps["act"] = async ({ directive }) => ({ text: `(${directive.stance})`, source: "llm", violations: [] });
const coach: Coach = async (_s, found) => ({
  summary: "요약",
  moments: found.map((m) => ({ turn: m.turn, innerFeeling: "속마음", alternatives: ["대안"] })),
});

async function say(a: ReturnType<typeof createApp>, id: string, text: string) {
  return (await request(a).post(`/api/sessions/${id}/turns`).send({ text }).expect(200)).body as TurnResponse;
}

/** 물러선 뒤 "여기서 마칠까요?"에서 마치기를 누른다 */
async function giveUp(a: ReturnType<typeof createApp>, id: string) {
  expect(await say(a, id, "그럼 어쩔 수 없죠")).toMatchObject({ ended: null, askClose: true });
  return (await request(a).post(`/api/sessions/${id}/end`).expect(200)).body as SessionView;
}

describe("되감기와 비교 - 발표 데모 끝까지", () => {
  it("0% · 관계 0 → (되감기) → 4% · 관계 +2", async () => {
    const a = createApp({ judge, act, coach });
    const salary = getScenario("salary");
    const start = (await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 }).expect(201)).body as SessionView;
    const id = start.sessionId;
    expect(start.attempt).toBe(1);

    // 1차 시도: "올해는 어렵다" → "그럼 어쩔 수 없죠" → 0%
    expect(start.history[0]!.text).toContain("어렵겠어요");
    const t1 = await giveUp(a, id);
    expect(t1).toMatchObject({ ended: "no_deal", turn: 1 });

    const f1 = (await request(a).get(`/api/sessions/${id}/feedback`).expect(200)).body as FeedbackReport;
    expect(f1.reveal.ceilingLabel).toBe("5%");
    expect(f1.moments.map((m) => [m.turn, m.kind])).toEqual([[1, "retreat"]]);
    expect(f1.attempts).toEqual([
      { attempt: 1, fromTurn: null, outcomeLabel: "0%", outcomeLevel: 0, agreed: false, goalMet: false, relationship: 0, turns: 1, score: 20 },
    ]);
    // 채점표: 결과 0 + 조건 0 + 관계 8(0) + 밀리지 않기 10(밀린 순간 1번) + 유효한 턴 0(1턴 중 0)
    // 결과 0 · 관계 10 (온도 0) · 명확성 0 (숨은 조건 0, 통한 턴 0) · 자신감 10 (스스로 물러섬 -10)
    expect(f1.score.items.map((i) => [i.label, i.points])).toEqual([
      ["결과", 0],
      ["관계", 10],
      ["명확성", 0],
      ["자신감", 10],
    ]);
    expect(f1.score.penalties).toEqual([]);
    expect(f1.score.turns).toEqual([{ turn: 1, mark: "pushed", label: f1.moments[0]!.kindLabel }]);
    expect(f1.headline).toBe("관계는 지켰지만, 원하는 것은 얻지 못했어요.");

    // 밀린 순간 클릭 → 1턴 직전으로 되감기
    const v2 = (await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 1 }).expect(200)).body as SessionView;
    expect(v2).toMatchObject({ attempt: 2, rewoundFrom: 1, turn: 0, ended: null });
    expect(v2.history).toEqual([{ speaker: "counterpart", text: salary.openingLine }]);
    // 되감은 뒤 진행 중에는 피드백이 다시 닫힌다
    await request(a).get(`/api/sessions/${id}/feedback`).expect(409);

    // 2차 시도: 성과 수치 + 체면 살리기 → 대안 → 시세 → 4%에서 합의
    expect((await say(a, id, "올해 매출을 20% 늘렸습니다. 팀장님도 고민 많으신 거 압니다")).turn).toBe(1);
    await say(a, id, "상반기에 재논의하는 조건은 어떨까요");
    const t3 = await say(a, id, "같은 연차 시세도 더 높습니다");
    expect(t3.ended).toBeNull();
    const t4 = await say(a, id, "좋습니다, 그럼 4%로 하죠");
    expect(t4.ended).toBe("agreed");

    const f2 = (await request(a).get(`/api/sessions/${id}/feedback`).expect(200)).body as FeedbackReport;
    const fmt = (x: FeedbackReport["attempts"][number]) =>
      `${x.outcomeLabel} · 관계 ${x.relationship > 0 ? "+" : ""}${x.relationship}`;
    expect(f2.attempts.map(fmt)).toEqual(["0% · 관계 0", "4% · 관계 +2"]);
    expect(f2.attempts[1]).toMatchObject({ attempt: 2, fromTurn: 1 });
    expect(f2.attempts[1]!.score).toBeGreaterThan(f2.attempts[0]!.score);
    expect(f2.score.total).toBe(f2.attempts[1]!.score);
    // 되감은 시도는 만점을 받을 수 없다
    expect(f2.score.penalties).toEqual([expect.objectContaining({ label: "되감기", points: -10 })]);
    expect(f2.score.total).toBeLessThanOrEqual(90);
    expect(f2.headline).toBe("다시 해 보니 0%에서 4%까지 올렸어요. 관계도 더 좋아졌어요.");
    expect(f2.headlineTone).toBe("better");
    expect(f2.reveal.triggers.every((t) => t.met)).toBe(true);
    // 얻어 낸 4%를 받아들인 것은 밀린 순간이 아니다
    expect(f2.moments.map((m) => m.turn)).not.toContain(4);
  });

  it("아무것도 얻지 못한 채 '그걸로 하죠'라고 받아들이면 물러선 순간으로 잡힌다", async () => {
    const a = createApp({ judge, act, coach });
    const v = (await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })).body as SessionView;
    expect(await say(a, v.sessionId, "네, 그걸로 하죠")).toMatchObject({ ended: null, askClose: true });
    await request(a).post(`/api/sessions/${v.sessionId}/end`).expect(200);
    const f = (await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(200)).body as FeedbackReport;
    expect(f.moments.map((m) => [m.turn, m.kind])).toEqual([[1, "retreat"]]);
    expect(f.moments[0]!.why).toContain("요구를 스스로 거둬들였어요");
  });
});

describe("되감기 규칙", () => {
  async function playTo(a: ReturnType<typeof createApp>, lines: string[]) {
    const v = (await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })).body as SessionView;
    for (const l of lines) await (l === "그럼 어쩔 수 없죠" ? giveUp(a, v.sessionId) : say(a, v.sessionId, l));
    return v.sessionId;
  }

  it("중간 턴으로 되감으면 그 턴 직전 대화·상태가 그대로 돌아온다", async () => {
    const a = createApp({ judge, act, coach });
    const id = await playTo(a, ["올해 매출 20% 늘렸어요", "음…", "그럼 어쩔 수 없죠"]);
    const v = (await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 3 }).expect(200)).body as SessionView;
    expect(v.turn).toBe(2);
    expect(v.history.map((l) => l.speaker)).toEqual(["counterpart", "user", "counterpart", "user", "counterpart"]);
    expect(v.history[1]!.text).toBe("올해 매출 20% 늘렸어요");
    expect(v.mood).toBe("neutral");
    // 같은 말을 다시 하면 같은 결과 (스냅샷 + 결정적 엔진)
    const again = await giveUp(a, id);
    expect(again).toMatchObject({ ended: "agreed", turn: 3 });
    const f = (await request(a).get(`/api/sessions/${id}/feedback`).expect(200)).body as FeedbackReport;
    expect(f.attempts.map((x) => x.outcomeLabel)).toEqual(["1%", "1%"]);
  });

  it("진행 중에는 되감을 수 없고, 없는 턴은 거절한다", async () => {
    const a = createApp({ judge, act, coach });
    const id = await playTo(a, ["올해 매출 20% 늘렸어요"]);
    await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 1 }).expect(409);
    await giveUp(a, id);
    await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 5 }).expect(409);
    await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 0 }).expect(400);
    await request(a).post(`/api/sessions/nope/rewind`).send({ turn: 1 }).expect(404);
  });

  it("여러 번 되감으면 시도가 차례로 쌓인다", async () => {
    const a = createApp({ judge, act, coach });
    const id = await playTo(a, ["그럼 어쩔 수 없죠"]);
    for (let i = 0; i < 2; i++) {
      await request(a).post(`/api/sessions/${id}/rewind`).send({ turn: 1 }).expect(200);
      await giveUp(a, id);
    }
    const f = (await request(a).get(`/api/sessions/${id}/feedback`).expect(200)).body as FeedbackReport;
    expect(f.attempts.map((x) => [x.attempt, x.fromTurn])).toEqual([[1, null], [2, 1], [3, 1]]);
  });
});
