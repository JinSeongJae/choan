// 공개 주소로 배포하면 누구나 우리 Gemini 키로 요청을 보낼 수 있다. 그래서 두 겹으로 막는다.
//  1) IP별 횟수 제한 (10분 창)
//  2) 서버 전체 하루 AI 호출 상한 (비용 폭주 방지)
// 메모리에만 두므로 서버가 다시 켜지면 초기화된다 (무료 서버 한 대 기준으로 충분).

import type { NextFunction, Request, Response } from "express";

export interface RateLimitOptions {
  /** 꺼 두면 아무것도 막지 않는다 (개발·테스트 기본) */
  enabled: boolean;
  windowMs: number;
  /** 경로 종류별 IP당 최대 횟수 */
  perIp: Record<LimitKind, number>;
  /** 서버 전체 하루 AI 호출 상한 */
  dailyAiCalls: number;
}

export type LimitKind = "session" | "turn" | "custom" | "feedback" | "rewind" | "speech" | "admin" | "account" | "visit" | "log";

/** AI를 부르는 요청 */
const AI_KINDS: LimitKind[] = ["turn", "custom", "feedback"];

export const DEFAULT_LIMITS: RateLimitOptions = {
  enabled: false,
  windowMs: 10 * 60 * 1000,
  // speech: 상대 대사 음성 (대사마다 1번, 다시 듣기 포함). AI 호출 상한과는 따로 센다
  perIp: { session: 30, turn: 60, custom: 8, feedback: 20, rewind: 30, speech: 150, admin: 200, account: 10, visit: 30, log: 300 },
  dailyAiCalls: 3000,
};

export function limitsFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitOptions {
  const on = env.RATE_LIMIT ? env.RATE_LIMIT !== "0" : env.NODE_ENV === "production";
  const daily = Number(env.DAILY_AI_LIMIT);
  return {
    ...DEFAULT_LIMITS,
    enabled: on,
    dailyAiCalls: Number.isFinite(daily) && daily > 0 ? daily : DEFAULT_LIMITS.dailyAiCalls,
  };
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  private day = "";
  private aiCalls = 0;

  constructor(
    private opts: RateLimitOptions,
    private now: () => number = Date.now,
  ) {}

  /** 막아야 하면 사용자에게 보여 줄 문장, 아니면 null (통과하면 횟수를 센다) */
  check(kind: LimitKind, ip: string): string | null {
    if (!this.opts.enabled) return null;
    const t = this.now();

    const today = new Date(t).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.aiCalls = 0;
    }
    const isAi = AI_KINDS.includes(kind);
    if (isAi && this.aiCalls >= this.opts.dailyAiCalls) {
      return "오늘 연습 가능한 양을 모두 썼어요. 내일 다시 이용해 주세요";
    }

    const key = `${kind}:${ip}`;
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < this.opts.windowMs);
    if (recent.length >= this.opts.perIp[kind]) {
      this.hits.set(key, recent);
      return "요청이 너무 많아요. 몇 분 뒤에 다시 시도해 주세요";
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (isAi) this.aiCalls++;
    if (this.hits.size > 20_000) this.sweep(t);
    return null;
  }

  /** 서버가 켜진 뒤 센 오늘의 AI 요청과 하루 한도 */
  aiToday(): { used: number; max: number } {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    return { used: today === this.day ? this.aiCalls : 0, max: this.opts.dailyAiCalls };
  }

  middleware(kind: LimitKind) {
    return (req: Request, res: Response, next: NextFunction) => {
      const msg = this.check(kind, req.ip ?? "unknown");
      if (msg) {
        res.status(429).json({ error: msg });
        return;
      }
      next();
    };
  }

  private sweep(t: number) {
    for (const [k, v] of this.hits) {
      if (v.every((x) => t - x >= this.opts.windowMs)) this.hits.delete(k);
    }
  }
}
