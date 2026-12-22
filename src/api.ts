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

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? "오류가 났습니다");
  }
  return body as T;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

// 대화를 시작할 때 받은 열쇠. 메모리에만 두고(새로고침하면 사라짐), 그 대화의 요청에만 붙인다.
const sessionKeys = new Map<string, string>();
/** 이 대화의 요청에 붙일 헤더 (음성 요청처럼 call을 거치지 않는 곳에서도 쓴다) */
export const sessionHeaders = (id: string): Record<string, string> => {
  const key = sessionKeys.get(id);
  return key ? { [SESSION_KEY_HEADER]: key } : {};
};
const inSession = <T>(id: string, path: string, init?: RequestInit) =>
  call<T>(`/sessions/${id}${path}`, { ...init, headers: { ...sessionHeaders(id), ...init?.headers } });

export const api = {
  admin: {
    overview: (token: string) => call<AdminOverview>("/admin/overview", { headers: bearer(token) }),
    users: (token: string, page?: string) =>
      call<AdminUserList>(`/admin/users${page ? `?page=${encodeURIComponent(page)}` : ""}`, { headers: bearer(token) }),
    user: (token: string, uid: string) => call<AdminUserDetail>(`/admin/users/${uid}`, { headers: bearer(token) }),
    logs: (token: string) => call<AccessLog[]>("/admin/logs", { headers: bearer(token) }),
    remove: (token: string, uid: string) =>
      call<{ ok: true }>(`/admin/users/${uid}`, { method: "DELETE", headers: bearer(token) }),
  },
  visit: () => call<{ ok: true }>("/visit", { method: "POST" }),
  scenarios: () => call<PublicScenario[]>("/scenarios"),
  customScenario: (req: CustomScenarioRequest) =>
    call<CustomScenarioResponse>("/custom-scenarios", { method: "POST", body: JSON.stringify(req) }),
  start: async (req: StartSessionRequest) => {
    const { sessionKey, ...view } = await call<SessionView & { sessionKey: string }>("/sessions", {
      method: "POST",
      body: JSON.stringify(req),
    });
    sessionKeys.set(view.sessionId, sessionKey);
    return view as SessionView;
  },
  session: (id: string) => inSession<SessionView>(id, ""),
  rewind: (id: string, turn: number) =>
    inSession<SessionView>(id, "/rewind", { method: "POST", body: JSON.stringify({ turn }) }),
  feedback: (id: string) => inSession<FeedbackReport>(id, "/feedback"),
  callStarted: (id: string) => inSession<{ ok: true }>(id, "/call", { method: "POST" }),
  swapStart: (id: string) => inSession<SwapView>(id, "/swap", { method: "POST" }),
  swapTurn: (id: string, text: string) =>
    inSession<SwapView>(id, "/swap/turns", { method: "POST", body: JSON.stringify({ text }) }),
  swapReflection: (id: string) => inSession<SwapReflection>(id, "/swap/reflection", { method: "POST" }),
  turn: (id: string, text: string) =>
    inSession<TurnResponse>(id, "/turns", { method: "POST", body: JSON.stringify({ text }) }),
};
