import { describe, expect, it } from "vitest";
import { emptyUsage } from "../server/llm/usage";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import { findMoments, headlineOf, quadrantOf } from "../server/feedback/moments";
import { scoreSession, SCORE_MAX } from "../server/feedback/score";
import { eul, eun, ro } from "../shared/josa";
import { buildReport, coachPrompts, type Coach } from "../server/feedback/report";
import { closeNow, initState, step } from "../server/engine/engine";
import { resolveRules } from "../server/engine/rules";
import { getScenario } from "../server/scenarios/loader";
import type { Session, TurnLog } from "../server/session/store";
import type { FeedbackReport, SessionView } from "../shared/types";

const salary = getScenario("salary");
const rules = resolveRules(salary.rules, "rulebook");
const j = (over: Partial<Judgment> = {}): Judgment => ({ ...neutralJudgment(), ...over });

/** 판정 목록으로 엔진을 돌려 세션을 만든다 (LLM 없음) */
function sessionFrom(turns: [string, Partial<Judgment>][], goalIndex = 0): Session {
  let state = initState(salary, salary.goalOptions[goalIndex]!.target);
  const log: TurnLog[] = [];
  const history: Session["history"] = [{ speaker: "counterpart", text: salary.openingLine }];
  for (const [text, over] of turns) {
    if (state.ended) break;
    const judgment = j(over);
    const r = step(state, judgment, salary, rules);
    history.push({ speaker: "user", text }, { speaker: "counterpart", text: "(대사)" });
    log.push({
      turn: r.state.turn, userText: text, reply: "(대사)", judgment, judgeFallback: false,
      events: r.events, directive: r.directive, replySource: "llm", before: state, after: r.state,
    });
    state = r.state;
  }
  // 마칠지 묻는 데서 멈췄으면 '마치고 속마음 보기'를 누른 것으로 본다
  if (log.at(-1)?.events.askClose) state = closeNow(state, salary);
  return {
    id: "t", key: "k", scenario: salary, personality: "rulebook", goalIndex, rules, state, history, log,
    busy: false, createdAt: 0, attempt: 1, rewoundFrom: null, pastAttempts: [], safetyStop: null, usage: emptyUsage(), speech: new Map(),
  };
}

const okCoach: Coach = async (_s, found) => ({
  summary: "요약입니다.",
  moments: found.map((m) => ({
    turn: m.turn,
    innerFeeling: `속마음 ${m.turn}`,
    alternatives: [`대안 ${m.turn}-1`, `대안 ${m.turn}-2`, `대안 ${m.turn}-3`],
  })),
});

