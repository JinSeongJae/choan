import { z } from "zod";
import { PERSONALITY_IDS } from "../../shared/personalities";

const RulesSchema = z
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
  })
  .partial();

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
    /** 사용자가 지켜야 할 말투 (판정 프롬프트용). 예: "상사에게 존댓말" */
    userSpeech: z.string(),
    /** 상황 설명 (화면과 프롬프트용, 공개 정보) */
    situation: z.string(),
    /** 상대의 첫 대사. 고정해 두면 첫 화면이 빠르고 매번 같다. */
    openingLine: z.string(),
    goalOptions: z
      .array(z.object({ label: z.string(), target: z.number().int().min(0) }))
      .min(1),
    outcomeLadder: z.array(z.string()).min(2),
    hidden: z.object({
      ceiling: z.number().int().min(0),
      initialOffer: z.number().int().min(0).default(0),
      triggers: z
        .array(z.object({ id: z.string().regex(/^[a-z_]+$/), description: z.string() }))
        .min(1),
      fears: z.array(z.string()),
      redLines: z.array(z.string()),
      initialPatience: z.number().int().min(1).max(100),
      initialRelationship: z.number().int().min(-3).max(3),
      /** 대사에 나오면 숨은 조건이 드러난 것으로 보는 낱말 (출력 가드용) */
      guardKeywords: z.array(z.string()).default([]),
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
    });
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
