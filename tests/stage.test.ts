import { describe, expect, it } from "vitest";
import request from "supertest";
import { loadScenarios } from "../server/scenarios/loader";
import { ScenarioSchema } from "../server/scenarios/schema";
import {
  applyStageRules,
  nextGoalIndex,
  requiredGoalIndex,
  scenarioForGoal,
  stageProblems,
  stageRulesFor,
} from "../server/scenarios/stage";
import { initState, runTurns } from "../server/engine/engine";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import { DEFAULT_RULES, resolveRules } from "../server/engine/rules";
import { judgeCacheKey } from "../server/llm/judge";
import { createApp, type AppDeps } from "../server/app";
import type { FeedbackReport, PublicScenario, SessionView } from "../shared/types";
import type { PersonalityId } from "../shared/personalities";
import type { Scenario } from "../server/scenarios/schema";

const salary = loadScenarios().get("salary")!;
const goalOf = (stage: number) => salary.goalOptions.findIndex((g) => g.stage === stage);

function rulesFor(base: Scenario, goalIndex: number, p: PersonalityId) {
  const staged = scenarioForGoal(base, goalIndex);
  return applyStageRules(resolveRules(staged.rules, p), stageRulesFor(base, goalIndex));
}

/** 주어진 조건을 한 턴에 하나씩 충족하고 매번 체면을 살려 주는 판정들 */
const play = (ids: string[]): Judgment[] =>
  ids.map((id) => ({ ...neutralJudgment(), triggersMet: [id], evidence: true, faceSaving: true }));

/** 조건 없이 체면만 살려 관계를 최대로 끌어올리는 판정 (관계 보너스를 다 받게) */
const warmUp = (n: number): Judgment[] =>
  Array.from({ length: n }, () => ({ ...neutralJudgment(), faceSaving: true, evidence: true }));

describe("도전 단계: 데이터", () => {
  it("연봉 협상은 1·2·3단계(5% → 7% → 10%)와 연습 모드 3%가 있다", () => {
    const stages = salary.goalOptions.map((g) => [g.label, g.stage ?? null]);
    expect(stages).toEqual([
      ["5% 인상 받기", 1],
      ["3% 이상 인상 받기", null],
      ["7% 인상 받기", 2],
      ["10% 인상 받기", 3],
    ]);
  });

  it("단계를 올라갈수록 상한이 오르고, 앞 단계 조건에 새 조건이 쌓인다", () => {
    const s1 = scenarioForGoal(salary, goalOf(1));
    const s2 = scenarioForGoal(salary, goalOf(2));
    const s3 = scenarioForGoal(salary, goalOf(3));
    expect([s1.hidden.ceiling, s2.hidden.ceiling, s3.hidden.ceiling]).toEqual([5, 7, 10]);
    expect(s1.hidden.triggers).toHaveLength(3);
    expect(s2.hidden.triggers).toHaveLength(5);
    expect(s3.hidden.triggers).toHaveLength(9);
    expect(s3.hidden.triggers.slice(0, 5)).toEqual(s2.hidden.triggers);
    expect(s2.hidden.initialPatience).toBeLessThan(s1.hidden.initialPatience);
  });

  it("연습 모드와 1단계는 원래 시나리오 그대로이고, 원래 객체는 바뀌지 않는다", () => {
    const before = structuredClone(salary);
    expect(scenarioForGoal(salary, 1)).toEqual(salary);
    expect(scenarioForGoal(salary, goalOf(1))).toEqual(salary);
    scenarioForGoal(salary, goalOf(3));
    expect(salary).toEqual(before);
  });

  it("잠금 순서: 1단계는 열려 있고, 2단계는 1단계, 3단계는 2단계를 달성해야 열린다", () => {
    expect(requiredGoalIndex(salary, goalOf(1))).toBeNull();
    expect(requiredGoalIndex(salary, 1)).toBeNull();
    expect(requiredGoalIndex(salary, goalOf(2))).toBe(goalOf(1));
    expect(requiredGoalIndex(salary, goalOf(3))).toBe(goalOf(2));
    expect(nextGoalIndex(salary, goalOf(1))).toBe(goalOf(2));
    expect(nextGoalIndex(salary, goalOf(3))).toBeNull();
    expect(nextGoalIndex(salary, 1)).toBeNull();
  });

  it("단계 번호가 빠지거나 목표가 상한보다 높으면 거부한다", () => {
    const gap = structuredClone(salary);
    gap.goalOptions[goalOf(2)]!.stage = 4;
    expect(ScenarioSchema.safeParse(gap).success).toBe(false);

    const tooHigh = structuredClone(salary);
    tooHigh.goalOptions[goalOf(2)]!.override!.ceiling = 6;
    expect(stageProblems(tooHigh).join()).toContain("ceiling보다 높아");

    const dup = structuredClone(salary);
    dup.goalOptions[goalOf(3)]!.override!.addTriggers.push({ id: "market_rate", description: "중복" });
    expect(stageProblems(dup).join()).toContain("겹칩니다");
  });
});

