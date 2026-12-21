// 관리자 첫 화면의 숫자. 통계는 날짜별 횟수뿐이고, 누가 했는지·무슨 말을 했는지는 담지 않는다.

import type { Records } from "./records";
import type { AdminUser } from "./admin";

/** 날짜별로 더해 가는 횟수 */
export const COUNTERS = [
  "visits", // 사이트 방문 (탭마다 한 번)
  "starts", // 대화 시작
  "finishes", // 처음 시도를 끝까지 함 (되감은 시도는 세지 않는다)
  "rewinds",
  "cards", // 실전 대본 카드
  "swaps", // 역할 바꾸기
  "calls", // 음성 통화
  "aiCalls",
  "aiInput",
  "aiOutput",
  "ttsChars",
] as const;
export type Counter = (typeof COUNTERS)[number];
export type Counts = Partial<Record<Counter, number>> & { scenarios?: Record<string, number> };

export interface DayStats {
  /** 한국 날짜 YYYY-MM-DD */
  day: string;
  counts: Record<Counter, number>;
  scenarios: Record<string, number>;
  /** 예상 AI 비용(달러) */
  costUsd: number;
}

export interface AdminOverview {
  members: { total: number; /** 비회원 계정 수 */ guests: number; newWeek: number; activeWeek: number; /** 너무 많아 일부만 셌는가 */ partial: boolean };
  /** 상황별로 단계마다 달성한 사람 수 (비회원 포함). reached[0] = 1단계 이상 */
  stages: { scenarioId: string; reached: number[] }[];
  /** 오래된 날부터 오늘까지 7일 */
  days: DayStats[];
  /** 서버가 켜진 뒤 센 오늘의 AI 요청과 하루 한도 */
  limit: { used: number; max: number };
}

/** 한국 시간 기준 날짜 */
export const dayKey = (t: number) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);

export function lastDays(now: number, n = 7): string[] {
  return Array.from({ length: n }, (_, i) => dayKey(now - (n - 1 - i) * 86_400_000));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

export function toDayStats(day: string, raw: unknown, cost: (input: number, output: number) => number): DayStats {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const counts = Object.fromEntries(COUNTERS.map((c) => [c, num(r[c])])) as Record<Counter, number>;
  const s = r.scenarios && typeof r.scenarios === "object" ? (r.scenarios as Record<string, unknown>) : {};
  const scenarios = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, num(v)]));
  return { day, counts, scenarios, costUsd: cost(counts.aiInput, counts.aiOutput) };
}

const WEEK = 7 * 86_400_000;
const within = (s: string | null, now: number) => s !== null && now - Date.parse(s) <= WEEK;

export function memberSummary(all: AdminUser[], partial: boolean, now: number): AdminOverview["members"] {
  const users = all.filter((u) => !u.guest);
  return {
    total: users.length,
    guests: all.length - users.length,
    newWeek: users.filter((u) => within(u.createdAt, now)).length,
    activeWeek: users.filter((u) => within(u.lastActiveAt, now)).length,
    partial,
  };
}

export function stageSummary(records: Records[]): AdminOverview["stages"] {
  const by = new Map<string, number[]>();
  for (const r of records) {
    for (const [id, stage] of Object.entries(r.progress)) {
      const reached = by.get(id) ?? [0, 0, 0];
      for (let i = 0; i < reached.length && i < stage; i++) reached[i]! += 1;
      by.set(id, reached);
    }
  }
  return [...by].map(([scenarioId, reached]) => ({ scenarioId, reached })).sort((a, b) => b.reached[0]! - a.reached[0]!);
}
