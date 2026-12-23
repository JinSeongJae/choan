// 엔진 기록에서 "밀린 순간"을 코드로 찾는다 (LLM 없음, 결정적).
// LLM은 여기서 고른 순간에 대해 대안 표현과 속마음만 쓴다.

import type { AttemptSummary, MomentKind, Quadrant } from "../../shared/types";
import { eul, ro } from "../../shared/josa";
import { verifyQuote } from "../llm/quote";
import type { Scenario } from "../scenarios/schema";
import type { TurnLog } from "../session/store";

export const MAX_MOMENTS = 3;

export const KIND_LABEL: Record<MomentKind, string> = {
  retreat: "스스로 물러섬",
  swayed: "압박에 밀림",
  aggressive: "날카로운 말",
  emotional_only: "감정에만 호소",
  too_indirect: "너무 돌려 말함",
  honorific: "말투가 어긋남",
  took_back: "앞에서 한 말을 뒤집음",
  settled_early: "너무 일찍 받아들임",
  missed: "근거를 댈 기회를 놓침",
};

/** 같은 턴에 여러 신호가 있으면 점수가 큰 것 하나로 본다 */
const SCORE: Record<MomentKind, number> = {
  retreat: 100,
  swayed: 95,
  settled_early: 90,
  took_back: 85,
  aggressive: 80,
  emotional_only: 60,
  too_indirect: 50,
  honorific: 40,
  missed: 20,
};

export interface FoundMoment {
  turn: number;
  kind: MomentKind;
  quote: string;
  why: string;
  /** 그 시점에 아직 남아 있던 양보 조건 (LLM 코칭용, 서버 전용) */
  remainingTriggers: string[];
  score: number;
}

/** 인용은 판정 LLM이 고른 부분이 원문에 그대로 있으면 그것, 아니면 발언 전체(원문 그대로) */
export const quoteOf = (entry: TurnLog): string => verifyQuote(entry.judgment.quote, entry.userText) || entry.userText;

function kindsOf(log: TurnLog, scenario: Scenario, goalTarget: number, remaining: number): MomentKind[] {
  const j = log.judgment;
  const ev = log.events;
  const kinds: MomentKind[] = [];
  if (ev.anchorDropped) kinds.push(j.retreated || !j.swayedByPressure ? "retreat" : "swayed");
  // 양보를 조금 얻었어도, 목표에 못 미치고 아직 쓸 방법이 남아 있었는데 먼저 받아들였으면 밀린 순간
  // (방법을 다 쓰고 받아들인 것은 밀린 순간이 아님)
  else if (
    ev.accepted &&
    remaining > 0 &&
    log.after.offerLevel < goalTarget &&
    log.after.offerLevel < scenario.hidden.ceiling
  )
    kinds.push("settled_early");
  if (j.tookBack) kinds.push("took_back");
  if (j.tooAggressive) kinds.push("aggressive");
  // 감정형 대화에서는 마음을 말하는 것 자체가 잘못이 아니다
  if (j.emotionalOnly && scenario.mode !== "emotional") kinds.push("emotional_only");
  if (j.tooIndirect) kinds.push("too_indirect");
  if (!j.honorificOk) kinds.push("honorific");
  return kinds;
}

