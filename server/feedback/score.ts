// 채점표: 대화 기록(규칙 엔진의 판정과 결과)만으로 점수를 매긴다. LLM을 부르지 않는다.
// 같은 기록이면 언제나 같은 점수라서, 시도끼리·지난번과 공정하게 비교할 수 있다.
//
// 깐깐하게 매긴다: 목표를 이루고, 숨은 조건을 전부 채우고, 관계를 끝까지 올리고,
// 한 번도 밀리지 않고, 매 턴 상대를 움직이고, 되감기 없이 한 번에 해내야 100점이다.

import type { Scorecard, ScoreItem, ScorePenalty, TurnMark } from "../../shared/types";
import type { Session } from "../session/store";
import { findMoments, KIND_LABEL } from "./moments";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** 항목별 배점 (합 100) */
export const SCORE_MAX = { outcome: 30, moves: 25, relationship: 15, composure: 15, focus: 15 } as const;
/** 목표에 못 미쳤을 때 결과 점수의 상한 (목표를 이뤄야만 만점) */
const OUTCOME_UNMET_MAX = 20;
/** 밀린 순간 한 번마다 깎는 점수 */
const MOMENT_COST = 5;
/** 되감기 한 번마다 총점에서 깎는 점수 (최대 30) */
const REWIND_COST = 10;

export function scoreSession(s: Session): Scorecard {
  const sc = s.scenario;
  const st = s.state;
  const goal = sc.goalOptions[s.goalIndex]!;
  const agreed = st.ended === "agreed";
  const goalMet = agreed && st.offerLevel >= goal.target;
  const found = findMoments(s.log, sc, goal.target);

  // 결과: 목표를 이뤄야 만점. 못 미치면 얻어 낸 만큼만, 20점까지. 합의 없이 끝나면 0
  const ratio = agreed ? Math.min(st.offerLevel, goal.target) / Math.max(goal.target, 1) : 0;
  const outcome = goalMet ? SCORE_MAX.outcome : Math.round(OUTCOME_UNMET_MAX * ratio);

  // 상대를 움직인 말: 숨은 조건을 몇 개 채웠나 (핵심 조건 포함)
  const total = sc.hidden.triggers.length;
  const met = sc.hidden.triggers.filter((t) => st.unlocked.includes(t.id)).length;
  const moves = Math.round((SCORE_MAX.moves * met) / Math.max(total, 1));

  // 관계: 끝난 관계 온도 (-3 ~ +3). +3이어야 만점
  const relationship = Math.round(((st.relationship + 3) / 6) * SCORE_MAX.relationship);

  // 밀리지 않기: 밀린 순간(놓친 기회 포함)마다 5점씩
  const composure = Math.max(0, SCORE_MAX.composure - MOMENT_COST * found.length);

  const pushedAt = new Map(found.map((m) => [m.turn, KIND_LABEL[m.kind]]));
  const turns: TurnMark[] = s.log.map((l) => {
    const pushed = pushedAt.get(l.turn);
    if (pushed) return { turn: l.turn, mark: "pushed", label: pushed };
    if (l.events.offerDelta > 0) return { turn: l.turn, mark: "moved", label: "상대가 움직임" };
    if (l.events.relationshipDelta < 0) return { turn: l.turn, mark: "pushed", label: "관계가 나빠짐" };
    if (l.events.relationshipDelta > 0) return { turn: l.turn, mark: "warmed", label: "마음이 풀림" };
    return { turn: l.turn, mark: "flat", label: "변화 없음" };
  });

  // 유효한 턴: 상대를 움직이거나 마음을 푼 턴의 비율 (헛돈 턴, 밀린 턴은 깎임)
  const good = turns.filter((t) => t.mark === "moved" || t.mark === "warmed").length;
  const focus = turns.length === 0 ? 0 : Math.round((SCORE_MAX.focus * good) / turns.length);

  const items: ScoreItem[] = [
    {
      key: "outcome",
      label: "결과",
      points: outcome,
      max: SCORE_MAX.outcome,
      detail: `${agreed ? sc.outcomeLadder[st.offerLevel] : "합의 없음"} · 목표 ${goalMet ? "달성" : "미달"} (${goal.label})`,
    },
    { key: "moves", label: "상대를 움직인 말", points: moves, max: SCORE_MAX.moves, detail: `숨은 조건 ${met}/${total}개 채움` },
    {
      key: "relationship",
      label: "관계",
      points: relationship,
      max: SCORE_MAX.relationship,
      detail: `${signed(sc.hidden.initialRelationship)} → ${signed(st.relationship)} (+3이어야 만점)`,
    },
    {
      key: "composure",
      label: "밀리지 않기",
      points: composure,
      max: SCORE_MAX.composure,
      detail: found.length === 0 ? "밀린 순간 없음" : `밀린 순간 ${found.length}번 (한 번에 -${MOMENT_COST})`,
    },
    {
      key: "focus",
      label: "유효한 턴",
      points: focus,
      max: SCORE_MAX.focus,
      detail: `${turns.length}턴 중 ${good}턴에서 상대를 움직이거나 마음을 풀었어요`,
    },
  ];

  const rewinds = s.attempt - 1;
  const penalties: ScorePenalty[] =
    rewinds > 0
      ? [
          {
            label: "되감기",
            points: -Math.min(30, REWIND_COST * rewinds),
            detail: `${rewinds}번 되감았어요 (한 번에 -${REWIND_COST}). 한 번에 해내야 만점이에요`,
          },
        ]
      : [];

  const sum = items.reduce((n, i) => n + i.points, 0) + penalties.reduce((n, p) => n + p.points, 0);
  return { total: Math.max(0, sum), items, penalties, turns };
}