describe("밀린 순간 찾기 (코드, 결정적)", () => {
  it("발표 데모: '그럼 어쩔 수 없죠'가 스스로 물러선 순간으로 잡힌다", () => {
    const s = sessionFrom([
      ["올해는 어렵다니 아쉽네요", { emotionalOnly: true, quote: "아쉽네요" }],
      ["그럼 어쩔 수 없죠", { retreated: true, quote: "그럼 어쩔 수 없죠" }],
    ]);
    const m = findMoments(s.log, salary);
    expect(m.map((x) => [x.turn, x.kind])).toEqual([
      [1, "emotional_only"],
      [2, "retreat"],
    ]);
    expect(m[1]!.quote).toBe("그럼 어쩔 수 없죠");
    expect(m[1]!.why).toContain("5%까지 바랐는데, 요구를 스스로 거둬들였어요");
    expect(m[1]!.why).toContain("5%까지 양보할 수 있었어요");
  });

  it("인용은 항상 사용자 원문의 부분 문자열이다 (판정 인용이 틀리면 발언 전체)", () => {
    const s = sessionFrom([["음 그냥 생각해 보시라고요", { tooIndirect: true, quote: "내가 하지 않은 말" }]]);
    const [m] = findMoments(s.log, salary);
    expect(m!.quote).toBe("음 그냥 생각해 보시라고요");
  });

  it("최대 3개, 점수가 큰 순간을 고르고 턴 순서로 돌려준다", () => {
    const s = sessionFrom([
      ["a", { honorificOk: false }],
      ["b", { emotionalOnly: true }],
      ["c", { tooAggressive: true }],
      ["d", {}], // 근거·대안 없음 → missed
      ["e", { retreated: true }],
    ]);
    expect(findMoments(s.log, salary).map((m) => [m.turn, m.kind])).toEqual([
      [2, "emotional_only"],
      [3, "aggressive"],
      [5, "retreat"],
    ]);
  });

  it("목표에 못 미친 양보를 먼저 받아들이면 '너무 일찍 받아들임'이다", () => {
    const s = sessionFrom([
      ["매출 20%", { triggersMet: ["performance_evidence"], evidence: true }],
      ["그럼 그걸로 하죠", { acceptedOffer: true, quote: "그걸로 하죠" }],
    ]);
    expect(s.state.ended).toBe("agreed");
    const m = findMoments(s.log, salary, salary.goalOptions[0]!.target);
    expect(m.map((x) => [x.turn, x.kind])).toEqual([[2, "settled_early"]]);
    expect(m[0]!.why).toContain("목표(5%)에 못 미친");
    expect(m[0]!.why).toContain("5%까지 양보할 수 있었어요");
  });

  it("목표 이상을 얻고 받아들인 것은 밀린 순간이 아니다", () => {
    const s = sessionFrom(
      [
        ["매출 20%", { triggersMet: ["performance_evidence"], evidence: true }],
        ["시장 시세", { triggersMet: ["market_rate"], evidence: true }],
        ["그럼 그걸로 하죠", { acceptedOffer: true }],
      ],
      1, // 목표: 3% 이상
    );
    const goal = salary.goalOptions[1]!.target;
    if (s.state.offerLevel >= goal) {
      expect(findMoments(s.log, salary, goal).filter((m) => m.kind === "settled_early")).toEqual([]);
    }
  });

  it("양보를 받은 턴, 근거·대안이 있는 턴은 밀린 순간이 아니다", () => {
    const s = sessionFrom([
      ["매출 20%", { triggersMet: ["performance_evidence"], evidence: true }],
      ["대안", { alternativeProposed: true, triggersMet: ["alternative_proposal"] }],
    ]);
    expect(findMoments(s.log, salary)).toEqual([]);
  });

  it("조사 '로/으로'를 받침에 맞게 붙인다", () => {
    expect(ro("0%")).toBe("0%로");
    expect(ro("사과만")).toBe("사과만으로");
    expect(ro("마지못해 허락")).toBe("마지못해 허락으로");
    expect(ro("시간대 조심 약속 받기")).toBe("시간대 조심 약속 받기로");
    expect(ro("매트 설치 약속")).toBe("매트 설치 약속으로");
    expect(ro("서울")).toBe("서울로");
    expect(eun("팀장")).toBe("팀장은");
    expect(eun("어머니")).toBe("어머니는");
    expect(eul("위층 이웃")).toBe("위층 이웃을");
    expect(eul("어머니")).toBe("어머니를");
  });

  it("첫 시도 제목: 목표엔 못 미쳐도 얻어 낸 것을 먼저 말한다", () => {
    const base = { quadrant: "lose_keep" as const, agreed: true, goalMet: false, initialOffer: 0, attempts: [] };
    expect(headlineOf({ ...base, offerLevel: 4, outcomeLabel: "4%" }).text).toBe(
      "목표엔 못 미쳤지만, 4%를 얻어 내고 관계도 지켰어요.",
    );
    expect(headlineOf({ ...base, offerLevel: 2, outcomeLabel: "시간대 조심 약속", quadrant: "lose_lose" }).text).toBe(
      "시간대 조심 약속을 얻어 냈지만, 관계가 상했어요.",
    );
    expect(headlineOf({ ...base, offerLevel: 0, outcomeLabel: "0%" }).text).toBe(
      "관계는 지켰지만, 원하는 것은 얻지 못했어요.",
    );
  });

  it("되감은 시도 제목: 지난 시도와 비교한다", () => {
    const at = (attempt: number, outcomeLevel: number | null, relationship: number) => ({
      attempt, fromTurn: attempt > 1 ? 1 : null, outcomeLabel: outcomeLevel === null ? "합의 없음" : `${outcomeLevel}%`,
      outcomeLevel, agreed: outcomeLevel !== null, goalMet: false, relationship, turns: 3, score: 0,
    });
    const h = (prev: ReturnType<typeof at>, cur: ReturnType<typeof at>) =>
      headlineOf({ quadrant: "lose_keep", agreed: true, goalMet: false, offerLevel: 0, initialOffer: 0, outcomeLabel: "", attempts: [prev, cur] });
    expect(h(at(1, 0, 0), at(2, 4, 2)).text).toBe("다시 해 보니 0%에서 4%까지 올렸어요. 관계도 더 좋아졌어요.");
    expect(h(at(1, 0, 0), at(2, 3, 0)).text).toBe("다시 해 보니 0%에서 3%까지 올렸어요.");
    expect(h(at(1, null, 0), at(2, 1, 0)).text).toBe("다시 해 보니 합의 없음에서 1%까지 올렸어요.");
    expect(h(at(1, 0, 0), at(2, 0, 1)).tone).toBe("better");
    expect(h(at(1, 4, 2), at(2, 0, 0)).tone).toBe("worse");
    expect(h(at(1, 0, 0), at(2, 0, 0)).tone).toBe("same");
  });

  it("두 축 결과", () => {
    expect(quadrantOf(true, 0, 0)).toBe("win_keep");
    expect(quadrantOf(true, 0, -2)).toBe("win_lose");
    expect(quadrantOf(false, 0, 1)).toBe("lose_keep");
    expect(quadrantOf(false, 1, 0)).toBe("lose_lose");
  });
});

