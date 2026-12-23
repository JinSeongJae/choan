// 채점표: 대화 기록(규칙 엔진의 판정과 결과)만으로 점수를 매긴다. LLM을 부르지 않는다.
// 같은 기록이면 언제나 같은 점수라서, 시도끼리·지난번과 공정하게 비교할 수 있다.
//
// 항목은 결과·관계·명확성·자신감 4개.
// 깐깐하게 매긴다: 목표를 이루고, 관계를 끝까지 올리고, 숨은 조건을 전부 채우며 매 턴 말이 통하고,
// 근거를 대며 한 번도 물러서지 않고, 되감기 없이 한 번에 해내야 100점이다.

import type { MomentKind, Scorecard, ScoreItem, ScorePenalty, ScoreReason, TurnMark } from "../../shared/types";
import type { Session, TurnLog } from "../session/store";
import { allMoments, findMoments, KIND_LABEL, quoteOf } from "./moments";
import { STRAIN_TEXT, strainOf } from "./strain";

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
/** 상대가 언짢거나 떠난 채 끝나면 관계에서 깎는 점수 */
const STRAIN_COST = 4;
/** 자신감 중 근거·대안을 대며 말한 몫. 나머지는 물러서지 않고 버틴 몫 */
const CONFIDENCE_GROUND = 10;
/** 근거·대안을 댄 턴이 이만큼이면 그 몫을 다 받는다 (더 짧은 대화면 턴 수만큼) */
const GROUND_TURNS = 2;
/** 항목마다 보여 줄 까닭(내 말 인용)의 최대 개수 */
const MAX_REASONS = 4;
const MAX_QUOTE = 60;
/** 되감기 한 번마다 총점에서 깎는 점수 (최대 30) */
const REWIND_COST = 10;

/** 밀린 순간이 어느 항목의 잘못인지 */
const MOMENT_ITEM: Record<MomentKind, "clarity" | "confidence" | "relationship"> = {
  took_back: "confidence",
  too_indirect: "clarity",
  emotional_only: "clarity",
  missed: "clarity",
  retreat: "confidence",
  swayed: "confidence",
  settled_early: "confidence",
  aggressive: "relationship",
  honorific: "relationship",
};

const reasonOf = (l: TurnLog, text: string, points: number | null): ScoreReason => {
  const q = quoteOf(l);
  return { turn: l.turn, quote: q.length > MAX_QUOTE ? `${q.slice(0, MAX_QUOTE).trimEnd()}…` : q, text, points };
};
/** 점수를 깎은 말부터 고르고, 보여 줄 때는 턴 순서로 */
const pickReasons = (all: ScoreReason[]): ScoreReason[] =>
  [...all]
    .sort((a, b) => (a.points ?? 0) - (b.points ?? 0) || a.turn - b.turn)
    .slice(0, MAX_REASONS)
    .sort((a, b) => a.turn - b.turn);

const isSharp = (l: TurnLog) => l.judgment.tooAggressive || !l.judgment.honorificOk;
/** 근거나 대안을 대며 말한 턴 (상대가 기다리던 말을 한 것도 포함) */
const isGrounded = (l: TurnLog) =>
  l.judgment.evidence || l.judgment.alternativeProposed || l.events.newTriggers.length > 0;

