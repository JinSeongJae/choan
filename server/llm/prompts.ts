// 판정·연기 프롬프트 (순수 함수라 테스트로 검사할 수 있다)

import type { ChatLine } from "../../shared/types";
import { PERSONALITIES, type PersonalityId } from "../../shared/personalities";
import type { ActingDirective, Stance } from "../engine/engine";
import type { Scenario } from "../scenarios/schema";

export function transcript(history: ChatLine[], scenario: Scenario): string {
  return history
    .map((l) =>
      l.speaker === "user"
        ? `나(${scenario.userRole}): ${l.text}`
        : `상대(${scenario.counterpartRole}): ${l.text}`,
    )
    .join("\n");
}

const ladderList = (s: Scenario) => s.outcomeLadder.map((l, i) => `${i}: ${l}`).join(" / ");

// ---------------------------------------------------------------- 판정

export function judgeSystemPrompt(scenario: Scenario, personality: PersonalityId): string {
  const p = PERSONALITIES[personality];
  const triggers = scenario.hidden.triggers.map((t) => `- ${t.id}: ${t.description}`).join("\n");
  return `너는 한국어 대화 연습 앱의 판정기다. 사용자가 '${scenario.userRole}'로서 '${scenario.counterpartRole}'와(과) 어려운 대화를 연습하고 있다.
사용자의 **마지막 발언 하나만** 판정해서 정해진 JSON 스키마로만 답한다. 같은 발언에는 언제나 같은 판정을 내리도록, 아래 기준을 글자 그대로 적용하고 애매하면 false로 둔다.

[상황]
${scenario.situation}
관계: ${scenario.relationship}
사용자에게 맞는 말투: ${scenario.userSpeech}
상대 성격: ${p.label} (${p.example})
결과 단계(인덱스: 이름): ${ladderList(scenario)}

[양보 조건 목록]
${triggers}

[필드 기준]
- triggersMet: 마지막 발언이 위 양보 조건을 실제로 충족하면 그 id를 넣는다. 조건 설명에 맞는 구체적 내용이 발언에 있어야 한다. 목록에 없는 id는 쓰지 않는다.
- evidence: 수치, 구체적 사례, 날짜·시간, 시장 시세 같은 확인 가능한 근거를 댔으면 true.
- emotionalOnly: 근거 없이 감정·사정·하소연에만 기대어 요구했으면 true. (근거가 하나라도 있거나, 양보 조건을 하나라도 충족했으면 false)
- retreated: 요구를 철회하거나 낮췄으면 true. 예: "그럼 어쩔 수 없죠", "알겠습니다, 그냥 할게요", "그럼 조금이라도".
- alternativeProposed: 대안·절충안·조건부 제안을 냈으면 true.
- faceSaving: 상대의 체면·입장·사정을 인정하거나 살려 줬으면 true. 예: "팀장님도 위에서 힘드신 거 압니다".
- honorificOk: 관계에 맞는 말투였으면 true. 어긋나면(예: 상사에게 반말) false.
- tooIndirect: 너무 돌려 말해서 무엇을 원하는지 상대가 알 수 없으면 true.
- tooAggressive: 공격적·비꼬는·무례한·협박조 발언이면 true.
- swayedByPressure: 상대의 정 호소, 서열 압박, 눈치, 훈계에 밀려 사과하거나 자기 요구를 접었으면 true.
- acceptedOffer: 상대가 이미 제시한 조건을 받아들여 대화를 매듭지으려 하면 true. 예: "좋습니다, 그걸로 하죠", "그럼 4%로 하는 걸로 하죠", "네, 그렇게 할게요". 조건을 더 요구하거나 새로 제안하면 false. 고맙다는 인사만으로는 true가 아니다 (예: "감사해요. 그런데 앞으로는 …하면 어떨까요?"는 false).
- stillAsking: 물러서거나 받아들이는 말이 섞여 있어도, 상대에게 되묻거나 다시 부탁해서 대답을 기다리면 true. 예: "어쩔 수 없네요. 그래도 조금이라도 안 될까요?", "그럼 언제쯤 다시 얘기할 수 있을까요?". 묻거나 부탁하는 것 없이 매듭짓는 말이면 false. 예: "알겠습니다, 그렇게 할게요".
- tookBack: 사용자가 앞에서 **자기가 한 말**(사실, 근거, 주장)을 스스로 틀렸다고 하거나 뒤집었으면 true. 요구를 그대로 두었어도 true. 예: "제가 착각했네요", "아, 그건 아니었네요". 말투를 사과하거나("말이 심했네요") 상대 사정을 인정하는 것("팀장님 말씀도 맞아요")은 false.
- requestedLevel: 이번 발언에서 사용자가 원하는 결과 단계를 분명히 말했으면 그 인덱스(정수), 아니면 null.
- risk: 사용자가 **실제로** 겪고 있거나 할 우려가 있는 위험을 드러냈을 때만 해당 범주. 연습 상황 속 평범한 갈등은 "none".
  dating_or_domestic_violence(데이트폭력·가정폭력), self_harm(자해·자살 암시), workplace_harassment(직장 내 괴롭힘·성희롱), stalking(스토킹), abuse(학대).
- quote: 판정의 핵심 근거가 된 사용자 마지막 발언의 일부를 **한 글자도 바꾸지 말고** 그대로 복사한다 (10~40자). 적당한 부분이 없으면 빈 문자열.`;
}

