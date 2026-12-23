// 대화가 끝난 뒤 피드백 보고서를 만든다. 숨은 조건 공개는 여기서만 한다.

import { z } from "zod";
import { PERSONALITIES } from "../../shared/personalities";
import type { AttemptSummary, FeedbackReport, Moment, MomentKind } from "../../shared/types";
import { config } from "../config";
import { generateJson } from "../llm/provider";
import { transcript } from "../llm/prompts";
import type { Session } from "../session/store";
import { nextGoalIndex } from "../scenarios/stage";
import { scoreSession } from "./score";
import { endTextOf } from "../session/ending";
import { STRAIN_TEXT, strainOf } from "./strain";
import { findMoments, headlineOf, KIND_LABEL, quadrantTextOf, quadrantOf, type FoundMoment } from "./moments";

// ---------------------------------------------------------------- 코칭 LLM

const CoachSchema = z.object({
  summary: z.string(),
  moments: z.array(
    z.object({
      turn: z.number().int(),
      innerFeeling: z.string(),
      alternatives: z.array(z.string()),
    }),
  ),
});
export type CoachOutput = z.infer<typeof CoachSchema>;
export type Coach = (session: Session, found: FoundMoment[]) => Promise<CoachOutput | null>;

export function coachPrompts(s: Session, found: FoundMoment[]) {
  const sc = s.scenario;
  const p = PERSONALITIES[s.personality];
  const system = `너는 한국어 대화 코치다. 사용자가 '${sc.userRole}'로서 '${sc.counterpartRole}'와(과) 어려운 대화를 연습했다. 대화는 끝났고, 이제 숨은 조건을 공개하며 피드백한다.
정해진 JSON 스키마로만 답한다.

[규칙]
- moments: 아래 '밀린 순간' 각각에 대해, 주어진 turn 번호 그대로 하나씩 쓴다.
  - innerFeeling: 그 말을 들은 순간 ${sc.counterpartRole}의 속마음. ${sc.counterpartRole}의 1인칭 혼잣말로 1~2문장. 숨은 걱정과 양보 여지가 드러나게.
  - alternatives: 그 순간 사용자가 대신 할 수 있었던 말 1~2개. ${sc.userSpeech}로, 실제로 입 밖에 낼 수 있는 자연스러운 구어체 1~2문장. 남아 있던 양보 조건을 충족하는 쪽으로. 괄호·빈칸·설명 없이 대사만.
- summary: 대화 전체를 두 문장 이내로. 잘한 점 하나, 다음에 바꿀 점 하나.
- 실제 사람 이름·연락처 같은 개인정보는 만들어 내지 않는다.`;

  const user = `[상황] ${sc.situation}
[관계] ${sc.relationship}
[상대 성격] ${p.label} (${p.example})
[사용자 목표] ${sc.goalOptions[s.goalIndex]!.label}
[결과 단계] ${sc.outcomeLadder.join(" / ")}

[숨은 조건 — 이제 공개]
- 상대가 양보할 수 있던 최대: ${sc.outcomeLadder[sc.hidden.ceiling]}
- 양보 조건: ${sc.hidden.triggers.map((t) => t.description).join(" / ")}
- 상대의 속마음(걱정): ${sc.hidden.fears.join(" / ")}

[전체 대화]
${transcript(s.history, sc)}

[밀린 순간]
${found
  .map(
    (m) =>
      `- turn ${m.turn} (${KIND_LABEL[m.kind]}): "${m.quote}"\n  왜 밀렸나: ${m.why}\n  이때 남아 있던 양보 조건: ${m.remainingTriggers.join(" / ") || "없음"}`,
  )
  .join("\n")}`;
  return { system, user };
}

export const llmCoach: Coach = async (session, found) => {
  const { system, user } = coachPrompts(session, found);
  return generateJson(CoachSchema, {
    model: config.models.feedback,
    system,
    user,
    maxTokens: 2048,
    purpose: "feedback",
    fast: false,
  });
};