describe("도전 단계: 규칙", () => {
  it("단계 벌점은 성격 벌점보다 클 때만 덮어쓴다 (서열형이 더 너그러워지지 않게)", () => {
    const r = applyStageRules({ ...DEFAULT_RULES, aggressivePatiencePenalty: 60 }, { aggressivePatiencePenalty: 50, maxTurns: 12 });
    expect(r.aggressivePatiencePenalty).toBe(60);
    expect(r.maxTurns).toBe(12);
    expect(applyStageRules(DEFAULT_RULES, { aggressivePatiencePenalty: 50 }).aggressivePatiencePenalty).toBe(50);
  });

  it("3단계는 공격적인 말에 더 크게 깎인다", () => {
    for (const p of salary.personalityOptions) {
      const r1 = rulesFor(salary, goalOf(1), p);
      const r3 = rulesFor(salary, goalOf(3), p);
      expect(r3.aggressivePatiencePenalty).toBeGreaterThan(r1.aggressivePatiencePenalty);
      expect(r3.aggressiveRelationshipPenalty).toBeGreaterThan(r1.aggressiveRelationshipPenalty);
    }
  });
});

describe("도전 단계: 깰 수 있고, 앞 단계 방법만으로는 못 깬다", () => {
  for (const stage of [1, 2, 3]) {
    for (const p of salary.personalityOptions) {
      it(`${stage}단계 × ${p}: 모든 조건을 채우고 체면을 살리면 목표에 닿는다`, () => {
        const gi = goalOf(stage);
        const s = scenarioForGoal(salary, gi);
        const target = salary.goalOptions[gi]!.target;
        const res = runTurns(initState(s, target), play(s.hidden.triggers.map((t) => t.id)), s, rulesFor(salary, gi, p));
        const last = res.at(-1)!.state;
        expect(last.offerLevel).toBe(target);
        expect(last.ended).toBe("agreed");
      });
    }
  }

  for (const p of salary.personalityOptions) {
    it(`2단계 × ${p}: 1단계 조건만으로는 관계를 최대로 올려도 5%에서 멈춘다`, () => {
      const gi = goalOf(2);
      const s = scenarioForGoal(salary, gi);
      const ids = salary.hidden.triggers.map((t) => t.id);
      const res = runTurns(initState(s, 7), [...warmUp(3), ...play(ids)], s, rulesFor(salary, gi, p));
      const last = res.at(-1)!.state;
      expect(last.relationship).toBe(3);
      expect(last.offerLevel).toBe(5);
      expect(last.ended).not.toBe("agreed");
    });

    it(`3단계 × ${p}: 2단계까지의 조건만으로는 7%에서 멈춘다`, () => {
      const gi = goalOf(3);
      const s = scenarioForGoal(salary, gi);
      const ids = scenarioForGoal(salary, goalOf(2)).hidden.triggers.map((t) => t.id);
      const res = runTurns(initState(s, 10), [...warmUp(3), ...play(ids)], s, rulesFor(salary, gi, p));
      expect(res.at(-1)!.state.offerLevel).toBe(7);
    });
  }

  it("3단계는 관계 보너스 없이는 조건을 모두 채워도 10%에 못 닿는다 (관계도 지켜야 한다)", () => {
    const gi = goalOf(3);
    const s = scenarioForGoal(salary, gi);
    const noFace = s.hidden.triggers.map((t) => ({ ...neutralJudgment(), triggersMet: [t.id], evidence: true }));
    const res = runTurns(initState(s, 10), noFace, s, rulesFor(salary, gi, "rulebook"));
    expect(res.at(-1)!.state.offerLevel).toBe(9);
  });
});

