import { z } from "zod";
import { PERSONALITY_IDS } from "../../shared/personalities";

export const RulesSchema = z
  .object({
    maxTurns: z.number().int().min(1),
    aggressivePatiencePenalty: z.number(),
    aggressiveRelationshipPenalty: z.number(),
    emotionalOnlyPatiencePenalty: z.number(),
    indirectPatiencePenalty: z.number(),
    honorificRelationshipPenalty: z.number(),
    faceSavingRelationshipGain: z.number(),
    bonusThresholds: z.array(z.number().int()),
    swayedTreatedAsRetreat: z.boolean(),
    emotionalOnlyBlocksConcession: z.boolean(),
    maxGainPerTurn: z.number().int().min(1),
  })
  .partial();

const TriggerSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  description: z.string(),
  /**
   * 핵심 조건: 이 조건을 채우기 전에는 상한(ceiling) 바로 아래 단계에서 멈춘다.
   * 상식만으로는 닿지 않는, 물어보거나 알아채야 하는 속마음에 쓴다.
   */
  key: z.boolean().optional(),
});

/** 도전 단계에서 바뀌는 숨은 설정. 목표만 올리면 깰 수 없으므로 상대도 같이 바꾼다. */
export const StageOverrideSchema = z.object({
  ceiling: z.number().int().min(0).optional(),
  initialOffer: z.number().int().min(0).optional(),
  initialPatience: z.number().int().min(1).max(100).optional(),
  initialRelationship: z.number().int().min(-3).max(3).optional(),
  /** 이 단계에서 새로 생기는 양보 조건 (앞 단계 조건에 더해진다) */
  addTriggers: z.array(TriggerSchema).default([]),
  /** 이 단계에서 새로 드러나는 속마음 */
  addFears: z.array(z.string()).default([]),
  addGuardKeywords: z.array(z.string()).default([]),
  redLines: z.array(z.string()).optional(),
  /** 규칙 수치. 벌점(…Penalty)은 성격 값보다 클 때만 덮어쓴다 (단계가 오르면 더 엄격해지기만 한다) */
  rules: RulesSchema.optional(),
});

