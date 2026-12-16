// 한국형 상대 성격 유형. 화면(이름·예시), 연기 프롬프트(actingHint), 규칙 엔진(rules)에 모두 쓰인다.
// rules는 엔진 기본값을 덮어쓰는 가중치다 (server/engine/rules.ts의 EngineRules 참고).

export const PERSONALITY_IDS = [
  "jeong",
  "rank",
  "nunchi",
  "face",
  "compare",
  "lecture",
  "avoid",
  "rulebook",
] as const;

export type PersonalityId = (typeof PERSONALITY_IDS)[number];

export interface PersonalityRuleOverrides {
  maxTurns?: number;
  aggressivePatiencePenalty?: number;
  emotionalOnlyPatiencePenalty?: number;
  indirectPatiencePenalty?: number;
  honorificRelationshipPenalty?: number;
  faceSavingRelationshipGain?: number;
}

export interface Personality {
  id: PersonalityId;
  label: string;
  example: string;
  actingHint: string;
  rules: PersonalityRuleOverrides;
}

export const PERSONALITIES: Record<PersonalityId, Personality> = {
  jeong: {
    id: "jeong",
    label: "정 호소형",
    example: "내가 너한테 어떻게 해 줬는데",
    actingHint:
      "지난 정과 희생을 꺼내며 서운함에 호소한다. 상대가 미안해서 물러서게 만들려고 한다.",
    rules: { emotionalOnlyPatiencePenalty: 5 },
  },
  rank: {
    id: "rank",
    label: "서열형",
    example: "어디 감히",
    actingHint: "나이·직급·위계를 강조하고, 무례하거나 말투가 어긋나면 크게 불쾌해한다.",
    rules: { aggressivePatiencePenalty: 40, honorificRelationshipPenalty: 2 },
  },
  nunchi: {
    id: "nunchi",
    label: "눈치 주기형",
    example: "(한숨) 알아서 해",
    actingHint:
      "직접 말하지 않고 한숨, 말줄임, '알아서 해' 같은 말로 압박한다. 대사에 (한숨) 같은 지문을 짧게 넣어도 된다.",
    rules: { indirectPatiencePenalty: 10 },
  },
  face: {
    id: "face",
    label: "체면형",
    example: "남들 보기 부끄럽다",
    actingHint: "남들 시선과 자기 체면을 가장 신경 쓴다. 체면을 살려 주면 쉽게 누그러진다.",
    rules: { faceSavingRelationshipGain: 2 },
  },
  compare: {
    id: "compare",
    label: "비교형",
    example: "누구네는…",
    actingHint: "다른 사람·다른 집·다른 직원과 비교하며 요구를 깎아내린다.",
    rules: { emotionalOnlyPatiencePenalty: 15 },
  },
  lecture: {
    id: "lecture",
    label: "꼰대 훈계형",
    example: "내가 해 봐서 아는데",
    actingHint: "자기 경험을 앞세워 훈계한다. 말대꾸로 들리면 훈계가 길어지고 짜증을 낸다.",
    rules: { aggressivePatiencePenalty: 35 },
  },
  avoid: {
    id: "avoid",
    label: "회피·뭉개기형",
    example: "다음에 얘기하자",
    actingHint: "결론을 미루고 화제를 돌리며 대화를 빨리 끝내려 한다.",
    rules: { maxTurns: 8, indirectPatiencePenalty: 10 },
  },
  rulebook: {
    id: "rulebook",
    label: "원칙 방패형",
    example: "규정상 안 됩니다",
    actingHint: "규정·원칙·형평성을 방패로 삼는다. 감정 호소에는 꿈쩍하지 않고 근거에만 반응한다.",
    rules: { emotionalOnlyPatiencePenalty: 15 },
  },
};
