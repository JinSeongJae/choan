// 도전 단계: 같은 상황에서 목표를 달성하면 더 높은 목표 단계가 열린다 (예: 연봉 5% → 7% → 10%).
// 목표만 올리면 깰 수 없으므로, 단계마다 상대의 숨은 설정(상한·인내심·새 양보 조건)을 같이 바꾼다.
// 세션을 시작할 때 고른 목표에 맞춰 "그 단계의 시나리오"를 만들어 세션에 넣는다.
// 그 뒤의 판정·연기·가드·피드백은 단계를 몰라도 그대로 동작한다.

import type { EngineRules } from "../engine/rules";
import type { Scenario } from "./schema";

type Goal = Scenario["goalOptions"][number];

/** 단계 목표를 낮은 단계부터 (1단계, 2단계, …) */
function stageGoals(s: Scenario): Goal[] {
  return s.goalOptions.filter((g) => g.stage !== undefined).sort((a, b) => a.stage! - b.stage!);
}

/**
 * 고른 목표의 단계에 맞춘 시나리오. 단계 n이면 1~n단계의 override를 차례로 쌓는다.
 * 단계가 없는 목표(연습 모드)나 1단계에 override가 없으면 원래 시나리오와 같다.
 * 원래 시나리오 객체는 바꾸지 않는다.
 */
export function scenarioForGoal(base: Scenario, goalIndex: number): Scenario {
  const goal = base.goalOptions[goalIndex];
  if (!goal) throw new Error(`없는 목표: ${goalIndex}`);
  const s = structuredClone(base);
  if (goal.stage === undefined) return s;

  for (const g of stageGoals(base)) {
    if (g.stage! > goal.stage) break;
    const o = g.override;
    if (!o) continue;
    const h = s.hidden;
    if (o.ceiling !== undefined) h.ceiling = o.ceiling;
    if (o.initialOffer !== undefined) h.initialOffer = o.initialOffer;
    if (o.initialPatience !== undefined) h.initialPatience = o.initialPatience;
    if (o.initialRelationship !== undefined) h.initialRelationship = o.initialRelationship;
    if (o.redLines) h.redLines = [...o.redLines];
    h.triggers.push(...o.addTriggers);
    h.fears.push(...o.addFears);
    h.guardKeywords.push(...o.addGuardKeywords);
  }
  return s;
}

/** 고른 목표의 단계까지 쌓인 규칙 덮어쓰기 (성격 규칙 다음에 적용한다) */
export function stageRulesFor(base: Scenario, goalIndex: number): Partial<EngineRules> {
  const goal = base.goalOptions[goalIndex];
  if (!goal || goal.stage === undefined) return {};
  const out: Partial<EngineRules> = {};
  for (const g of stageGoals(base)) {
    if (g.stage! > goal.stage) break;
    Object.assign(out, g.override?.rules ?? {});
  }
  return out;
}

/**
 * 단계 규칙을 성격까지 반영된 규칙 위에 덮는다.
 * 벌점(…Penalty)은 더 클 때만 바꾼다: 서열형처럼 원래 엄격한 성격이 단계 때문에 오히려 너그러워지지 않게.
 */
export function applyStageRules(rules: EngineRules, stage: Partial<EngineRules>): EngineRules {
  const out: EngineRules = { ...rules };
  for (const [k, v] of Object.entries(stage) as [keyof EngineRules, EngineRules[keyof EngineRules]][]) {
    if (v === undefined) continue;
    if (k.endsWith("Penalty") && typeof v === "number") {
      (out[k] as number) = Math.max(out[k] as number, v);
    } else {
      (out as unknown as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

/** 이 목표가 열리려면 먼저 달성해야 하는 목표의 인덱스. 처음부터 열려 있으면 null */
export function requiredGoalIndex(s: Scenario, goalIndex: number): number | null {
  const goal = s.goalOptions[goalIndex];
  if (!goal || goal.stage === undefined || goal.stage === 1) return null;
  const idx = s.goalOptions.findIndex((g) => g.stage === goal.stage! - 1);
  return idx >= 0 ? idx : null;
}

/** 이 목표를 달성하면 열리는 다음 단계 목표의 인덱스. 없으면 null */
export function nextGoalIndex(s: Scenario, goalIndex: number): number | null {
  const goal = s.goalOptions[goalIndex];
  if (!goal || goal.stage === undefined) return null;
  const idx = s.goalOptions.findIndex((g) => g.stage === goal.stage! + 1);
  return idx >= 0 ? idx : null;
}

/** 단계 설정이 말이 되는지 검사한다 (서버 시작 때 loader가 부른다). 문제 목록을 돌려준다. */
export function stageProblems(base: Scenario): string[] {
  const problems: string[] = [];
  const top = base.outcomeLadder.length - 1;
  base.goalOptions.forEach((g, i) => {
    if (g.stage === undefined) return;
    const s = scenarioForGoal(base, i);
    const h = s.hidden;
    const where = `목표 ${i}(${g.label})`;
    if (h.ceiling > top) problems.push(`${where}: ceiling이 결과 단계 범위를 넘습니다`);
    if (h.initialOffer > h.ceiling) problems.push(`${where}: initialOffer가 ceiling보다 큽니다`);
    if (g.target > h.ceiling) problems.push(`${where}: 목표가 그 단계의 ceiling보다 높아 깰 수 없습니다`);
    const ids = h.triggers.map((t) => t.id);
    if (new Set(ids).size !== ids.length) problems.push(`${where}: 양보 조건 id가 겹칩니다`);
  });
  return problems;
}
