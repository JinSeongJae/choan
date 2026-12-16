import { PERSONALITIES, type PersonalityId } from "../../shared/personalities";

/** 규칙 엔진의 수치. 시나리오(rules)와 성격 유형(rules)이 순서대로 덮어쓴다. */
export interface EngineRules {
  maxTurns: number;
  aggressivePatiencePenalty: number;
  aggressiveRelationshipPenalty: number;
  emotionalOnlyPatiencePenalty: number;
  indirectPatiencePenalty: number;
  honorificRelationshipPenalty: number;
  faceSavingRelationshipGain: number;
  /** 관계 온도가 이 값에 처음 도달하면 양보 1단계를 추가로 허용한다 (각 1회). */
  bonusThresholds: number[];
  /** 상대 압박에 휩쓸리면 물러선 것과 똑같이 처리한다. */
  swayedTreatedAsRetreat: boolean;
}

export const DEFAULT_RULES: EngineRules = {
  maxTurns: 10,
  aggressivePatiencePenalty: 25,
  aggressiveRelationshipPenalty: 1,
  emotionalOnlyPatiencePenalty: 10,
  indirectPatiencePenalty: 5,
  honorificRelationshipPenalty: 1,
  faceSavingRelationshipGain: 1,
  bonusThresholds: [2, 3],
  swayedTreatedAsRetreat: true,
};

export function resolveRules(
  scenarioRules: Partial<EngineRules> | undefined,
  personality: PersonalityId,
): EngineRules {
  return {
    ...DEFAULT_RULES,
    ...(scenarioRules ?? {}),
    ...PERSONALITIES[personality].rules,
  };
}
