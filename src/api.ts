// 브라우저는 우리 서버(/api)만 부른다. LLM 키나 숨은 조건은 브라우저에 없다.
import type { AccessLog, AdminUserDetail, AdminUserList } from "../shared/admin";
import type { AdminOverview } from "../shared/adminStats";
import type {
  CustomScenarioRequest,
  CustomScenarioResponse,
  FeedbackReport,
  PublicScenario,
  SessionView,
  StartSessionRequest,
  SwapReflection,
  SwapView,
  TurnResponse,
} from "../shared/types";
import { SESSION_KEY_HEADER } from "../shared/types";
import type { LogAction, LogEvent, ServiceLogList } from "../shared/serviceLog";
import { logApiError, sendLog } from "./log";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** 기다리는 시간. 서버가 AI를 기다리는 시간(server/llm/provider.ts)보다 길게 잡아, 서버의 안내가 먼저 오게 한다 */
export const TIMEOUT_MS = {
  /** 자고 있던 서버가 깨어나는 시간까지 */
  normal: 60_000,
  /** 판정 25초 + 대사 25초씩 최대 두 번, 결과 만들기 60초 */
  ai: 100_000,
  /** 60초짜리 생성을 최대 두 번 */
  custom: 150_000,
} as const;

/** 요청 → 로그에 남길 이름과, 성공했을 때의 이벤트. 주소에는 대화 번호가 있어서 로그에 그대로 쓰지 않는다 */
const LOGGED: [method: string, path: RegExp, action: LogAction, done?: LogEvent][] = [
  ["GET", /^\/scenarios$/, "scenarios"],
  ["POST", /^\/custom-scenarios$/, "custom_scenario", "custom_scenario_requested"],
  ["POST", /^\/sessions$/, "session", "practice_started"],
  ["GET", /^\/sessions\/[^/]+$/, "session"],
  ["POST", /^\/sessions\/[^/]+\/turns$/, "turn", "turn_completed"],
  ["POST", /^\/sessions\/[^/]+\/end$/, "end", "practice_ended"],
  ["POST", /^\/sessions\/[^/]+\/rewind$/, "rewind", "rewind_used"],
  ["GET", /^\/sessions\/[^/]+\/feedback$/, "feedback", "result_viewed"],
  ["POST", /^\/sessions\/[^/]+\/call$/, "call", "call_started"],
  ["POST", /^\/sessions\/[^/]+\/swap$/, "swap_start", "swap_started"],
  ["POST", /^\/sessions\/[^/]+\/swap\/turns$/, "swap_turn", "swap_turn_completed"],
  ["POST", /^\/sessions\/[^/]+\/swap\/reflection$/, "swap_reflection", "swap_finished"],
  ["GET", /^\/admin\//, "admin"],
  ["DELETE", /^\/admin\//, "admin"],
];

/** 요청을 보내고 결과를 로그에 남긴다. 로그가 실패해도 요청의 결과는 그대로다 */
async function call<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  const [, , action, done] = LOGGED.find(([m, p]) => m === (init?.method ?? "GET") && p.test(path)) ?? ["", /./, "other" as const];
  const from = performance.now();
  try {
    const body = await request<T>(path, init, timeoutMs);
    if (done) sendLog(done, { durationMs: performance.now() - from });
    return body;
  } catch (e) {
    logApiError(action, e instanceof ApiError ? e.status : 0, performance.now() - from);
    throw e;
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs: number = TIMEOUT_MS.normal): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  const lost = () =>
    new ApiError(
      0,
      stop.signal.aborted
        ? "응답이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요"
        : "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요",
    );
  try {
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        ...init,
        headers: { "Content-Type": "application/json", ...init?.headers },
        signal: stop.signal,
      });
    } catch {
      throw lost();
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? "오류가 났습니다");
    }
    // 본문을 받다가 끊긴 응답을 성공으로 넘기지 않는다 (이 API의 성공 응답에는 언제나 본문이 있다)
    if (body === null) throw lost();
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