describe("피드백 보고서", () => {
  it("데모: 0% · 관계 0, 숨은 조건 공개(상한 5%, 조건 ✗✗✗, 속마음)", async () => {
    const s = sessionFrom([["그럼 어쩔 수 없죠", { retreated: true }]]);
    const r = await buildReport(s, okCoach);
    expect(r.outcome).toMatchObject({ agreedLabel: null, goalMet: false, ended: "no_deal", endText: "목표를 이루지 못하고 끝났어요" });
    expect(r.relationship).toMatchObject({ start: 0, end: 0 });
    expect(r.quadrant).toBe("lose_keep");
    expect(r.reveal.ceilingLabel).toBe("5%");
    expect(r.reveal.triggers.map((t) => t.met)).toEqual([false, false, false]);
    expect(r.reveal.fears).toContain("이 직원이 퇴사할까 봐");
    expect(r.moments).toHaveLength(1);
    expect(r.moments[0]).toMatchObject({ turn: 1, kind: "retreat", innerFeeling: "속마음 1" });
    expect(r.moments[0]!.alternatives).toEqual(["대안 1-1", "대안 1-2"]); // 최대 2개
    expect(r.coachFallback).toBe(false);
  });

  it("이겼지만 관계를 잃은 경우를 구분한다", async () => {
    const s = sessionFrom(
      [
        ["매출", { triggersMet: ["performance_evidence"], tooAggressive: false, honorificOk: false }],
        ["시세", { triggersMet: ["market_rate"], honorificOk: false }],
        ["대안", { triggersMet: ["alternative_proposal"], honorificOk: false }],
      ],
      1, // 목표 3%
    );
    const r = await buildReport(s, okCoach);
    expect(r.outcome.goalMet).toBe(true);
    expect(r.relationship.end).toBeLessThan(0);
    expect(r.quadrant).toBe("win_lose");
    expect(r.quadrantText).toContain("관계를 잃었어요");
  });

  it("코칭 LLM이 실패해도 기본 문구로 보고서를 만든다", async () => {
    const s = sessionFrom([["그럼 어쩔 수 없죠", { retreated: true }]]);
    const r = await buildReport(s, async () => {
      throw new Error("down");
    });
    expect(r.coachFallback).toBe(true);
    expect(r.moments[0]!.alternatives).toHaveLength(1);
    expect(r.moments[0]!.innerFeeling.length).toBeGreaterThan(0);
  });

  it("끝나지 않은 대화에는 보고서를 만들지 않는다", async () => {
    const s = sessionFrom([["매출", { triggersMet: ["performance_evidence"] }]]);
    await expect(buildReport(s, okCoach)).rejects.toThrow();
  });

  it("코칭 프롬프트에 숨은 조건과 밀린 순간이 들어간다 (서버 안에서만 쓰임)", () => {
    const s = sessionFrom([["그럼 어쩔 수 없죠", { retreated: true }]]);
    const { user } = coachPrompts(s, findMoments(s.log, salary));
    expect(user).toContain("5%");
    expect(user).toContain("퇴사");
    expect(user).toContain("turn 1");
  });
});

