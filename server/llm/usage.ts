// 한 판당 AI 비용 측정: LLM 호출마다 토큰 수를 기록하고, 세션(한 판)별로 모은다.
// 어느 세션의 호출인지는 AsyncLocalStorage로 알아낸다 (판정·연기·피드백 코드는 세션을 몰라도 된다).
// 대화 내용은 기록하지 않는다. 토큰 수와 호출 횟수만 센다.

import { AsyncLocalStorage } from "node:async_hooks";

export type Purpose = "judge" | "actor" | "feedback" | "custom" | "card" | "swap" | "other";

export interface TokenCount {
  calls: number;
  inputTokens: number;
  /** 생각 토큰을 포함한 출력 토큰 (Gemini·Claude 모두 생각 토큰은 출력 요금으로 받는다) */
  outputTokens: number;
  /** 출력 중 생각 토큰 (참고용) */
  thinkingTokens: number;
}

export interface Usage extends TokenCount {
  byPurpose: Partial<Record<Purpose, TokenCount>>;
  /** 음성으로 바꾼 글자 수 (Google Cloud TTS는 글자 수로 요금을 받는다) */
  ttsChars: number;
  ttsCalls: number;
}

export function emptyUsage(): Usage {
  return { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, byPurpose: {}, ttsChars: 0, ttsCalls: 0 };
}

const store = new AsyncLocalStorage<Usage>();

/** fn 안에서 일어나는 LLM 호출의 토큰을 usage에 더한다 */
export function withUsage<T>(usage: Usage, fn: () => Promise<T>): Promise<T> {
  return store.run(usage, fn);
}

let listener: ((t: { inputTokens: number; outputTokens: number }) => void) | null = null;
/** 모든 AI 호출의 토큰 수를 받는다 (관리자 통계용) */
export function onUsage(fn: typeof listener) {
  listener = fn;
}

/** provider가 호출마다 부른다. 기록할 세션이 없으면(예: 상황 만들기) 아무것도 하지 않는다 */
export function recordUsage(
  purpose: Purpose,
  t: { inputTokens: number; outputTokens: number; thinkingTokens: number },
): void {
  listener?.(t);
  const u = store.getStore();
  if (!u) return;
  const add = (c: TokenCount) => {
    c.calls += 1;
    c.inputTokens += t.inputTokens;
    c.outputTokens += t.outputTokens;
    c.thinkingTokens += t.thinkingTokens;
  };
  add(u);
  add((u.byPurpose[purpose] ??= { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0 }));
}

/**
 * 100만 토큰당 단가 (미국 달러). 환경 변수로 바꿀 수 있다.
 * 기본값은 Gemini 3.6 Flash 정가(입력 $1.50, 출력 $7.50, 2027-01-01부터)로, 할인 기간보다 보수적이다.
 * gemini-3.5-flash 호출은 3.6 Flash로 넘어간다. 단가는 공식 가격표에서 다시 확인할 것:
 * https://ai.google.dev/gemini-api/docs/pricing
 */
export function prices(): { input: number; output: number } {
  const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return v && Number.isFinite(n) && n >= 0 ? n : d;
  };
  return {
    input: num(process.env.PRICE_INPUT_PER_M, 1.5),
    output: num(process.env.PRICE_OUTPUT_PER_M, 7.5),
  };
}

/** 예상 비용 (달러) */
export function costUsd(t: TokenCount, p = prices()): number {
  return (t.inputTokens * p.input + t.outputTokens * p.output) / 1_000_000;
}

/** 로그 한 줄용 요약 */
export function describeUsage(u: Usage): string {
  const parts = (Object.entries(u.byPurpose) as [Purpose, TokenCount][]).map(
    ([k, c]) => `${k} ${c.calls}번 입력 ${c.inputTokens} 출력 ${c.outputTokens}`,
  );
  const tts = u.ttsCalls ? `, 음성 ${u.ttsCalls}번 ${u.ttsChars}자` : "";
  return `호출 ${u.calls}번, 입력 ${u.inputTokens} · 출력 ${u.outputTokens}(생각 ${u.thinkingTokens}) 토큰, 약 $${costUsd(u).toFixed(4)} [${parts.join(" / ")}]${tts}`;
}