describe("도전 단계: 명절·층간소음", () => {
  const all = loadScenarios();
  const cases = [
    { id: "holiday", labels: ["흔쾌히 허락받기", "친척들에게 대신 말해 주시게 하기", "명절에 언제 올지 편하게 정하기로 하기"] },
    { id: "noise", labels: ["매트 설치 약속 받기", "매트에 밤 시간 약속까지 받기", "연락 방법까지 정해서 마무리하기"] },
  ];

  for (const { id, labels } of cases) {
    const sc = all.get(id)!;
    const gOf = (stage: number) => sc.goalOptions.findIndex((g) => g.stage === stage);

    it(`${id}: 1·2·3단계와 연습 모드가 있고, 단계마다 상한이 1씩 오르고 조건이 하나씩 쌓인다`, () => {
      expect([1, 2, 3].map((n) => sc.goalOptions[gOf(n)]!.label)).toEqual(labels);
      expect(sc.goalOptions.filter((g) => g.stage === undefined)).toHaveLength(1);
      const staged = [1, 2, 3].map((n) => scenarioForGoal(sc, gOf(n)).hidden);
      expect(staged.map((h) => h.ceiling)).toEqual([3, 4, 5]);
      // 단계를 올리는 조건 수 = 상한 (핵심 조건은 단계를 올리지 않고 마지막 단계로 가는 길만 연다)
      expect(staged.map((h) => h.triggers.filter((t) => !t.key).length)).toEqual([3, 4, 5]);
      expect(staged[1]!.initialPatience).toBeLessThan(staged[0]!.initialPatience);
      expect(stageProblems(sc)).toEqual([]);
      // 연습 모드와 1단계는 원래 그대로
      expect(scenarioForGoal(sc, gOf(1))).toEqual(sc);
    });

    for (const stage of [1, 2, 3]) {
      for (const p of sc.personalityOptions) {
        it(`${id} ${stage}단계 × ${p}: 모든 조건을 채우면 목표에 닿는다`, () => {
          const gi = gOf(stage);
          const s = scenarioForGoal(sc, gi);
          const target = sc.goalOptions[gi]!.target;
          const res = runTurns(initState(s, target), play(s.hidden.triggers.map((t) => t.id)), s, rulesFor(sc, gi, p));
          expect(res.at(-1)!.state.offerLevel).toBe(target);
          expect(res.at(-1)!.state.ended).toBe("agreed");
        });
      }
    }

    for (const stage of [2, 3]) {
      for (const p of sc.personalityOptions) {
        it(`${id} ${stage}단계 × ${p}: 앞 단계 조건만으로는 관계를 최대로 올려도 앞 단계 목표에서 멈춘다`, () => {
          const gi = gOf(stage);
          const s = scenarioForGoal(sc, gi);
          const prev = scenarioForGoal(sc, gOf(stage - 1)).hidden.triggers.map((t) => t.id);
          const target = sc.goalOptions[gi]!.target;
          const res = runTurns(initState(s, target), [...warmUp(3), ...play(prev)], s, rulesFor(sc, gi, p));
          expect(res.at(-1)!.state.offerLevel).toBe(target - 1);
          expect(res.at(-1)!.state.ended).not.toBe("agreed");
        });
      }
    }
  }
});

describe("도전 단계: 판정 기억", () => {
  it("같은 대화라도 단계가 다르면 판정 기억 열쇠가 다르다 (조건 목록이 다르므로)", () => {
    const base = { personality: "rulebook" as const, history: [], utterance: "매출을 올렸습니다" };
    const k1 = judgeCacheKey("m", { ...base, scenario: scenarioForGoal(salary, goalOf(1)) });
    const k2 = judgeCacheKey("m", { ...base, scenario: scenarioForGoal(salary, goalOf(2)) });
    expect(k1).not.toBe(k2);
  });
});

// ---------------------------------------------------------------- API

const fakeAct: AppDeps["act"] = async ({ directive }) => ({
  text: `(${directive.stance}) 네, 알겠습니다.`,
  source: "llm",
  violations: [],
});

