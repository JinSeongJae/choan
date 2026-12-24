// 이용 로그의 허용 목록과 검증. 브라우저(보내기)와 서버(받기)가 함께 쓴다.
// 원칙: 정해 둔 값만 통과시킨다. 자유롭게 쓴 글이 들어올 칸이 없어서 입력 원문이나 개인정보가 저장될 수 없다.

export const EVENTS = [
  "page_view",
  // 주요 기능
  "practice_started",
  "turn_completed",
  "practice_ended",
  "result_viewed",
  "rewind_used",
  "call_started",
  "custom_scenario_requested",
  "swap_started",
  "swap_turn_completed",
  "swap_finished",
  // 기록 저장
  "record_saved",
  "record_save_failed",
  "account_saved",
  "account_save_failed",
  // 오류
  "api_error",
  "program_error",
] as const;
export const LEVELS = ["info", "warn", "error"] as const;
export const PAGES = ["intro", "setup", "chat", "result", "swap", "collection", "account", "admin"] as const;
/** api_error의 code 앞부분: 어떤 요청이 실패했는가 */
export const ACTIONS = [
  "scenarios", "custom_scenario", "session", "turn", "end", "rewind", "feedback", "call",
  "swap_start", "swap_turn", "swap_reflection", "speech", "admin", "account_delete", "other",
] as const;
/** program_error의 code: 오류의 종류. 메시지는 받지 않는다 (입력한 글이 섞일 수 있다) */
export const ERROR_KINDS = ["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError", "DOMException", "Other"] as const;

export type LogEvent = (typeof EVENTS)[number];
export type LogLevel = (typeof LEVELS)[number];
export type LogPage = (typeof PAGES)[number];
export type LogAction = (typeof ACTIONS)[number];
export type LogErrorKind = (typeof ERROR_KINDS)[number];

export interface LogBody {
  event: LogEvent;
  level: LogLevel;
  page: LogPage;
  occurredAt: string;
  durationMs?: number;
  code?: string;
}

const FIELDS = ["event", "level", "page", "occurredAt", "durationMs", "code"];
const MAX_DURATION_MS = 600_000;
/** 브라우저 시계가 이보다 어긋나면 서버 시각을 쓴다 */
const CLOCK_SKEW_MS = 10 * 60_000;

const has = (list: readonly string[], v: unknown): v is string => typeof v === "string" && list.includes(v);

function codeOk(event: string, code: unknown): boolean {
  if (event === "api_error") {
    if (typeof code !== "string") return false;
    const m = /^([a-z_]+):(0|[1-5]\d\d)$/.exec(code);
    return m !== null && has(ACTIONS, m[1]);
  }
  if (event === "program_error") return has(ERROR_KINDS, code);
  return code === undefined;
}

/** 맞으면 저장할 값, 하나라도 어긋나면 null */
export function parseLog(raw: unknown, now: number): LogBody | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  // 모르는 칸이 하나라도 있으면 통째로 거절한다
  if (Object.keys(b).some((k) => !FIELDS.includes(k))) return null;
  if (!has(EVENTS, b.event) || !has(LEVELS, b.level) || !has(PAGES, b.page)) return null;
  if (!codeOk(b.event, b.code)) return null;
  const d = b.durationMs;
  if (d !== undefined && !(Number.isInteger(d) && (d as number) >= 0 && (d as number) <= MAX_DURATION_MS)) return null;
  if (typeof b.occurredAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(b.occurredAt)) return null;
  const at = Date.parse(b.occurredAt);
  if (Number.isNaN(at)) return null;
  return {
    event: b.event as LogEvent,
    level: b.level as LogLevel,
    page: b.page as LogPage,
    occurredAt: new Date(Math.abs(at - now) > CLOCK_SKEW_MS ? now : at).toISOString(),
    durationMs: d as number | undefined,
    code: b.code as string | undefined,
  };
}

/** 저장하고 관리자 화면에 보여 주는 한 줄. 누구인지 알 수 있는 값은 없다 */
export interface ServiceLog {
  event: LogEvent;
  level: LogLevel;
  page: LogPage;
  durationMs: number | null;
  code: string | null;
  /** 일이 생긴 시각 (ISO) */
  at: string;
}
export interface ServiceLogList {
  /** 로그 수집이 켜져 있는지 */
  enabled: boolean;
  logs: ServiceLog[];
}
