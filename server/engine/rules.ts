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
  /** 감정만 말한 발언은 양보로 이어지지 않는다 (협상형). 감정형 대화에서는 false */
  emotionalOnlyBlocksConcession: boolean;
  /**
   * 한 턴에 오를 수 있는 최대 단계. 넘친 만큼은 쌓아 두었다가 다음 턴부터 하나씩 오른다.
   * 감정형 대화에서 긴 말 한 번에 조건을 다 채워 바로 끝나는 것을 막는다 (마음은 천천히 풀린다).
   */
  maxGainPerTurn: number;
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
  emotionalOnlyBlocksConcession: true,
  maxGainPerTurn: 99,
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