// 대화를 시작할 때 받은 열쇠. 메모리에만 두고(새로고침하면 사라짐), 그 대화의 요청에만 붙인다.
const sessionKeys = new Map<string, string>();
/** 이 대화의 요청에 붙일 헤더 (음성 요청처럼 call을 거치지 않는 곳에서도 쓴다) */
export const sessionHeaders = (id: string): Record<string, string> => {
  const key = sessionKeys.get(id);
  return key ? { [SESSION_KEY_HEADER]: key } : {};
};
const inSession = <T>(id: string, path: string, init?: RequestInit, timeoutMs?: number) =>
  call<T>(`/sessions/${id}${path}`, { ...init, headers: { ...sessionHeaders(id), ...init?.headers } }, timeoutMs);

export const api = {
  admin: {
    overview: (token: string) => call<AdminOverview>("/admin/overview", { headers: bearer(token) }),
    users: (token: string, page?: string) =>
      call<AdminUserList>(`/admin/users${page ? `?page=${encodeURIComponent(page)}` : ""}`, { headers: bearer(token) }),
    user: (token: string, uid: string) => call<AdminUserDetail>(`/admin/users/${uid}`, { headers: bearer(token) }),
    logs: (token: string) => call<AccessLog[]>("/admin/logs", { headers: bearer(token) }),
    serviceLogs: (token: string, errorsOnly: boolean) =>
      call<ServiceLogList>(`/admin/service-logs${errorsOnly ? "?errors=1" : ""}`, { headers: bearer(token) }),
    remove: (token: string, uid: string) =>
      call<{ ok: true }>(`/admin/users/${uid}`, { method: "DELETE", headers: bearer(token) }),
  },
  visit: () => call<{ ok: true }>("/visit", { method: "POST" }),
  scenarios: () => call<PublicScenario[]>("/scenarios"),
  customScenario: (req: CustomScenarioRequest) =>
    call<CustomScenarioResponse>("/custom-scenarios", { method: "POST", body: JSON.stringify(req) }, TIMEOUT_MS.custom),
  start: async (req: StartSessionRequest) => {
    const { sessionKey, ...view } = await call<SessionView & { sessionKey: string }>("/sessions", {
      method: "POST",
      body: JSON.stringify(req),
    });
    sessionKeys.set(view.sessionId, sessionKey);
    return view as SessionView;
  },
  session: (id: string) => inSession<SessionView>(id, ""),
  /** attempt: 지금 보고 있는 시도 번호. 응답만 끊겨서 다시 눌러도 되감은 화면을 다시 받는다 */
  /** 사용자가 직접 대화를 끝낸다. 이미 끝난 대화여도 그대로 답이 온다 */
  end: (id: string) => inSession<SessionView>(id, "/end", { method: "POST" }),
  rewind: (id: string, turn: number, attempt: number) =>
    inSession<SessionView>(id, "/rewind", { method: "POST", body: JSON.stringify({ turn, attempt }) }),
  feedback: (id: string) => inSession<FeedbackReport>(id, "/feedback", undefined, TIMEOUT_MS.ai),
  callStarted: (id: string) => inSession<{ ok: true }>(id, "/call", { method: "POST" }),
  swapStart: (id: string) => inSession<SwapView>(id, "/swap", { method: "POST" }, TIMEOUT_MS.ai),
  /** turn: 이 말이 몇 번째 턴인지. 응답만 끊겨서 다시 보내도 서버가 턴을 두 번 쓰지 않는다 */
  swapTurn: (id: string, text: string, turn: number) =>
    inSession<SwapView>(id, "/swap/turns", { method: "POST", body: JSON.stringify({ text, turn }) }, TIMEOUT_MS.ai),
  swapReflection: (id: string) => inSession<SwapReflection>(id, "/swap/reflection", { method: "POST" }, TIMEOUT_MS.ai),
  turn: (id: string, text: string, turn: number) =>
    inSession<TurnResponse>(id, "/turns", { method: "POST", body: JSON.stringify({ text, turn }) }, TIMEOUT_MS.ai),
};
