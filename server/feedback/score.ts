// 채점표: 대화 기록(규칙 엔진의 판정과 결과)만으로 점수를 매긴다. LLM을 부르지 않는다.
// 같은 기록이면 언제나 같은 점수라서, 시도끼리·지난번과 공정하게 비교할 수 있다.
//
// 항목은 결과·관계·명확성·자신감 4개.
// 깐깐하게 매긴다: 목표를 이루고, 관계를 끝까지 올리고, 숨은 조건을 전부 채우며 매 턴 말이 통하고,
// 한 번도 물러서지 않고, 되감기 없이 한 번에 해내야 100점이다.

import type { MomentKind, Scorecard, ScoreItem, ScorePenalty, TurnMark } from "../../shared/types";
import type { Session } from "../session/store";
import { findMoments, KIND_LABEL } from "./moments";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** 항목별 배점 (합 100) */
export const SCORE_MAX = { outcome: 35, relationship: 20, clarity: 25, confidence: 20 } as const;
/** 목표에 못 미쳤을 때 결과 점수의 상한 (목표를 이뤄야만 만점) */
const OUTCOME_UNMET_MAX = 25;
/** 명확성 중 숨은 조건(상대를 움직인 말) 몫. 나머지는 통한 턴의 비율 */
const CLARITY_TRIGGERS = 15;
/** 밀린 순간 한 번마다 그 항목에서 깎는 점수 */
const MOMENT_COST = 5;
/** 스스로 물러서면 자신감에서 깎는 점수 (가장 큰 잘못이라 두 배) */
const RETREAT_COST = 10;
/** 날카로운 말·어긋난 말투 한 번마다 관계에서 깎는 점수 */
const SHARP_COST = 4;
/** 되감기 한 번마다 총점에서 깎는 점수 (최대 30) */
const REWIND_COST = 10;

/** 밀린 순간이 어느 항목의 잘못인지 */
const MOMENT_ITEM: Record<MomentKind, "clarity" | "confidence" | "relationship"> = {
  too_indirect: "clarity",
  emotional_only: "clarity",
  missed: "clarity",
  retreat: "confidence",
  swayed: "confidence",
  settled_early: "confidence",
  aggressive: "relationship",
  honorific: "relationship",
};

export function scoreSession(s: Session): Scorecard {
  const sc = s.scenario;
  const st = s.state;
  const goal = sc.goalOptions[s.goalIndex]!;
  const agreed = st.ended === "agreed";
  const goalMet = agreed && st.offerLevel >= goal.target;
  const found = findMoments(s.log, sc, goal.target);
  const countOf = (item: (typeof MOMENT_ITEM)[MomentKind]) => found.filter((m) => MOMENT_ITEM[m.kind] === item).length;
  const unclear = countOf("clarity");
  const wavered = countOf("confidence");
  const retreats = found.filter((m) => m.kind === "retreat").length;
  const sharp = countOf("relationship");

  // 결과: 목표를 이뤄야 만점. 못 미치면 얻어 낸 만큼만, 25점까지. 합의 없이 끝나면 0
  const ratio = agreed ? Math.min(st.offerLevel, goal.target) / Math.max(goal.target, 1) : 0;
  const outcome = goalMet ? SCORE_MAX.outcome : Math.round(OUTCOME_UNMET_MAX * ratio);

  // 관계: 끝난 관계 온도 (-3 ~ +3, +3이어야 만점). 날카로운 말·어긋난 말투는 한 번에 4점씩 더 깎는다
  const warmth = Math.round(((st.relationship + 3) / 6) * SCORE_MAX.relationship);
  const relationship = Math.max(0, warmth - SHARP_COST * sharp);

  const pushedAt = new Map(found.map((m) => [m.turn, KIND_LABEL[m.kind]]));
  const turns: TurnMark[] = s.log.map((l) => {
    const pushed = pushedAt.get(l.turn);
    if (pushed) return { turn: l.turn, mark: "pushed", label: pushed };
    if (l.events.offerDelta > 0) return { turn: l.turn, mark: "moved", label: "상대가 움직임" };
    if (l.events.relationshipDelta < 0) return { turn: l.turn, mark: "pushed", label: "관계가 나빠짐" };
    if (l.events.relationshipDelta > 0) return { turn: l.turn, mark: "warmed", label: "마음이 풀림" };
    return { turn: l.turn, mark: "flat", label: "변화 없음" };
  });

  // 명확성: 상대가 기다린 말(숨은 조건)을 했나 + 매 턴 말이 통했나. 돌려 말하기·감정만·놓친 근거는 한 번에 5점씩
  const total = sc.hidden.triggers.length;
  const met = sc.hidden.triggers.filter((t) => st.unlocked.includes(t.id)).length;
  const good = turns.filter((t) => t.mark === "moved" || t.mark === "warmed").length;
  const landed =
    Math.round((CLARITY_TRIGGERS * met) / Math.max(total, 1)) +
    (turns.length === 0 ? 0 : Math.round(((SCORE_MAX.clarity - CLARITY_TRIGGERS) * good) / turns.length));
  const clarity = Math.max(0, landed - MOMENT_COST * unclear);

  // 자신감: 스스로 물러서면 10점, 압박에 밀리거나 너무 일찍 받아들이면 5점씩
  const confidence = Math.max(0, SCORE_MAX.confidence - RETREAT_COST * retreats - MOMENT_COST * (wavered - retreats));

  const items: ScoreItem[] = [
    {
      key: "outcome",
      label: "결과",
      points: outcome,
      max: SCORE_MAX.outcome,
      detail: `${agreed ? sc.outcomeLadder[st.offerLevel] : "합의 없음"} · 목표 ${goalMet ? "달성" : "미달"} (${goal.label})`,
    },
    {
      key: "relationship",
      label: "관계",
      points: relationship,
      max: SCORE_MAX.relationship,
      detail:
        `${signed(sc.hidden.initialRelationship)} → ${signed(st.relationship)} (+3이어야 만점)` +
        (sharp > 0 ? ` · 날카로운 말·말투 ${sharp}번 (한 번에 -${SHARP_COST})` : ""),
    },
    {
      key: "clarity",
      label: "명확성",
      points: clarity,
      max: SCORE_MAX.clarity,
      detail:
        `숨은 조건 ${met}/${total}개 · ${turns.length}턴 중 ${good}턴이 통함` +
        (unclear > 0 ? ` · 돌려 말하거나 근거를 놓친 순간 ${unclear}번 (한 번에 -${MOMENT_COST})` : ""),
    },
    {
      key: "confidence",
      label: "자신감",
      points: confidence,
      max: SCORE_MAX.confidence,
      detail:
        wavered === 0
          ? "한 번도 물러서지 않았어요"
          : [
              retreats > 0 ? `스스로 물러섬 ${retreats}번 (한 번에 -${RETREAT_COST})` : "",
              wavered > retreats ? `밀리거나 일찍 받아들임 ${wavered - retreats}번 (한 번에 -${MOMENT_COST})` : "",
            ]
              .filter(Boolean)
              .join(" · "),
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
