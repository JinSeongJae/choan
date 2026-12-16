import "dotenv/config";

export type Provider = "gemini" | "anthropic";

const provider: Provider =
  process.env.LLM_PROVIDER === "anthropic" ? "anthropic" : "gemini";

const DEFAULT_MODELS: Record<Provider, { judge: string; actor: string; feedback: string }> = {
  // 2.5 계열은 새 사용자에게 막혀 있다 (2026-12 확인). Pro 텍스트 모델이 없어 피드백은 최신 Flash.
  gemini: { judge: "gemini-3.5-flash", actor: "gemini-3.5-flash", feedback: "gemini-3.8-flash" },
  anthropic: { judge: "claude-haiku-5-5", actor: "claude-haiku-5-5", feedback: "claude-opus-5-5" },
};

export const config = {
  port: Number(process.env.PORT ?? 8787),
  provider,
  models: {
    judge: process.env.JUDGE_MODEL || DEFAULT_MODELS[provider].judge,
    actor: process.env.ACTOR_MODEL || DEFAULT_MODELS[provider].actor,
    feedback: process.env.FEEDBACK_MODEL || DEFAULT_MODELS[provider].feedback,
  },
} as const;
