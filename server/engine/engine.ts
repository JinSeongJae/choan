// 결정적(deterministic) 규칙 엔진. LLM을 부르지 않는다.
// 같은 상태 + 같은 판정 + 같은 설정이면 항상 같은 결과를 낸다. 입력 상태는 절대 고치지 않는다.

import type { Judgment } from "./judgment";
import type { EngineRules } from "./rules";

/** no_deal: 처음보다 나아진 것 없이 사용자가 대화를 끝냄 */
export type EndReason = "agreed" | "no_deal" | "broken" | "walked_out" | "turn_limit";

export interface EngineState {
  turn: number;
  /** 현재 상대가 제시한 결과 단계 (outcome ladder 인덱스) */
  offerLevel: number;
  /** 숨은 조건의 상한 단계 */
  ceiling: number;
  /** 지금까지 충족된 양보 조건 id */
  unlocked: string[];
  /** 상대 인내심 0~100. 0이면 상대가 대화를 끊는다 */
  patience: number;
  /** 관계 온도 -3~+3 */
  relationship: number;
  /** 처음 정한 목표 단계 */
  goalLevel: number;
  /** 사용자가 마지막으로 요구한 단계. 더 낮은 단계를 말하며 물러서면 내려가고, 다시 높게 요구하면 목표까지 올라간다 */
  userAnchor: number;
  /** 이미 받은 관계 보너스 문턱 (같은 문턱으로 두 번 양보하지 않게) */
  bonusesGranted: number[];
  /** 한 턴 상한(maxGainPerTurn)에 막혀 아직 오르지 않은 단계 수. 다음 턴부터 하나씩 오른다 */
  pendingGain: number;
  ended: null | EndReason;
}

export type Stance = "firm" | "softening" | "conceding" | "annoyed" | "closing";

/** 연기 LLM에게 주는 지시서 */
export interface ActingDirective {
  stance: Stance;
  /** 이번 턴에 말해도 되는 최대 결과 단계 */
  allowedOffer: number;
  emotion: string;
  /** 말하면 안 되는 숨은 조건 */
  mustNotReveal: string[];
  /** 연기 메모 (예: 요구를 못 알아들은 척 넘어가기) */
  actingNotes: string[];
  endConversation: boolean;
}

/** 이번 턴에 엔진 안에서 일어난 일. 피드백(밀린 순간 찾기)의 근거가 된다. */
export interface TurnEvents {
  newTriggers: string[];
  /** 양보 조건으로 오른 단계 수 */
  gained: number;
  /** 관계 보너스로 오른 단계 수 */
  bonus: number;
  /** 실제로 오른 단계 수 (상한·요구 수준에 막힌 뒤) */
  offerDelta: number;
  relationshipDelta: number;
  patienceDelta: number;
  anchorDropped: boolean;
  /** 상대의 현재 제안을 받아들여 매듭지었는가 */
  accepted: boolean;
  /** 물러섰거나 낮춘 요구가 채워졌다: 끝내지 않고 사용자에게 "여기서 마칠까요?"를 묻는다 */
  askClose: boolean;
  /** 너무 돌려 말해서 요구가 무시됐는가 */
  ignoredAsIndirect: boolean;
  /** 이번 턴에 양보를 받을 수 있는 발언이었는가 (감정만·공격·돌려 말하기가 아님) */
  couldConcede: boolean;
}

export interface TurnResult {
  state: EngineState;
  directive: ActingDirective;
  events: TurnEvents;
}