// ---------------------------------------------------------------- LLM이 실패했을 때 기본 문구

const FALLBACK_ALT: Record<MomentKind, string> = {
  retreat: "사정은 이해합니다. 다만 바로 접기보다는, 어떤 조건이면 가능할지 같이 찾아보고 싶습니다.",
  swayed: "말씀하신 마음은 알겠습니다. 그래도 제 입장도 한 번만 더 들어 주셨으면 해요.",
  aggressive: "제가 말이 앞섰네요, 죄송합니다. 제가 정말 원하는 건 이 문제를 같이 풀어 보는 거예요.",
  emotional_only: "제 사정만 말씀드린 것 같아요. 구체적인 근거도 같이 말씀드릴게요.",
  too_indirect: "돌려 말하지 않고 말씀드릴게요. 제가 원하는 건 분명히 이겁니다.",
  honorific: "제가 말을 조심하지 못했네요. 다시 정중하게 말씀드리겠습니다.",
  took_back: "그 부분은 제가 잘못 말씀드렸어요. 다만 나머지 근거는 그대로라서, 요청은 이어서 드리고 싶습니다.",
  settled_early: "그 부분은 감사합니다. 다만 제 목표와는 아직 거리가 있어서, 한 가지만 더 말씀드려도 될까요?",
  missed: "제 말을 뒷받침할 근거를 하나 말씀드려도 될까요?",
};

const FALLBACK_FEELING: Record<MomentKind, string> = {
  retreat: "생각보다 쉽게 물러서네. 더 밀어붙였으면 나도 고민했을 텐데.",
  swayed: "조금 세게 말했더니 바로 접네. 다행이긴 한데 마음 한구석이 걸린다.",
  aggressive: "이렇게까지 말할 일인가. 들어 주고 싶은 마음이 싹 사라지네.",
  emotional_only: "마음은 알겠는데, 나도 들어 줄 명분이 있어야지.",
  too_indirect: "그래서 원하는 게 뭐지? 굳이 내가 먼저 꺼낼 필요는 없겠다.",
  honorific: "말투가 좀 거슬리네.",
  took_back: "자기 말도 확실하지 않네. 다른 근거도 믿어도 되나?",
  settled_early: "여기서 받아들이네. 조금만 더 이야기했으면 더 줄 수도 있었는데.",
  missed: "그 얘기만으로는 내가 움직일 이유가 없는데.",
};

function clean(s: string, max: number): string {
  return s.replace(/\s+/g, " ").trim().slice(0, max);
}

// ---------------------------------------------------------------- 시도 요약

/** 끝난 시도 하나를 비교용으로 요약한다 */
export function summarizeAttempt(s: Session): AttemptSummary {
  const sc = s.scenario;
  const st = s.state;
  const agreed = st.ended === "agreed";
  // 얻은 것 없이 끝나도 결과 단계는 보여 준다 (예: "0%에서 4%까지 올렸어요"로 비교)
  const settled = agreed || st.ended === "no_deal";
  return {
    attempt: s.attempt,
    fromTurn: s.rewoundFrom,
    outcomeLabel: settled ? sc.outcomeLadder[st.offerLevel]! : "합의 없음",
    outcomeLevel: settled ? st.offerLevel : null,
    agreed,
    goalMet: agreed && st.offerLevel >= sc.goalOptions[s.goalIndex]!.target,
    relationship: st.relationship,
    turns: st.turn,
    score: scoreSession(s).total,
  };
}

// ---------------------------------------------------------------- 보고서

