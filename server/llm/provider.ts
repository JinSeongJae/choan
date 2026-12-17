// LLM 호출을 한 곳에 모은다. 판정·연기·피드백 코드는 어느 회사 모델인지 모른다.
// 기본은 Gemini(GEMINI_API_KEY). LLM_PROVIDER=anthropic이면 Claude(ANTHROPIC_API_KEY).

import { z } from "zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { config } from "../config";
import { recordUsage, type Purpose } from "./usage";

export interface CallOptions {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  /** 판정처럼 같은 입력에 같은 답이 필요한 호출 */
  deterministic?: boolean;
  /** 빠른 호출(생각 최소화). 피드백처럼 품질이 중요한 호출은 false */
  fast?: boolean;
  /** 비용 측정용 분류 (토큰 기록에만 쓴다) */
  purpose?: Purpose;
}

/** JSON 스키마에 맞는 응답. 거절·차단·형식 오류면 null */
export async function generateJson<T extends z.ZodType>(
  schema: T,
  opts: CallOptions,
): Promise<z.infer<T> | null> {
  const raw =
    config.provider === "gemini" ? await geminiJson(schema, opts) : await claudeJson(schema, opts);
  if (raw === null) return null;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** 자유 텍스트 응답. 거절·차단·빈 응답이면 null */
export async function generateText(opts: CallOptions): Promise<string | null> {
  return config.provider === "gemini" ? geminiText(opts) : claudeText(opts);
}

// ---------------------------------------------------------------- Gemini

let gemini: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI {
  if (!gemini) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY가 .env에 없습니다");
    gemini = new GoogleGenAI({ apiKey });
  }
  return gemini;
}

/** Gemini의 responseJsonSchema가 받는 형태로 zod 스키마를 바꾼다 ($schema 키는 지원 목록에 없어서 뺀다) */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema, { io: "output" }) as Record<
    string,
    unknown
  >;
  return rest;
}

const FAST_TIMEOUT_MS = 25_000;
const SLOW_TIMEOUT_MS = 60_000;

function geminiBaseConfig(opts: CallOptions) {
  return {
    systemInstruction: opts.system,
    maxOutputTokens: opts.maxTokens,
    // 판정은 무작위성을 끄고 시드를 고정한다 (Gemini는 temperature·seed를 지원한다)
    ...(opts.deterministic ? { temperature: 0, seed: 7 } : {}),
    ...(opts.fast ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    // 응답이 가끔 20초 넘게 늦어진다. 대화가 무한정 멈추지 않게 시간 제한을 둔다 (넘으면 오류 → "다시 보내 주세요")
    httpOptions: { timeout: opts.fast ? FAST_TIMEOUT_MS : SLOW_TIMEOUT_MS },
  };
}

/** 생각 끄기(thinkingBudget 0)를 거부한 모델. 다음부터는 처음부터 보내지 않는다. */
const noThinkingOff = new Set<string>();

async function geminiCall(opts: CallOptions, extra: Record<string, unknown>): Promise<string | null> {
  const run = (cfg: Record<string, unknown>) =>
    getGemini().models.generateContent({
      model: opts.model,
      contents: opts.user,
      config: { ...geminiBaseConfig(opts), ...extra, ...cfg },
    });
  const withoutThinking = { thinkingConfig: undefined };
  let res;
  if (opts.fast && noThinkingOff.has(opts.model)) {
    res = await run(withoutThinking);
  } else {
    try {
      res = await run({});
    } catch (e) {
      // 생각 끄기를 지원하지 않는 모델은 이유 없이 400 INVALID_ARGUMENT를 돌려준다
      if (opts.fast && e instanceof ApiError && e.status === 400) {
        res = await run(withoutThinking);
        noThinkingOff.add(opts.model);
      } else {
        throw e;
      }
    }
  }
  const um = res.usageMetadata;
  const thinking = um?.thoughtsTokenCount ?? 0;
  recordUsage(opts.purpose ?? "other", {
    inputTokens: um?.promptTokenCount ?? 0,
    // Gemini는 생각 토큰을 출력 요금으로 받는다
    outputTokens: (um?.candidatesTokenCount ?? 0) + thinking,
    thinkingTokens: thinking,
  });
  if (res.promptFeedback?.blockReason) return null;
  const finish = res.candidates?.[0]?.finishReason;
  if (finish && finish !== "STOP" && finish !== "MAX_TOKENS") return null;
  const text = res.text?.trim();
  return text ? text : null;
}

async function geminiJson(schema: z.ZodType, opts: CallOptions): Promise<unknown | null> {
  const text = await geminiCall(opts, {
    responseMimeType: "application/json",
    responseJsonSchema: toGeminiSchema(schema),
  });
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function geminiText(opts: CallOptions): Promise<string | null> {
  return geminiCall(opts, {});
}

// ---------------------------------------------------------------- Claude

let claude: Anthropic | null = null;
const getClaude = () => (claude ??= new Anthropic());

function claudeEffort(opts: CallOptions) {
  return { effort: opts.fast ? ("low" as const) : ("medium" as const) };
}

function recordClaude(opts: CallOptions, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) {
  recordUsage(opts.purpose ?? "other", {
    inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    // Claude의 output_tokens에는 생각 토큰이 이미 들어 있다 (따로 나뉘지 않음)
    outputTokens: u.output_tokens,
    thinkingTokens: 0,
  });
}

async function claudeJson(schema: z.ZodType, opts: CallOptions): Promise<unknown | null> {
  const res = await getClaude().messages.parse({
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
    output_config: { ...claudeEffort(opts), format: zodOutputFormat(schema) },
  });
  recordClaude(opts, res.usage);
  if (res.stop_reason === "refusal") return null;
  return res.parsed_output ?? null;
}

async function claudeText(opts: CallOptions): Promise<string | null> {
  const res = await getClaude().messages.create({
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
    output_config: claudeEffort(opts),
  });
  recordClaude(opts, res.usage);
  if (res.stop_reason === "refusal") return null;
  const text = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return text || null;
}
