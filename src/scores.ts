// 채점표 기록 (브라우저에만 저장). 상황·목표마다 지난번 점수와 최고 점수만 남긴다. 대화 내용은 저장하지 않는다.

// v2: 채점 항목을 결과·관계·명확성·자신감으로 바꾸며 점수 체계가 달라져, 예전(v1) 기록과는 비교하지 않는다
const KEY = "ttr.scores.v2";
const OLD_KEYS = ["ttr.scores.v1"];

export interface ScoreRecord {
  last: number;
  best: number;
}
type Scores = Record<string, ScoreRecord>;

function load(): Scores {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Scores) : {};
  } catch {
    return {};
  }
}

const keyOf = (scenarioId: string, goalIndex: number) => `${scenarioId}:${goalIndex}`;

/** 채점 기록을 모두 지운다 (로그아웃·탈퇴할 때) */
export function clearScores() {
  try {
    localStorage.removeItem(KEY);
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다
  }
}

/** 이번 점수를 남기고, 남기기 전의 기록(처음이면 null)을 돌려준다 */
export function recordScore(scenarioId: string, goalIndex: number, score: number): ScoreRecord | null {
  const all = load();
  const k = keyOf(scenarioId, goalIndex);
  const before = all[k] ?? null;
  all[k] = { last: score, best: Math.max(score, before?.best ?? 0) };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // 저장하지 못해도 이번 화면은 그대로 보여 준다
  }
  return before;
}