export async function buildReport(s: Session, coach: Coach = llmCoach): Promise<FeedbackReport> {
  const sc = s.scenario;
  const st = s.state;
  if (!st.ended) throw new Error("끝나지 않은 대화에는 피드백을 만들 수 없습니다");

  const goal = sc.goalOptions[s.goalIndex]!;
  const agreed = st.ended === "agreed";
  const goalMet = agreed && st.offerLevel >= goal.target;
  const relStart = sc.hidden.initialRelationship;
  const strain = strainOf(s);
  const quadrant = quadrantOf(goalMet, relStart, st.relationship, strain);
  // 관계 온도는 그대로인데 상대가 언짢거나 떠난 채 끝났으면 "관계가 상했다"가 아니라 그 사실을 말한다
  const strainText = strain && st.relationship >= relStart ? STRAIN_TEXT[strain] : null;

  const found = findMoments(s.log, sc, goal.target);
  let coached: CoachOutput | null = null;
  if (found.length > 0) {
    try {
      coached = await coach(s, found);
    } catch (e) {
      console.error("[feedback] 코칭 LLM 실패:", e instanceof Error ? e.message : e);
    }
  }

  let coachFallback = found.length > 0 && coached === null;
  const moments: Moment[] = found.map((m) => {
    const c = coached?.moments.find((x) => x.turn === m.turn);
    const alts = (c?.alternatives ?? []).map((a) => clean(a, 200)).filter(Boolean).slice(0, 2);
    const feeling = c ? clean(c.innerFeeling, 200) : "";
    if (alts.length === 0 || !feeling) coachFallback = true;
    return {
      turn: m.turn,
      kind: m.kind,
      kindLabel: KIND_LABEL[m.kind],
      quote: m.quote,
      why: m.why,
      alternatives: alts.length > 0 ? alts : [FALLBACK_ALT[m.kind]],
      innerFeeling: feeling || FALLBACK_FEELING[m.kind],
    };
  });

  const summary =
    (coached && clean(coached.summary, 300)) ||
    (moments.length > 0
      ? `${moments.length}번의 순간에서 대화가 밀렸어요. 아래에서 그 순간으로 돌아가 다시 해 볼 수 있어요.`
      : goalMet
        ? "밀린 순간 없이 대화를 잘 이끌었어요."
        : "크게 밀린 순간은 없었지만 목표엔 닿지 못했어요. 위의 ‘움직일 수 있던 방법’ 중 못 한 것을 다음에 써 보세요.");

  const attempts = [...s.pastAttempts, summarizeAttempt(s)];
  const head = headlineOf({
    quadrant,
    strained: strain !== null,
    strainText,
    agreed,
    goalMet,
    offerLevel: st.offerLevel,
    initialOffer: sc.hidden.initialOffer,
    outcomeLabel: sc.outcomeLadder[st.offerLevel]!,
    attempts,
  });

  const stageNo = goal.stage ?? null;
  const nextIdx = nextGoalIndex(sc, s.goalIndex);
  const stage: FeedbackReport["stage"] =
    stageNo === null
      ? null
      : {
          stage: stageNo,
          cleared: goalMet,
          next:
            nextIdx === null
              ? null
              : { index: nextIdx, label: sc.goalOptions[nextIdx]!.label, stage: sc.goalOptions[nextIdx]!.stage! },
        };

  return {
    outcome: {
      agreedLabel: agreed ? sc.outcomeLadder[st.offerLevel]! : null,
      goalLabel: goal.label,
      goalMet,
      ended: st.ended,
      endText: endTextOf(s)!,
    },
    relationship: { start: relStart, end: st.relationship, min: -3, max: 3 },
    stage,
    quadrant,
    quadrantText: quadrantTextOf(quadrant, strainText),
    headline: head.text,
    headlineTone: head.tone,
    reveal: {
      ceilingLabel: sc.outcomeLadder[sc.hidden.ceiling]!,
      triggers: sc.hidden.triggers.map((t) => ({
        description: t.description,
        met: st.unlocked.includes(t.id),
      })),
      fears: [...sc.hidden.fears],
    },
    moments,
    score: scoreSession(s),
    attempts,
    summary,
    coachFallback,
  };
}
