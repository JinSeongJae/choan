// 도전 단계 기록 (브라우저에 저장). 대화 내용은 저장하지 않고, 상황별로 달성한 가장 높은 단계 번호만 남긴다.
// 로그인하면 계정 기록과 합쳐서 함께 저장한다 (account.ts).

import type { PublicGoal } from "../shared/types";
import { parseProgress, type Progress } from "../shared/records";

const KEY = "ttr.progress.v1";

export function loadProgress(): Progress {
  try {
    return parseProgress(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)에서는 기록 없이 동작한다
    return {};
  }
}

export function storeProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 저장에 실패해도 이번 화면에서는 그대로 보여 준다
  }
}

/** 이 상황에서 달성한 가장 높은 단계 (없으면 0) */
export function clearedStage(scenarioId: string): number {
  return loadProgress()[scenarioId] ?? 0;
}

/**
 * 단계를 달성했다고 기록한다. 더 낮은 단계를 다시 깬 경우는 그대로 둔다.
 * 이번에 처음으로 기록이 올라갔으면 true (= 다음 단계가 새로 열렸다)
 */
export function markCleared(scenarioId: string, stage: number): boolean {
  const p = loadProgress();
  if ((p[scenarioId] ?? 0) >= stage) return false;
  p[scenarioId] = stage;
  storeProgress(p);
  return true;
}

/** 1단계 이상을 깬 상황 수 (잠긴 기본 상황을 여는 데 쓴다) */
export function clearedScenarioCount(): number {
  return Object.values(loadProgress()).filter((n) => n >= 1).length;
}

/** 잠긴 기본 상황인가: 1단계를 깬 상황이 unlockAfter개 이상이어야 열린다 */
export function isScenarioLocked(s: { unlockAfter: number | null }): boolean {
  return s.unlockAfter !== null && clearedScenarioCount() < s.unlockAfter;
}

/** 목표가 잠겨 있는가: 도전 단계 n은 n-1단계를 달성해야 열린다. 연습 모드·1단계는 언제나 열려 있다 */
export function isLocked(scenarioId: string, goal: PublicGoal): boolean {
  if (goal.stage === null || goal.stage <= 1) return false;
  return clearedStage(scenarioId) < goal.stage - 1;
}