describe("API: 피드백은 대화가 끝난 뒤에만", () => {
  const judge: AppDeps["judge"] = async ({ utterance }) => ({
    judgment: j(utterance.includes("어쩔") ? { retreated: true } : {}),
    fallback: false,
    cached: false,
  });
  const actFake: AppDeps["act"] = async () => ({ text: "네.", source: "llm", violations: [] });

  it("진행 중이면 409, 끝나면 공개하고, 같은 보고서를 다시 준다", async () => {
    let calls = 0;
    const a = createApp({
      judge,
      act: actFake,
      coach: async (s, f) => {
        calls++;
        return okCoach(s, f);
      },
    });
    const v = (await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })).body as SessionView;
    const r0 = await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(409);
    expect(JSON.stringify(r0.body)).not.toContain("5%까지");
    expect(JSON.stringify(r0.body)).not.toContain("퇴사");

    await request(a).post(`/api/sessions/${v.sessionId}/turns`).send({ text: "음 그렇군요" }).expect(200);
    await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(409);
    await request(a).post(`/api/sessions/${v.sessionId}/turns`).send({ text: "그럼 어쩔 수 없죠" }).expect(200);
    await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(409);
    await request(a).post(`/api/sessions/${v.sessionId}/end`).expect(200);

    const r1 = (await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(200)).body as FeedbackReport;
    expect(r1.reveal.ceilingLabel).toBe("5%");
    expect(r1.moments.map((m) => m.kind)).toEqual(["missed", "retreat"]);
    const r2 = (await request(a).get(`/api/sessions/${v.sessionId}/feedback`).expect(200)).body;
    expect(r2).toEqual(r1);
    expect(calls).toBe(1);
  });
});

describe("조사: 끝의 괄호 설명은 빼고 받침을 본다", () => {
  it("조건부 허락(다음 명절 방문 약속) → 을", async () => {
    const { eul } = await import("../shared/josa");
    expect(eul("조건부 허락(다음 명절 방문 약속)")).toBe("조건부 허락(다음 명절 방문 약속)을");
    expect(eul("5%")).toBe("5%를");
  });
});