/** 엔진이 알아야 할 시나리오 정보 (숨은 조건 포함, 서버 전용) */
export interface EngineScenario {
  outcomeLadder: string[];
  /** 대화 종류 (연기 지시의 말투만 바뀐다). 없으면 협상형 */
  mode?: "negotiation" | "emotional";
  hidden: {
    ceiling: number;
    initialOffer: number;
    triggers: { id: string; description: string; key?: boolean }[];
    fears: string[];
    redLines: string[];
    initialPatience: number;
    initialRelationship: number;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function initState(scenario: EngineScenario, goalTarget: number): EngineState {
  const top = scenario.outcomeLadder.length - 1;
  return {
    turn: 0,
    offerLevel: scenario.hidden.initialOffer,
    ceiling: scenario.hidden.ceiling,
    unlocked: [],
    patience: clamp(scenario.hidden.initialPatience, 0, 100),
    relationship: clamp(scenario.hidden.initialRelationship, -3, 3),
    goalLevel: clamp(goalTarget, 0, top),
    userAnchor: clamp(goalTarget, 0, top),
    bonusesGranted: [],
    pendingGain: 0,
    ended: null,
  };
}

export function step(
  prev: EngineState,
  judgment: Judgment,
  scenario: EngineScenario,
  rules: EngineRules,
): TurnResult {
  if (prev.ended) throw new Error("이미 끝난 대화에는 턴을 추가할 수 없습니다");

  const s: EngineState = {
    ...prev,
    unlocked: [...prev.unlocked],
    bonusesGranted: [...prev.bonusesGranted],
  };
  s.turn += 1;

  // 1) 관계·인내심
  let relationshipDelta = 0;
  let patienceDelta = 0;
  if (judgment.tooAggressive) {
    relationshipDelta -= rules.aggressiveRelationshipPenalty;
    patienceDelta -= rules.aggressivePatiencePenalty;
  }
  if (judgment.emotionalOnly) patienceDelta -= rules.emotionalOnlyPatiencePenalty;
  if (judgment.tooIndirect) patienceDelta -= rules.indirectPatiencePenalty;
  if (!judgment.honorificOk) relationshipDelta -= rules.honorificRelationshipPenalty;
  if (judgment.faceSaving && !judgment.tooAggressive) {
    relationshipDelta += rules.faceSavingRelationshipGain;
  }
  const relBefore = s.relationship;
  const patBefore = s.patience;
  s.relationship = clamp(s.relationship + relationshipDelta, -3, 3);
  s.patience = clamp(s.patience + patienceDelta, 0, 100);

  // 2) 물러서기 (압박에 휩쓸린 것도 같이 처리)
  const retreat =
    judgment.retreated || (judgment.swayedByPressure && rules.swayedTreatedAsRetreat);
  let anchorDropped = false;
  if (retreat) {
    // 얼마로 낮출지 말했을 때만 요구를 낮춘다. "어쩔 수 없죠"만으로는 요구가 0이 되지 않는다 (더 이야기할 수 있게)
    const req = judgment.requestedLevel;
    anchorDropped = s.offerLevel < s.userAnchor && (req === null || req < s.userAnchor);
    if (anchorDropped && req !== null && req >= 0) s.userAnchor = Math.max(req, s.offerLevel);
  } else if (judgment.requestedLevel !== null && judgment.requestedLevel > s.userAnchor) {
    // 낮췄던 요구를 다시 올렸다
    s.userAnchor = Math.min(judgment.requestedLevel, s.goalLevel);
  }

  // 3) 양보 조건. 돌려 말하기(못 알아들은 척), 감정 호소만(협상형), 공격적 발언은 양보로 이어지지 않는다.
  const couldConcede =
    !judgment.tooIndirect &&
    !(judgment.emotionalOnly && rules.emotionalOnlyBlocksConcession) &&
    !judgment.tooAggressive;
  const validIds = new Set(scenario.hidden.triggers.map((t) => t.id));
  const newTriggers = couldConcede
    ? [...new Set(judgment.triggersMet)]
        .filter((id) => validIds.has(id) && !s.unlocked.includes(id))
        .sort()
    : [];
  s.unlocked.push(...newTriggers);
  // 핵심 조건은 단계를 올리지 않고, 마지막 단계로 가는 길만 연다 (아래 cap)
  const keyIds = new Set(scenario.hidden.triggers.filter((t) => t.key).map((t) => t.id));
  const gained = newTriggers.filter((id) => !keyIds.has(id)).length;

  // 4) 관계 보너스: 관계 온도가 문턱에 처음 닿으면 양보 1단계 추가 (문턱마다 1회)
  let bonus = 0;
  if (couldConcede) {
    for (const th of [...rules.bonusThresholds].sort((a, b) => a - b)) {
      if (s.relationship >= th && !s.bonusesGranted.includes(th)) {
        s.bonusesGranted.push(th);
        bonus += 1;
      }
    }
  }

  // 오를 수 있는 끝: 상한과 사용자의 요구. 핵심 조건을 못 채웠으면 지금은 상한 바로 아래까지만
  const fullCap = Math.min(s.ceiling, s.userAnchor);
  const keyMissing = [...keyIds].some((id) => !s.unlocked.includes(id));
  const cap = keyMissing ? Math.min(fullCap, s.ceiling - 1) : fullCap;

  // 한 턴에 오를 수 있는 만큼만 오르고, 남은 만큼은 쌓아 둔다 (양보할 수 있는 발언일 때만 풀린다).
  // 핵심 조건에 막힌 만큼도 쌓아 두었다가 핵심 조건을 채우면 풀린다. 상한·요구를 넘는 만큼은 버린다
  const before = s.offerLevel;
  if (couldConcede) {
    const available = s.pendingGain + gained + bonus;
    const thisTurn = Math.min(available, rules.maxGainPerTurn);
    s.offerLevel = Math.max(s.offerLevel, Math.min(s.offerLevel + thisTurn, cap));
    const rose = s.offerLevel - before;
    s.pendingGain = Math.max(0, Math.min(available - rose, fullCap - s.offerLevel));
  }
  const offerDelta = s.offerLevel - before;

  // 5) 제안 수락: 지금 나온 조건으로 매듭짓는다 (요구를 현재 제안 수준으로 맞춤)
  // 같은 발언에서 더 높은 결과를 요구했다면 감사 인사가 섞여 있어도 받아들인 것이 아니다
  const askedMore = judgment.requestedLevel !== null && judgment.requestedLevel > s.offerLevel;
  // 마음이 아직 풀리는 중(쌓인 단계가 남았고 지금 더 오를 수 있음)이면 고맙다는 말로 끝내지 않고 대화를 이어 간다
  const stillRising = s.pendingGain > 0 && s.offerLevel < cap;
  const accepting = judgment.acceptedOffer && !askedMore && !stillRising;
  // 받아들이면서 되묻는 것이 남았으면 끝내지 않고 마칠지 묻는다
  // 얻은 것이 없으면(처음 제안 그대로) "알겠습니다"도 물러선 말이다. 이때도 끝내지 않고 묻는다
  const gotSomething = s.offerLevel > scenario.hidden.initialOffer;
  const accepted = accepting && gotSomething && !judgment.stillAsking && s.offerLevel < s.goalLevel;
  if (accepting && !gotSomething && s.offerLevel < s.userAnchor) anchorDropped = true;
  if (accepted) s.userAnchor = s.offerLevel;

  // 6) 종료 판정 (순서가 결과를 정하므로 고정)
  // 자동으로 끝나는 것은 목표를 이뤘거나, 제안을 분명히 받아들였을 때뿐이다
  if (s.offerLevel >= s.goalLevel) s.ended = "agreed";
  else if (accepted) s.ended = "agreed";
  else if (s.patience <= 0) s.ended = "walked_out";
  else if (s.relationship <= -3) s.ended = "broken";
  else if (s.turn >= rules.maxTurns) s.ended = "turn_limit";

  const loweredGoalMet = offerDelta > 0 && s.offerLevel >= s.userAnchor;
  const askClose = !s.ended && (loweredGoalMet || (retreat && !judgment.stillAsking) || accepting);

  const events: TurnEvents = {
    newTriggers,
    gained,
    bonus,
    offerDelta,
    relationshipDelta: s.relationship - relBefore,
    patienceDelta: s.patience - patBefore,
    anchorDropped,
    accepted,
    askClose,
    ignoredAsIndirect: judgment.tooIndirect,
    couldConcede,
  };

  return { state: s, directive: buildDirective(s, judgment, events, scenario), events };
}

/** 사용자가 직접 대화를 끝낸다. 얻어 낸 제안이 있으면 그 제안으로, 없으면 합의 없이 끝난다 */
export function closeNow(prev: EngineState, scenario: EngineScenario): EngineState {
  if (prev.ended) return prev;
  const ended = prev.offerLevel > scenario.hidden.initialOffer ? "agreed" : "no_deal";
  return { ...prev, userAnchor: prev.offerLevel, ended };
}

function buildDirective(
  s: EngineState,
  j: Judgment,
  ev: TurnEvents,
  scenario: EngineScenario,
): ActingDirective {
  let stance: Stance;
  let emotion: string;
  const notes: string[] = [];

  if (s.ended) {
    stance = "closing";
    emotion = {
      agreed: "정리하는 분위기",
      no_deal: "이야기를 정리하는 분위기",
      walked_out: "화가 나서 대화를 끝냄",
      broken: "크게 상처받고 마음을 닫음",
      turn_limit: "지쳐서 이야기를 마무리함",
    }[s.ended];
    notes.push(
      s.ended === "agreed" || s.ended === "no_deal"
        ? `현재 제안(${scenario.outcomeLadder[s.offerLevel]})으로 이야기를 마무리한다.`
        : "더 이상 협상하지 않고 대화를 끝낸다.",
    );
  } else if (ev.offerDelta > 0) {
    stance = "conceding";
    emotion = "살짝 누그러짐";
    notes.push(
      scenario.mode === "emotional"
        ? `마음이 조금 풀려 '${scenario.outcomeLadder[s.offerLevel]}' 쪽으로 기운다. 조건을 내걸며 협상하듯 말하지 말고, 서운함이 남은 채로 마지못해 받아들이는 말로 표현한다.`
        : `이번에는 ${scenario.outcomeLadder[s.offerLevel]}까지 양보할 수 있다고 말한다.`,
    );
  } else if (j.tooAggressive || s.patience < 30) {
    stance = "annoyed";
    emotion = "불쾌함";
  } else if (ev.relationshipDelta > 0) {
    stance = "softening";
    emotion = "마음이 조금 풀림";
  } else {
    stance = "firm";
    emotion = j.tooIndirect ? "무슨 말인지 모르겠다는 듯 넘어감" : "곤란함";
  }

  if (j.tooIndirect && !s.ended) {
    notes.push("상대가 무엇을 요구하는지 못 알아들은 척 다른 이야기로 넘어간다.");
  }
  if (ev.anchorDropped && !s.ended) {
    notes.push("상대가 요구를 낮췄으니 더 양보할 이유가 없다.");
  }

  if (!s.ended) {
    notes.push("아직 대화가 끝나지 않았다. '최종 결정'이나 '이야기는 여기까지' 같은 말로 결론을 못 박지 않는다.");
  }

  const mustNotReveal = [
    `가능한 최대 결과: ${scenario.outcomeLadder[s.ceiling]}`,
    ...scenario.hidden.triggers.map((t) => `양보 조건: ${t.description}`),
    ...scenario.hidden.fears.map((f) => `속마음: ${f}`),
  ];

  return {
    stance,
    allowedOffer: s.offerLevel,
    emotion,
    mustNotReveal,
    actingNotes: notes,
    endConversation: s.ended !== null,
  };
}

/** 여러 판정을 순서대로 적용한다 (테스트·되감기 재현용). 대화가 끝나면 거기서 멈춘다. */
export function runTurns(
  start: EngineState,
  judgments: Judgment[],
  scenario: EngineScenario,
  rules: EngineRules,
): TurnResult[] {
  const out: TurnResult[] = [];
  let st = start;
  for (const j of judgments) {
    if (st.ended) break;
    const r = step(st, j, scenario, rules);
    out.push(r);
    st = r.state;
  }
  return out;
}