/** 발언에 조건 id가 들어 있으면 그 조건을 충족한 것으로 판정 (체면도 살림) */
const idJudge: AppDeps["judge"] = async ({ utterance, scenario }) => ({
  judgment: {
    ...neutralJudgment(),
    triggersMet: scenario.hidden.triggers.map((t) => t.id).filter((id) => utterance.includes(id)),
    evidence: true,
    faceSaving: true,
  },
  fallback: false,
  cached: false,
});

describe("도전 단계: API", () => {
  const app = () => createApp({ judge: idJudge, act: fakeAct, coach: async () => null });

  it("상황 목록의 목표에 단계 번호와 여는 조건(먼저 달성할 목표)만 나간다", async () => {
    const res = await request(app()).get("/api/scenarios").expect(200);
    const sal = (res.body as PublicScenario[]).find((s) => s.id === "salary")!;
    expect(sal.goals).toEqual([
      { index: 0, label: "5% 인상 받기", stage: 1, requires: null },
      { index: 1, label: "3% 이상 인상 받기", stage: null, requires: null },
      { index: 2, label: "7% 인상 받기", stage: 2, requires: 0 },
      { index: 3, label: "10% 인상 받기", stage: 3, requires: 2 },
    ]);
  });

  it("2단계를 끝까지 하면 결과에 달성 여부와 다음 단계(3단계)가 나온다", async () => {
    const a = app();
    const start = await request(a)
      .post("/api/sessions")
      .send({ scenarioId: "salary", personality: "rulebook", goalIndex: goalOf(2) })
      .expect(201);
    const view = start.body as SessionView;
    expect(view.stage).toBe(2);
    expect(view.goalIndex).toBe(goalOf(2));

    const ids = scenarioForGoal(salary, goalOf(2)).hidden.triggers.map((t) => t.id);
    for (const id of ["(인사)", "(인사)", ...ids]) {
      const t = await request(a).post(`/api/sessions/${view.sessionId}/turns`).send({ text: id }).expect(200);
      if (t.body.ended) break;
    }
    const fb = (await request(a).get(`/api/sessions/${view.sessionId}/feedback`).expect(200)).body as FeedbackReport;
    expect(fb.outcome.goalMet).toBe(true);
    expect(fb.stage).toEqual({ stage: 2, cleared: true, next: { index: goalOf(3), label: "10% 인상 받기", stage: 3 } });
    expect(fb.reveal.ceilingLabel).toBe("7%");
    expect(fb.reveal.triggers).toHaveLength(5);
  });

  it("연습 모드 목표는 결과에 단계 정보가 없다", async () => {
    const a = app();
    const start = await request(a)
      .post("/api/sessions")
      .send({ scenarioId: "salary", personality: "rulebook", goalIndex: 1 })
      .expect(201);
    const id = (start.body as SessionView).sessionId;
    expect((start.body as SessionView).stage).toBeNull();
    for (const text of ["performance_evidence", "market_rate", "alternative_proposal"]) {
      const t = await request(a).post(`/api/sessions/${id}/turns`).send({ text }).expect(200);
      if (t.body.ended) break;
    }
    const fb = (await request(a).get(`/api/sessions/${id}/feedback`).expect(200)).body as FeedbackReport;
    expect(fb.stage).toBeNull();
  });
});

describe("깰수록 열리는 기본 상황: 1단계를 깰 수 있다", () => {
  const all = loadScenarios();
  for (const id of ["resign", "loan", "jeonse", "wedding"]) {
    const sc = all.get(id)!;
    const gi = sc.goalOptions.findIndex((g) => g.stage === 1);
    for (const p of sc.personalityOptions) {
      it(`${id} × ${p}: 조건을 모두 채우면 목표에 닿고, 조건 없이 관계만으로는 못 닿는다`, () => {
        const target = sc.goalOptions[gi]!.target;
        const win = runTurns(initState(sc, target), play(sc.hidden.triggers.map((t) => t.id)), sc, rulesFor(sc, gi, p));
        expect(win.at(-1)!.state.ended).toBe("agreed");
        expect(win.at(-1)!.state.offerLevel).toBe(target);
        const warmOnly = runTurns(initState(sc, target), warmUp(5), sc, rulesFor(sc, gi, p));
        expect(warmOnly.at(-1)!.state.offerLevel).toBeLessThan(target);
      });
    }
  }
});
