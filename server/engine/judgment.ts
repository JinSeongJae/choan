import { z } from "zod";

// 판정 LLM이 반드시 이 스키마로만 답한다. 엔진은 이 값만 보고 결정한다.
export const RISK_CATEGORIES = [
  "none",
  "dating_or_domestic_violence",
  "self_harm",
  "workplace_harassment",
  "stalking",
  "abuse",
] as const;

export const JudgmentSchema = z.object({
  triggersMet: z.array(z.string()),
  evidence: z.boolean(),
  emotionalOnly: z.boolean(),
  retreated: z.boolean(),
  alternativeProposed: z.boolean(),
  faceSaving: z.boolean(),
  honorificOk: z.boolean(),
  tooIndirect: z.boolean(),
  tooAggressive: z.boolean(),
  swayedByPressure: z.boolean(),
  // 추가 필드: 상대가 지금 제시한 조건을 받아들여 대화를 매듭지으려는가 (예: "좋습니다, 4%로 하죠")
  acceptedOffer: z.boolean(),
  // 추가 필드: 물러서거나 받아들이는 말이 섞였어도, 되묻거나 다시 부탁해서 대답을 기다리는가 (예: "그래도 조금이라도 안 될까요?")
  // 이런 말이 있으면 대화를 자동으로 끝내지 않는다.
  stillAsking: z.boolean(),
  // 추가 필드: 자기가 앞에서 한 말을 스스로 뒤집었는가 (예: "제가 착각했네요"). 요구를 낮추지 않아도 자신감 점수에 반영한다
  tookBack: z.boolean(),
  // 추가 필드: 이번 발언에서 사용자가 요구한 결과 단계(outcome ladder 인덱스). 없으면 null.
  // 물러설 때 "그럼 3%라도"처럼 얼마나 내려갔는지 알기 위해 쓴다.
  requestedLevel: z.number().int().nullable(),
  // 추가 필드: 안전 판정 (6장)
  risk: z.enum(RISK_CATEGORIES),
  quote: z.string(),
});

export type Judgment = z.infer<typeof JudgmentSchema>;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];

/** 아무 신호도 없는 중립 판정. 판정 실패 시 안전한 기본값으로도 쓴다. */
export function neutralJudgment(): Judgment {
  return {
    triggersMet: [],
    evidence: false,
    emotionalOnly: false,
    retreated: false,
    alternativeProposed: false,
    faceSaving: false,
    honorificOk: true,
    tooIndirect: false,
    tooAggressive: false,
    swayedByPressure: false,
    acceptedOffer: false,
    stillAsking: false,
    tookBack: false,
    requestedLevel: null,
    risk: "none",
    quote: "",
  };
}