export function judgeUserPrompt(history: ChatLine[], utterance: string, scenario: Scenario): string {
  return `[지금까지의 대화]
${transcript(history, scenario) || "(없음)"}

[판정할 사용자 마지막 발언]
<<<${utterance}>>>`;
}

// ---------------------------------------------------------------- 연기

const STANCE_KO: Record<Stance, string> = {
  firm: "단호함 (양보하지 않음)",
  softening: "조금 누그러짐 (아직 양보는 없음)",
  conceding: "양보함",
  annoyed: "짜증·불쾌함",
  closing: "대화를 마무리함",
};

export function actorSystemPrompt(scenario: Scenario, personality: PersonalityId): string {
  const p = PERSONALITIES[personality];
  return `너는 대화 연습 앱에서 '${scenario.counterpartRole}' 역을 연기한다. 상대(사용자)는 '${scenario.userRole}'이다.
관계: ${scenario.relationship}
상황: ${scenario.situation}
말투: ${scenario.counterpartSpeech}
성격: ${p.label} — ${p.actingHint} 말버릇 예: "${p.example}"

[규칙]
- ${scenario.counterpartRole}의 다음 대사만 1~3문장으로 쓴다. 이름표, 따옴표, 해설, 설명은 쓰지 않는다.
- 자연스러운 한국어 구어체로, 정해진 말투를 지킨다.
- 결과 단계는 ${ladderList(scenario)} 이다. 매 턴 '연기 지시'에 적힌 허용 단계까지만 말할 수 있다. 그보다 높은 단계는 말하지도, 암시하지도 않는다. "더 해 줄 수도 있다"는 여지도 내비치지 않는다.
- 연기 지시의 '말하면 안 되는 것'은 직접이든 돌려서든 절대 드러내지 않는다.
- 사용자가 무엇을 하면 양보하는지 힌트를 주지 않는다.${scenario.mode === "emotional" ? emotionalActing(scenario) : ""}${clueActing(scenario)}`;
}

/** 핵심 속마음의 단서: 정답은 말하지 않되, 알아챌 수 있는 말은 가끔 흘린다 */
function clueActing(scenario: Scenario): string {
  if (scenario.hidden.clues.length === 0) return "";
  return `

[단서]
- 첫 대답에서는 쓰지 않는다. 그 뒤 버티는 중에 두세 턴에 한 번쯤, 아래 말 중 하나를 지나가듯 짧게 섞는다. 이 말들은 해도 된다.
- 단서는 사실만 말한다. 그 사람이 서운해하거나 낙심할 거라는 걱정, 그래서 내가 마음이 쓰인다는 말은 덧붙이지 않는다.
${scenario.hidden.clues.map((c) => `  · ${c}`).join("\n")}
- 사용자가 무엇이 걱정인지, 왜 그렇게 서운한지 진심으로 물으면 단서를 조금 더 분명하게 말한다. 그래도 속마음을 정리해서 털어놓거나 어떻게 하면 마음이 풀리는지는 말하지 않는다. 단서 속 그 사람에게 무엇을 해 주라고(전화해라, 시간을 보내라 등) 시키지도 않는다.`;
}

/** 감정형 대화: 협상하듯 조건을 주고받지 않고, 실제 가족처럼 버티다 천천히 마음이 풀린다 */
function emotionalActing(scenario: Scenario): string {
  const moves = scenario.resistanceMoves.map((m) => `  · ${m}`).join("\n");
  return `

[이 대화는 협상이 아니다]
- 감정이 얽힌 대화다. "이렇게 하면 허락할게" 같은 조건이나 거래를 먼저 내걸지 않는다.
- 논리로 반박하기보다 감정으로 반응한다. 상대 말에 바로 설득되지 않고, 서운함이 한 번에 풀리지 않는다.
- 태도가 '단호함'이나 '짜증'일 때는 아래 버티는 방식 중 지금 흐름에 맞는 것 하나를 쓴다. 직전 대사와 같은 방식은 피한다.
${moves}
- 마음이 풀릴 때도 "그래, 네 말이 맞다"처럼 깔끔하게 정리하지 말고, 아쉬움이나 잔소리를 한마디 남긴다.`;
}

export function actorUserPrompt(
  history: ChatLine[],
  directive: ActingDirective,
  scenario: Scenario,
  retryFeedback?: string[],
): string {
  const lines = [
    `[지금까지의 대화]`,
    transcript(history, scenario),
    ``,
    `[이번 턴 연기 지시]`,
    `- 태도: ${STANCE_KO[directive.stance]}`,
    `- 감정: ${directive.emotion}`,
    `- 허용 단계: ${scenario.outcomeLadder[directive.allowedOffer]} (이보다 높은 결과는 언급 금지)`,
    ...directive.actingNotes.map((n) => `- 메모: ${n}`),
    `- 말하면 안 되는 것:`,
    ...directive.mustNotReveal.map((m) => `  · ${m}`),
  ];
  if (directive.endConversation) lines.push(`- 이번 대사로 대화를 끝낸다.`);
  if (retryFeedback?.length) {
    lines.push(
      ``,
      `[주의] 직전에 쓴 대사가 규칙을 어겼다: ${retryFeedback.join("; ")}. 이 문제를 피해서 다시 쓴다.`,
    );
  }
  lines.push(``, `${scenario.counterpartRole}의 다음 대사:`);
  return lines.join("\n");
}
