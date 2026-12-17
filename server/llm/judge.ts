import { createHash } from "node:crypto";
import type { ChatLine } from "../../shared/types";
import type { PersonalityId } from "../../shared/personalities";
import { JudgmentSchema, neutralJudgment, type Judgment } from "../engine/judgment";
import type { Scenario } from "../scenarios/schema";
import { config } from "../config";
import { generateJson } from "./provider";
import { judgeSystemPrompt, judgeUserPrompt } from "./prompts";
import { verifyQuote } from "./quote";

export interface JudgeInput {
  scenario: Scenario;
  personality: PersonalityId;
  history: ChatLine[];
  utterance: string;
}

export interface JudgeOutput {
  judgment: Judgment;
  /** 판정 LLM이 거절했거나 스키마에 맞지 않아 중립 판정으로 대체했는가 */
  fallback: boolean;
  cached: boolean;
}

/**
 * LLM 판정을 코드로 한 번 더 정리한다: 없는 조건 id 제거, 단계 범위 확인, 인용문 원문 대조.
 * 양보 조건을 하나라도 충족했으면 "감정에만 호소"가 아니다 (조건이 "솔직한 사정 설명"처럼 감정적인 행동이어도).
 * 그러지 않으면 엔진이 그 조건을 무시해서, 시킨 대로 했는데도 상대가 움직이지 않는다.
 */
export function sanitizeJudgment(raw: Judgment, scenario: Scenario, utterance: string): Judgment {
  const valid = new Set(scenario.hidden.triggers.map((t) => t.id));
  const top = scenario.outcomeLadder.length - 1;
  const lvl = raw.requestedLevel;
  const triggersMet = [...new Set(raw.triggersMet.filter((id) => valid.has(id)))].sort();
  return {
    ...raw,
    triggersMet,
    emotionalOnly: raw.emotionalOnly && triggersMet.length === 0,
    requestedLevel: lvl !== null && Number.isInteger(lvl) && lvl >= 0 && lvl <= top ? lvl : null,
    quote: verifyQuote(raw.quote, utterance),
  };
}

// 같은 입력이면 같은 판정이 나오도록, 이번 서버 실행 동안 판정을 기억한다.
// (temperature 0·고정 시드로도 모델이 완전히 같은 답을 낸다는 보장은 없어서, 이 캐시로 일관성을 지킨다)
const cache = new Map<string, Judgment>();

/** 시험용: 판정 기억을 비운다 (LLM 자체의 일관성을 재 볼 때) */
export function clearJudgeCache(): void {
  cache.clear();
}

export function judgeCacheKey(model: string, input: JudgeInput): string {
  return createHash("sha256")
    .update(
      // 같은 상황이라도 도전 단계마다 양보 조건이 달라 판정이 달라지므로, 조건 id도 열쇠에 넣는다
      JSON.stringify([
        model,
        input.scenario.id,
        input.scenario.hidden.triggers.map((t) => t.id),
        input.personality,
        input.history,
        input.utterance,
      ]),
    )
    .digest("hex");
}

export async function judgeUtterance(input: JudgeInput): Promise<JudgeOutput> {
  const model = config.models.judge;
  const key = judgeCacheKey(model, input);
  const hit = cache.get(key);
  if (hit) return { judgment: structuredClone(hit), fallback: false, cached: true };

  const raw = await generateJson(JudgmentSchema, {
    model,
    system: judgeSystemPrompt(input.scenario, input.personality),
    user: judgeUserPrompt(input.history, input.utterance, input.scenario),
    maxTokens: 1024,
    deterministic: true,
    purpose: "judge",
    fast: true,
  });
  // 거절·차단·형식 오류면 중립 판정으로 대신하고, 기억하지 않는다
  if (raw === null) return { judgment: neutralJudgment(), fallback: true, cached: false };

  const judgment = sanitizeJudgment(raw, input.scenario, input.utterance);
  cache.set(key, judgment);
  return { judgment: structuredClone(judgment), fallback: false, cached: false };
}