export const ScenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string(),
    category: z.string(),
    userRole: z.string(),
    counterpartRole: z.string(),
    relationship: z.string(),
    /** 상대가 쓰는 말투 (연기 프롬프트용). 예: "부하 직원에게 존댓말" */
    counterpartSpeech: z.string(),
    /**
     * 대화 종류. negotiation(기본): 근거와 조건으로 양보를 얻는 협상.
     * emotional: 감정이 얽힌 대화(가족 등). 상대는 조건을 내걸며 양보하지 않고, 서운함·회피·죄책감으로 버티다 마음이 풀린다.
     */
    mode: z.enum(["negotiation", "emotional"]).default("negotiation"),
    /** 감정형 대화에서 상대가 버티는 방식 (연기 프롬프트용). 한 턴에 하나씩, 같은 방식을 이어서 쓰지 않는다 */
    resistanceMoves: z.array(z.string()).default([]),
    /** 사용자가 지켜야 할 말투 (판정 프롬프트용). 예: "상사에게 존댓말" */
    userSpeech: z.string(),
    /** 상황 설명 (화면과 프롬프트용, 공개 정보) */
    situation: z.string(),
    /** 상대의 첫 대사. 고정해 두면 첫 화면이 빠르고 매번 같다. */
    openingLine: z.string(),
    /**
     * 목표 목록. stage가 있으면 도전 단계다: 1단계는 처음부터 열려 있고, n단계는 n-1단계를 달성하면 열린다.
     * stage가 없는 목표(예: "3% 이상")는 언제나 고를 수 있는 연습 모드다.
     * 단계가 이어지면 앞 단계의 override가 차례로 쌓인다 (3단계 = 기본 + 2단계 + 3단계).
     * override는 서버 전용이고, 결과 화면 전에는 브라우저로 나가지 않는다.
     */
    goalOptions: z
      .array(
        z.object({
          label: z.string(),
          target: z.number().int().min(0),
          stage: z.number().int().min(1).optional(),
          override: StageOverrideSchema.optional(),
        }),
      )
      .min(1),
    outcomeLadder: z.array(z.string()).min(2),
    hidden: z.object({
      ceiling: z.number().int().min(0),
      initialOffer: z.number().int().min(0).default(0),
      triggers: z.array(TriggerSchema).min(1),
      fears: z.array(z.string()),
      redLines: z.array(z.string()),
      initialPatience: z.number().int().min(1).max(100),
      initialRelationship: z.number().int().min(-3).max(3),
      /** 대사에 나오면 숨은 조건이 드러난 것으로 보는 낱말 (출력 가드용) */
      guardKeywords: z.array(z.string()).default([]),
      /**
       * 핵심 조건을 알아챌 수 있게 상대가 가끔 흘리는 말 (속마음을 직접 말하지는 않는다).
       * 사용자가 무엇이 걱정인지 진심으로 물으면 조금 더 분명하게 말한다.
       */
      clues: z.array(z.string()).default([]),
      /** 결과 단계별로, 그 단계를 허락했다고 볼 표현 (수치가 아닌 결과 단계용 출력 가드) */
      ladderPhrases: z.record(z.string(), z.array(z.string())).default({}),
    }),
    /**
     * 출력 가드가 두 번 막으면 쓰는 안전한 기본 대사 (상대 말투에 맞춰 시나리오마다 둔다).
     * {offer}는 이번 턴에 허용된 결과 단계 이름으로 바뀐다.
     */
    fallbackLines: z.object({
      firm: z.string(),
      softening: z.string(),
      conceding: z.string(),
      annoyed: z.string(),
      closing: z.string(),
    }),
    /**
     * 상대 캐릭터 정보 (미연시 연출 때 캐릭터 그림 모음에서 가장 가까운 인물을 고르는 데 쓴다).
     * 실제 인물 묘사가 아니라 일반적인 유형만 적는다.
     */
    counterpartProfile: z
      .object({
        ageBand: z.enum(["20s", "30s", "40s", "50s", "60s", "70s+"]),
        gender: z.enum(["female", "male", "unspecified"]),
        archetype: z.string(),
      })
      .optional(),
    personalityOptions: z.array(z.enum(PERSONALITY_IDS)).min(1),
    rules: RulesSchema.optional(),
  })
  .superRefine((s, ctx) => {
    const top = s.outcomeLadder.length - 1;
    if (s.hidden.ceiling > top) {
      ctx.addIssue({ code: "custom", message: "ceiling이 결과 단계 범위를 넘습니다", path: ["hidden", "ceiling"] });
    }
    if (s.hidden.initialOffer > s.hidden.ceiling) {
      ctx.addIssue({ code: "custom", message: "initialOffer가 ceiling보다 큽니다", path: ["hidden", "initialOffer"] });
    }
    s.goalOptions.forEach((g, i) => {
      if (g.target > top) {
        ctx.addIssue({ code: "custom", message: "목표 단계가 범위를 넘습니다", path: ["goalOptions", i, "target"] });
      }
      if (g.override && g.stage === undefined) {
        ctx.addIssue({ code: "custom", message: "override는 도전 단계(stage)에만 둘 수 있습니다", path: ["goalOptions", i] });
      }
    });
    // 단계 번호는 1부터 빠짐없이, 겹치지 않게 (단계별 상한·조건 검사는 stage.ts의 stageProblems)
    const stages = s.goalOptions.flatMap((g) => (g.stage === undefined ? [] : [g.stage])).sort((a, b) => a - b);
    if (stages.some((n, i) => n !== i + 1)) {
      ctx.addIssue({ code: "custom", message: "도전 단계 번호는 1부터 차례대로, 겹치지 않아야 합니다", path: ["goalOptions"] });
    }
    if (s.hidden.triggers.some((t) => t.key) && s.hidden.ceiling < 1) {
      ctx.addIssue({ code: "custom", message: "핵심 조건(key)이 있으면 ceiling은 1 이상이어야 합니다", path: ["hidden", "ceiling"] });
    }
    const ids = s.hidden.triggers.map((t) => t.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "양보 조건 id가 중복됩니다", path: ["hidden", "triggers"] });
    }
    for (const key of Object.keys(s.hidden.ladderPhrases)) {
      const n = Number(key);
      if (!Number.isInteger(n) || n < 0 || n > top) {
        ctx.addIssue({ code: "custom", message: `ladderPhrases 키 ${key}가 범위를 넘습니다`, path: ["hidden", "ladderPhrases"] });
      }
    }
  });

export type Scenario = z.infer<typeof ScenarioSchema>;
