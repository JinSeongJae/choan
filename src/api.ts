// 브라우저는 우리 서버(/api)만 부른다. LLM 키나 숨은 조건은 브라우저에 없다.
import type { AccessLog, AdminUserDetail, AdminUserList } from "../shared/admin";
import type { AdminOverview } from "../shared/adminStats";
import type { ScriptCard } from "../shared/card";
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
  start: (req: StartSessionRequest) =>
    call<SessionView>("/sessions", { method: "POST", body: JSON.stringify(req) }),
  session: (id: string) => call<SessionView>(`/sessions/${id}`),
  rewind: (id: string, turn: number) =>
    call<SessionView>(`/sessions/${id}/rewind`, { method: "POST", body: JSON.stringify({ turn }) }),
  feedback: (id: string) => call<FeedbackReport>(`/sessions/${id}/feedback`),
  callStarted: (id: string) => call<{ ok: true }>(`/sessions/${id}/call`, { method: "POST" }),
  card: (id: string) => call<ScriptCard>(`/sessions/${id}/card`, { method: "POST" }),
  swapStart: (id: string) => call<SwapView>(`/sessions/${id}/swap`, { method: "POST" }),
  swapTurn: (id: string, text: string) =>
    call<SwapView>(`/sessions/${id}/swap/turns`, { method: "POST", body: JSON.stringify({ text }) }),
  swapReflection: (id: string) => call<SwapReflection>(`/sessions/${id}/swap/reflection`, { method: "POST" }),
  turn: (id: string, text: string) =>
    call<TurnResponse>(`/sessions/${id}/turns`, { method: "POST", body: JSON.stringify({ text }) }),
};
