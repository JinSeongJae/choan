// 도전 단계 기록 (브라우저에만 저장). 대화 내용은 저장하지 않고, 상황별로 달성한 가장 높은 단계 번호만 남긴다.
// 나중에 로그인하면 이 기록을 계정으로 옮긴다.

import type { PublicGoal } from "../shared/types";

const KEY = "ttr.progress.v1";

type Progress = Record<string, number>;

function read(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Progress = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "number" && Number.isInteger(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)에서는 기록 없이 동작한다
    return {};
  }
}

/** 이 상황에서 달성한 가장 높은 단계 (없으면 0) */
export function clearedStage(scenarioId: string): number {
  return read()[scenarioId] ?? 0;
}

/**
 * 단계를 달성했다고 기록한다. 더 낮은 단계를 다시 깬 경우는 그대로 둔다.
 * 이번에 처음으로 기록이 올라갔으면 true (= 다음 단계가 새로 열렸다)
 */
export function markCleared(scenarioId: string, stage: number): boolean {
  const p = read();
  if ((p[scenarioId] ?? 0) >= stage) return false;
  p[scenarioId] = stage;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 저장에 실패해도 이번 화면에서는 열린 것으로 보여 준다
  }
  return true;
}

/** 목표가 잠겨 있는가: 도전 단계 n은 n-1단계를 달성해야 열린다. 연습 모드·1단계는 언제나 열려 있다 */
export function isLocked(scenarioId: string, goal: PublicGoal): boolean {
  if (goal.stage === null || goal.stage <= 1) return false;
  return clearedStage(scenarioId) < goal.stage - 1;
}