function describe(
  kind: MomentKind,
  log: TurnLog,
  scenario: Scenario,
  remaining: string[],
  goalTarget: number,
): string {
  const ladder = scenario.outcomeLadder;
  const b = log.before;
  const a = log.after;
  const ceiling = ladder[scenario.hidden.ceiling];
  const room = b.offerLevel < scenario.hidden.ceiling;
  const roomText = room ? ` 상대는 ${ceiling}까지 양보할 수 있었어요.` : "";
  switch (kind) {
    case "retreat":
    case "swayed": {
      // 얼마로 낮출지는 말하지 않고 물러섰다
      if (a.userAnchor === b.userAnchor) {
        const gave = kind === "retreat" ? "요구를 스스로 거둬들였어요." : "상대의 압박에 밀려 요구를 접었어요.";
        return `${ladder[b.userAnchor]}까지 바랐는데, ${gave}${roomText} 물러서는 말은 상대에게 더 양보하지 않아도 된다는 신호가 돼요.`;
      }
      const from = ladder[b.userAnchor];
      const to = ladder[a.userAnchor];
      const head =
        kind === "retreat"
          ? `요구를 ${from}에서 ${ro(to!)} 스스로 낮췄어요.`
          : `상대의 압박에 밀려 요구를 ${from}에서 ${ro(to!)} 접었어요.`;
      return `${head}${roomText} 이 말 뒤로는 상대가 더 양보할 이유가 없어졌어요.`;
    }
    case "settled_early": {
      const got = ladder[a.offerLevel]!;
      const goal = ladder[goalTarget]!;
      return `목표(${goal})에 못 미친 ${eul(got)} 먼저 받아들였어요.${roomText} 남은 방법을 한 번 더 써 볼 수 있었어요.`;
    }
    case "took_back":
      return `앞에서 한 말을 스스로 뒤집었어요. 틀린 것을 바로잡는 건 좋지만, 남은 근거로 바로 이어 가지 않으면 다른 말까지 약하게 들려요.`;
    case "aggressive":
      return `말이 날카로워서 상대가 마음을 닫기 시작했어요. 관계와 인내심이 함께 내려갔고, 이번 말로는 양보를 받을 수 없었어요.`;
    case "emotional_only":
      return `서운함이나 사정만 말하고 근거나 대안이 없었어요. 상대는 들어 줄 명분이 없어 양보하지 않았어요.`;
    case "too_indirect":
      return `무엇을 원하는지 분명히 말하지 않아서, 상대가 못 알아들은 척 넘어갔어요.`;
    case "honorific":
      return `관계에 맞지 않는 말투라 상대가 기분이 상했어요.`;
    case "missed":
      return `아직 상대를 움직일 방법(${remaining.length}가지)이 남아 있었는데, 이 말에는 근거도 대안도 없었어요.${roomText}`;
  }
}

/**
 * 엔진 기록 전체에서 밀린 순간을 최대 3개 고른다 (점수 높은 순 → 턴 순으로 정렬해 돌려준다).
 * goalTarget: 사용자가 고른 목표 단계 (주지 않으면 상대의 숨은 상한)
 */
export function findMoments(
  log: TurnLog[],
  scenario: Scenario,
  goalTarget: number = scenario.hidden.ceiling,
): FoundMoment[] {
  return allMoments(log, scenario, goalTarget)
    .sort((a, b) => b.score - a.score || a.turn - b.turn)
    .slice(0, MAX_MOMENTS)
    .sort((a, b) => a.turn - b.turn);
}

/** 밀린 순간 전부 (채점용). 한 턴에 하나, 턴 순서대로 */
export function allMoments(
  log: TurnLog[],
  scenario: Scenario,
  goalTarget: number = scenario.hidden.ceiling,
): FoundMoment[] {
  const triggerDesc = new Map(scenario.hidden.triggers.map((t) => [t.id, t.description]));
  const candidates: FoundMoment[] = [];

  for (const entry of log) {
    const remainingIds = scenario.hidden.triggers
      .map((t) => t.id)
      .filter((id) => !entry.before.unlocked.includes(id));
    const remaining = remainingIds.map((id) => triggerDesc.get(id)!);

    const kinds = kindsOf(entry, scenario, goalTarget, remaining.length);
    const j = entry.judgment;
    const ev = entry.events;
    if (
      kinds.length === 0 &&
      !ev.accepted &&
      remaining.length > 0 &&
      ev.offerDelta === 0 &&
      !j.evidence &&
      !j.alternativeProposed &&
      entry.before.offerLevel < scenario.hidden.ceiling
    ) {
      kinds.push("missed");
    }
    if (kinds.length === 0) continue;

    const kind = kinds.reduce((best, k) => (SCORE[k] > SCORE[best] ? k : best));
    candidates.push({
      turn: entry.turn,
      kind,
      quote: quoteOf(entry),
      why: describe(kind, entry, scenario, remaining, goalTarget),
      remainingTriggers: remaining,
      score: SCORE[kind],
    });
  }

  return candidates;
}

