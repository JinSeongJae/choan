// 브라우저는 우리 서버(/api)만 부른다. LLM 키나 숨은 조건은 브라우저에 없다.
import type {
  CustomScenarioRequest,
  CustomScenarioResponse,
  FeedbackReport,
  PublicScenario,
  SessionView,
  StartSessionRequest,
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

export const api = {
  scenarios: () => call<PublicScenario[]>("/scenarios"),
  customScenario: (req: CustomScenarioRequest) =>
    call<CustomScenarioResponse>("/custom-scenarios", { method: "POST", body: JSON.stringify(req) }),
  start: (req: StartSessionRequest) =>
    call<SessionView>("/sessions", { method: "POST", body: JSON.stringify(req) }),
  session: (id: string) => call<SessionView>(`/sessions/${id}`),
  rewind: (id: string, turn: number) =>
    call<SessionView>(`/sessions/${id}/rewind`, { method: "POST", body: JSON.stringify({ turn }) }),
  feedback: (id: string) => call<FeedbackReport>(`/sessions/${id}/feedback`),
  turn: (id: string, text: string) =>
    call<TurnResponse>(`/sessions/${id}/turns`, { method: "POST", body: JSON.stringify({ text }) }),
};