describe("채점표: 결과·관계·명확성·자신감 (코드, 결정적)", () => {
  const pts = (s: Session) => Object.fromEntries(scoreSession(s).items.map((i) => [i.key, i.points]));

  it("항목은 4개이고 배점 합은 100이다", () => {
    const card = scoreSession(sessionFrom([["그럼 어쩔 수 없죠", { retreated: true }]]));
    expect(card.items.map((i) => i.label)).toEqual(["결과", "관계", "명확성", "자신감"]);
    expect(Object.values(SCORE_MAX).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("감정만 말하면 명확성에서, 스스로 물러서면 자신감에서 깎인다", () => {
    const s = sessionFrom([
      ["올해는 어렵다니 아쉽네요", { emotionalOnly: true }],
      ["그럼 어쩔 수 없죠", { retreated: true }],
    ]);
    const p = pts(s);
    expect(p.clarity).toBe(0); // 통한 턴 0, 감정만 -5 → 0 아래로는 안 내려감
    expect(p.confidence).toBe(0); // 버틴 몫 10에서 물러섬 -10, 근거를 댄 몫 0
    expect(scoreSession(s).items.find((i) => i.key === "confidence")!.detail).toContain("스스로 물러섬 1번");
  });

  it("날카로운 말과 어긋난 말투는 관계에서 한 번에 4점씩 더 깎는다 (자신감은 그대로)", () => {
    const calm = pts(sessionFrom([["작년 성과를 정리해 왔습니다", { evidence: true }]]));
    const sharp = sessionFrom([["작년 성과를 정리해 왔습니다", { evidence: true, tooAggressive: true }]]);
    const p = pts(sharp);
    const warmth = Math.round(((sharp.state.relationship + 3) / 6) * SCORE_MAX.relationship);
    expect(p.relationship).toBe(Math.max(0, warmth - 4));
    expect(p.confidence).toBe(calm.confidence);
  });

  const item = (s: Session, key: string) => scoreSession(s).items.find((i) => i.key === key)!;

  it("근거 없이 요구만 하면 물러서지 않았어도 자신감은 반만 받고, 내 말을 인용해 까닭을 보여 준다", () => {
    const c = item(sessionFrom([["그냥 5% 주세요", { emotionalOnly: true, requestedLevel: 5 }]]), "confidence");
    expect(c.points).toBe(10);
    expect(c.detail).not.toContain("한 번도 물러서지");
    expect(c.reasons).toEqual([expect.objectContaining({ turn: 1, quote: "그냥 5% 주세요", points: 0 })]);
  });

  it("앞에서 한 말을 뒤집으면 요구를 지켰어도 자신감에서 5점 깎인다", () => {
    const s = sessionFrom([
      ["매출을 30% 올렸습니다", { evidence: true }],
      ["제가 착각했네요. 그래도 5% 주세요", { tookBack: true, emotionalOnly: true, requestedLevel: 5, quote: "제가 착각했네요" }],
    ]);
    const c = item(s, "confidence");
    expect(c.points).toBe(10); // 버티기 10 + 근거 5(2턴 중 1턴) - 5
    expect(c.reasons).toEqual([
      expect.objectContaining({ turn: 1, points: 5 }),
      { turn: 2, quote: "제가 착각했네요", text: "앞에서 한 말을 스스로 뒤집었어요", points: -5 },
    ]);
    expect(c.detail).toBe("근거나 대안을 댄 말 1번 · 앞에서 한 말을 뒤집음 1번 -5");
    expect(findMoments(s.log, salary).map((m) => m.kind)).toContain("took_back");
  });

  it("근거를 대며 버티면 자신감 만점이다", () => {
    expect(item(sessionFrom([["매출 20%", { evidence: true }], ["조건부로는요", { alternativeProposed: true }]]), "confidence").points).toBe(20);
  });

  it("상대가 언짢은 채 끝나면 관계를 지켰다고 하지 않고, 관계 점수도 깎는다", async () => {
    // 감정에만 기댄 말 3번: 관계 온도는 0 그대로, 인내심만 70 → 25
    const s = sessionFrom(Array.from({ length: 3 }, (_, i): [string, Partial<Judgment>] => [`그냥 주세요 ${i}`, { emotionalOnly: true }]));
    expect(s.state).toMatchObject({ relationship: 0, ended: null });
    s.state = closeNow(s.state, salary);
    const r = await buildReport(s, okCoach);
    expect(r.quadrant).toBe("lose_lose");
    expect(r.headline).toBe("원하는 것을 얻지 못했고, 상대가 언짢은 채로 끝났어요.");
    expect(r.quadrantText).not.toContain("관계는 지켰지만");
    const rel = item(s, "relationship");
    expect(rel.points).toBe(6);
    expect(rel.reasons.at(-1)).toMatchObject({ quote: "그냥 주세요 2", points: -4 });
  });

  it("같은 기록이면 언제나 같은 점수다", () => {
    const turns: [string, Partial<Judgment>][] = [
      ["작년 매출이 20% 늘었습니다", { evidence: true }],
      ["다른 회사 제안도 받았습니다", { evidence: true, alternativeProposed: true }],
    ];
    expect(scoreSession(sessionFrom(turns))).toEqual(scoreSession(sessionFrom(turns)));
  });
});