const WAVER_TEXT: Partial<Record<MomentKind, string>> = {
  retreat: "상대가 더 양보하기 전에 스스로 물러섰어요",
  swayed: "상대의 압박에 밀려 요구를 접었어요",
  took_back: "앞에서 한 말을 스스로 뒤집었어요",
  settled_early: "목표에 못 미친 제안을 먼저 받아들였어요",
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
  // 화면에는 밀린 순간을 3개까지만 보여 주지만, 자신감과 관계는 전부 센다
  const waverAt = allMoments(s.log, sc, goal.target).filter((m) => MOMENT_ITEM[m.kind] === "confidence");
  const wavered = waverAt.length;
  const retreats = waverAt.filter((m) => m.kind === "retreat").length;
  const sharpTurns = s.log.filter(isSharp);
  const sharp = sharpTurns.length;

  // 결과: 목표를 이뤄야 만점. 못 미치면 얻어 낸 만큼만, 25점까지. 합의 없이 끝나면 0
  const ratio = agreed ? Math.min(st.offerLevel, goal.target) / Math.max(goal.target, 1) : 0;
  const outcome = goalMet ? SCORE_MAX.outcome : Math.round(OUTCOME_UNMET_MAX * ratio);

  // 관계: 끝난 관계 온도 (-3 ~ +3, +3이어야 만점). 날카로운 말·어긋난 말투는 한 번에 4점씩 더 깎는다
  const warmth = Math.round(((st.relationship + 3) / 6) * SCORE_MAX.relationship);
  // 상대가 언짢은 채 끝났으면 더 깎는다. 마지막 말이 날카로워서 그런 것이면 이미 깎았으니 두 번 깎지 않는다
  const strain = strainOf(s);
  const lastLog = s.log.at(-1);
  const strainCost = strain && lastLog && !isSharp(lastLog) ? STRAIN_COST : 0;
  const relationship = Math.max(0, warmth - SHARP_COST * sharp - strainCost);
  const relReasons = sharpTurns.map((l) =>
    reasonOf(l, l.judgment.tooAggressive ? "날카롭게 들려 관계가 나빠졌어요" : "관계에 맞지 않는 말투였어요", -SHARP_COST),
  );
  for (const l of s.log) {
    if (!isSharp(l) && l.events.relationshipDelta > 0) relReasons.push(reasonOf(l, "상대의 입장을 알아줘서 마음이 풀렸어요", null));
  }
  if (strainCost > 0) {
    // 인내심을 가장 많이 깎은 말 (같으면 나중 것)
    const worn = s.log.filter((l) => l.events.patienceDelta < 0 && !isSharp(l));
    const worst = worn.reduce<TurnLog | null>((b, l) => (!b || l.events.patienceDelta <= b.events.patienceDelta ? l : b), null);
    if (worst) {
      const why = worst.judgment.tooIndirect ? "무엇을 원하는지 분명하지 않아" : "근거 없이 사정이나 요구만 말해";
      relReasons.push(reasonOf(worst, `${why} 상대가 지쳤어요. ${STRAIN_TEXT[strain!]}`, -strainCost));
    }
  }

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

  // 자신감: 버틴 몫 10 + 근거·대안을 대며 말한 몫 10.
  // 스스로 물러서면 10점, 압박에 밀리거나 앞의 말을 뒤집거나 너무 일찍 받아들이면 5점씩 깎는다
  const groundedTurns = s.log.filter(isGrounded);
  const grounded = groundedTurns.length;
  const need = Math.max(1, Math.min(GROUND_TURNS, s.log.length));
  const ground = Math.round((CONFIDENCE_GROUND * Math.min(grounded, need)) / need);
  const hold = SCORE_MAX.confidence - CONFIDENCE_GROUND;
  const confidence = Math.max(0, hold + ground - RETREAT_COST * retreats - MOMENT_COST * (wavered - retreats));
  const logAt = new Map(s.log.map((l) => [l.turn, l]));
  const confReasons = [
    ...waverAt.map((m) => reasonOf(logAt.get(m.turn)!, WAVER_TEXT[m.kind] ?? KIND_LABEL[m.kind], m.kind === "retreat" ? -RETREAT_COST : -MOMENT_COST)),
    ...groundedTurns.slice(0, need).map((l) => reasonOf(l, "근거나 대안을 대며 말했어요", Math.round(CONFIDENCE_GROUND / need))),
  ];
  if (grounded === 0) {
    const wavers = new Set(waverAt.map((m) => m.turn));
    const bare = s.log.find((l) => l.judgment.requestedLevel !== null && !wavers.has(l.turn)) ?? s.log.find((l) => !wavers.has(l.turn));
    if (bare) confReasons.push(reasonOf(bare, "근거나 대안 없이 말해서 힘이 실리지 않았어요", 0));
  }

  const items: ScoreItem[] = [
    {
      key: "outcome",
      label: "결과",
      points: outcome,
      max: SCORE_MAX.outcome,
      reasons: [],
      detail: `${agreed ? sc.outcomeLadder[st.offerLevel] : "합의 없음"} · 목표 ${goalMet ? "달성" : "미달"} (${goal.label})`,
    },
    {
      key: "relationship",
      label: "관계",
      points: relationship,
      max: SCORE_MAX.relationship,
      reasons: pickReasons(relReasons),
      detail:
        `${signed(sc.hidden.initialRelationship)} → ${signed(st.relationship)} (+3이어야 만점)` +
        (sharp > 0 ? ` · 날카로운 말·말투 ${sharp}번 (한 번에 -${SHARP_COST})` : "") +
        (strainCost > 0 ? ` · ${strain === "walked_out" ? "상대가 대화를 끊음" : "상대가 언짢은 채 끝남"} -${strainCost}` : "") +
        (relReasons.length === 0 ? " · 마음을 풀거나 상하게 한 말이 없었어요" : ""),
    },
    {
      key: "clarity",
      label: "명확성",
      points: clarity,
      max: SCORE_MAX.clarity,
      reasons: [],
      detail:
        `숨은 조건 ${met}/${total}개 · ${turns.length}턴 중 ${good}턴이 통함` +
        (unclear > 0 ? ` · 돌려 말하거나 근거를 놓친 순간 ${unclear}번 (한 번에 -${MOMENT_COST})` : ""),
    },
    {
      key: "confidence",
      label: "자신감",
      points: confidence,
      max: SCORE_MAX.confidence,
      reasons: pickReasons(confReasons),
      detail:
        wavered === 0
          ? grounded === 0
            ? "물러서지는 않았지만, 근거나 대안이 없었어요"
            : grounded < need
              ? "물러서지 않았어요 · 근거나 대안을 한 번 더 대면 만점이에요"
              : "근거를 대며 한 번도 물러서지 않았어요"
          : [
              `근거나 대안을 댄 말 ${grounded}번`,
              ...(["retreat", "swayed", "took_back", "settled_early"] as const).flatMap((k) => {
                const n = waverAt.filter((m) => m.kind === k).length;
                return n > 0 ? [`${KIND_LABEL[k]} ${n}번 -${n * (k === "retreat" ? RETREAT_COST : MOMENT_COST)}`] : [];
              }),
            ].join(" · "),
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
