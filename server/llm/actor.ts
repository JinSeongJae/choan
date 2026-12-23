import { eul, eun, ga, ro } from "../../shared/josa";
import type { ChatLine } from "../../shared/types";
import type { PersonalityId } from "../../shared/personalities";
import type { ActingDirective } from "../engine/engine";
import type { Scenario } from "../scenarios/schema";
import { config } from "../config";
import { generateText } from "./provider";
import { checkLine, type GuardResult } from "./guard";
import { actorSystemPrompt, actorUserPrompt } from "./prompts";

export interface ActInput {
  scenario: Scenario;
  personality: PersonalityId;
  /** 사용자의 이번 발언까지 포함한 대화 기록 */
  history: ChatLine[];
  directive: ActingDirective;
}

export interface ActOutput {
  text: string;
  /** llm: 첫 생성 통과 / retry: 재생성 통과 / fallback: 안전한 기본 대사 */
  source: "llm" | "retry" | "fallback";
  violations: string[][];
}

/** 대사 생성기. 테스트에서는 가짜 함수로 바꿔 끼운다. null은 생성 실패(거절 등). */
export type LineGenerator = (system: string, user: string) => Promise<string | null>;

export const llmLineGenerator: LineGenerator = (system, user) =>
  generateText({ model: config.models.actor, system, user, maxTokens: 400, fast: true, purpose: "actor" });

/** 이름표·따옴표·줄바꿈 정리 */
export function cleanLine(raw: string, counterpartRole: string): string {
  let t = raw.trim();
  t = t.replace(new RegExp(`^(상대|${counterpartRole})\\s*(\\([^)]*\\))?\\s*[:：]\\s*`), "");
  t = t.replace(/^["“'‘]+|["”'’]+$/g, "");
  return t.replace(/\s*\n+\s*/g, " ").trim();
}

/** {offer} 바로 뒤의 조사를 받침에 맞게 고른다 ("(으)로", "을", "를" 등 무엇이 적혀 있어도) */
const OFFER_RE = /\{offer\}(\(으\)로|으로|로|\(을\)를|\(를\)|을|를|\(은\)는|은|는|\(이\)가|이|가)?/g;

export function fallbackLine(scenario: Scenario, directive: ActingDirective): string {
  const label = scenario.outcomeLadder[directive.allowedOffer] ?? "";
  return scenario.fallbackLines[directive.stance].replace(OFFER_RE, (_m, p?: string) => {
    if (!p) return label;
    if (p.endsWith("로")) return ro(label);
    if (p.endsWith("를") || p === "을") return eul(label);
    if (p.endsWith("는") || p === "은") return eun(label);
    return ga(label);
  });
}

/** 대사 생성 → 가드 검사 → 걸리면 1회 재생성 → 그래도 걸리면 안전한 기본 대사 */
export async function act(input: ActInput, generate: LineGenerator = llmLineGenerator): Promise<ActOutput> {
  const { scenario, directive, history } = input;
  const lastUser = [...history].reverse().find((l) => l.speaker === "user")?.text ?? "";
  const guard = (text: string): GuardResult =>
    checkLine(text, {
      outcomeLadder: scenario.outcomeLadder,
      allowedOffer: directive.allowedOffer,
      guardKeywords: scenario.hidden.guardKeywords,
      ladderPhrases: scenario.hidden.ladderPhrases,
      lastUserText: lastUser,
      ending: directive.endConversation,
    });

  const system = actorSystemPrompt(scenario, input.personality);
  const violations: string[][] = [];

  let feedback: string[] | undefined;
  for (const attempt of ["llm", "retry"] as const) {
    const raw = await generate(system, actorUserPrompt(history, directive, scenario, feedback));
    if (raw === null) {
      violations.push(["생성 실패(거절 또는 빈 응답)"]);
      feedback = ["빈 응답"];
      continue;
    }
    const text = cleanLine(raw, scenario.counterpartRole);
    const g = guard(text);
    if (g.ok && text) return { text, source: attempt, violations };
    violations.push(g.violations.length ? g.violations : ["빈 대사"]);
    feedback = g.violations;
  }
  return { text: fallbackLine(scenario, directive), source: "fallback", violations };
}