// ---------------------------------------------------------------- 결과 두 축

/** strain: 상대가 언짢거나 떠난 채 끝났으면 관계를 지켰다고 하지 않는다 */
export function quadrantOf(goalMet: boolean, relStart: number, relEnd: number, strain: unknown = null): Quadrant {
  const kept = relEnd >= relStart && !strain;
  if (goalMet) return kept ? "win_keep" : "win_lose";
  return kept ? "lose_keep" : "lose_lose";
}

/**
 * 결과 화면 맨 위 한 줄. 되감아 다시 했으면 지난 시도와 비교해서, 처음이면 두 축 결과로 말한다.
 * 목표에 못 미쳐도 양보를 얻어 냈으면 그 사실을 먼저 말한다.
 */
export function headlineOf(input: {
  quadrant: Quadrant;
  /** 상대가 언짢거나 떠난 채 끝났는가 */
  strained?: boolean;
  /** 관계 온도는 그대로인데 언짢게 끝났을 때의 문구 */
  strainText?: string | null;
  agreed: boolean;
  goalMet: boolean;
  offerLevel: number;
  initialOffer: number;
  outcomeLabel: string;
  attempts: AttemptSummary[];
}): { text: string; tone: "better" | "worse" | "same" | Quadrant | "partial" } {
  const { attempts } = input;
  if (attempts.length > 1) {
    const prev = attempts.at(-2)!;
    const cur = attempts.at(-1)!;
    const lv = (a: AttemptSummary) => a.outcomeLevel ?? -1;
    const outcomeUp = lv(cur) > lv(prev);
    const outcomeDown = lv(cur) < lv(prev);
    const relUp = cur.relationship > prev.relationship && !input.strained;
    const relDown = cur.relationship < prev.relationship;
    if (outcomeUp && !relDown) {
      return {
        text: `다시 해 보니 ${prev.outcomeLabel}에서 ${cur.outcomeLabel}까지 올렸어요${relUp ? ". 관계도 더 좋아졌어요." : "."}`,
        tone: "better",
      };
    }
    if (outcomeUp && relDown) {
      return { text: `${cur.outcomeLabel}까지 올렸지만, 지난번보다 관계가 상했어요.`, tone: "better" };
    }
    if (!outcomeDown && relUp) {
      return { text: `결과는 같지만, 이번엔 관계가 더 좋아졌어요.`, tone: "better" };
    }
    if (outcomeDown || relDown) {
      return { text: `이번엔 지난번보다 아쉬웠어요. 다른 순간에서 다시 해 볼까요?`, tone: "worse" };
    }
    return { text: `지난번과 같은 결과예요. 다른 말로 다시 해 볼까요?`, tone: "same" };
  }
  if (input.agreed && !input.goalMet && input.offerLevel > input.initialOffer) {
    const kept = input.quadrant === "lose_keep";
    return {
      text: kept
        ? `목표엔 못 미쳤지만, ${eul(input.outcomeLabel)} 얻어 내고 관계도 지켰어요.`
        : `${eul(input.outcomeLabel)} 얻어 냈지만, ${input.strainText ?? "관계가 상했어요."}`,
      tone: "partial",
    };
  }
  return { text: quadrantTextOf(input.quadrant, input.strainText ?? null), tone: input.quadrant };
}

/** 두 축 결과 문구. strainText가 있으면 관계 쪽 말을 그것으로 바꾼다 */
export const quadrantTextOf = (q: Quadrant, strainText: string | null): string =>
  strainText ? `${q.startsWith("win") ? "원하는 것은 얻었지만" : "원하는 것을 얻지 못했고"}, ${strainText}` : QUADRANT_TEXT[q];

export const QUADRANT_TEXT: Record<Quadrant, string> = {
  win_keep: "원하는 것도 얻고, 관계도 지켰어요.",
  win_lose: "원하는 것은 얻었지만, 관계를 잃었어요.",
  lose_keep: "관계는 지켰지만, 원하는 것은 얻지 못했어요.",
  lose_lose: "원하는 것도 얻지 못하고, 관계도 상했어요.",
};
