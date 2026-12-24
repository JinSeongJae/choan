// 로그를 받아 검사하고 저장한다. Deno 전용 기능은 index.ts에만 두어, 이 파일은 vitest로 그대로 시험한다.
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
const MAX_BODY = 512;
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

export interface Env {
  /** 로그를 받아 줄 사이트 주소 (쉼표로 여러 개) */
  LOG_ALLOWED_ORIGINS?: string;
  /** IP 해시에 섞는 비밀 값 */
  LOG_IP_SALT?: string;
  // 아래는 Supabase가 함수에 저절로 넣어 준다
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEYS?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

/** 새 secret 키는 apikey 헤더로만, 예전 service_role 키(JWT)는 Authorization에도 넣는다 */
function dbHeaders(env: Env): Record<string, string> | null {
  try {
    const key = (JSON.parse(env.SUPABASE_SECRET_KEYS ?? "{}") as Record<string, string>).default;
    if (key) return { apikey: key };
  } catch {
    // 형식이 다르면 예전 키를 쓴다
  }
  const old = env.SUPABASE_SERVICE_ROLE_KEY;
  return old ? { apikey: old, Authorization: `Bearer ${old}` } : null;
}

/** 날마다 달라지는 IP 해시. 비밀 값을 모르면 되돌리거나 다음 날과 이을 수 없다 */
export async function clientHash(ip: string, salt: string, now: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const day = new Date(now).toISOString().slice(0, 10);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${day}|${ip}`));
  return [...new Uint8Array(sig)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function handleLog(req: Request, env: Env, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = (env.LOG_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return new Response(null, { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const reply = (status: number) => new Response(null, { status, headers });

  if (req.method === "OPTIONS") return reply(204);
  if (req.method !== "POST") return reply(405);
  if (Number(req.headers.get("Content-Length") ?? 0) > MAX_BODY) return reply(413);

  let log: LogBody | null = null;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return reply(413);
    log = parseLog(JSON.parse(text), now);
  } catch {
    // JSON이 아니다
  }
  if (!log) return reply(400);

  const auth = dbHeaders(env);
  if (!env.SUPABASE_URL || !env.LOG_IP_SALT || !auth) {
    console.error("[service-log] 설정이 빠졌습니다");
    return reply(503);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const res = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/write_service_log`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_client: await clientHash(ip, env.LOG_IP_SALT, now),
        p_event: log.event,
        p_level: log.level,
        p_page: log.page,
        p_duration: log.durationMs ?? null,
        p_code: log.code ?? null,
        p_occurred: log.occurredAt,
      }),
    });
    if (!res.ok) {
      console.error("[service-log] 저장 실패:", res.status);
      return reply(503);
    }
    return reply((await res.json()) === true ? 204 : 429);
  } catch {
    console.error("[service-log] 데이터베이스에 연결하지 못했습니다");
    return reply(503);
  }
}
