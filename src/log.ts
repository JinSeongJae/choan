// 서비스 로그. 정해 둔 이벤트 이름·화면 이름·걸린 시간만 보낸다.
// - 대화 내용, 이름, 이메일, 계정 번호, 대화 번호, 주소, 오류 메시지 원문은 보내지 않는다 (받는 쪽도 거절한다)
// - 기다리지 않고 보내며, 실패해도 조용히 넘어간다. 앱의 기능은 로그와 상관없이 돌아간다
// - 빌드할 때 VITE_LOG_URL이 없으면 아무것도 보내지 않는다

import type { LogAction, LogBody, LogErrorKind, LogEvent, LogLevel, LogPage } from "../supabase/functions/service-log/handler";

const LEVEL: Partial<Record<LogEvent, LogLevel>> = {
  record_save_failed: "error",
  account_save_failed: "error",
  api_error: "error",
  program_error: "error",
};

/** 한 번 열린 화면에서 보내는 최대 개수 (오류가 되풀이돼도 쏟아지지 않게) */
const MAX_PER_LOAD = 200;
/** 같은 오류는 이 시간 안에 다시 보내지 않는다 */
const SAME_ERROR_MS = 10_000;
/** 받는 쪽이 바쁘거나 고장 났을 때 쉬는 시간 */
const REST_MS = 60_000;

let page: LogPage = "intro";
let sent = 0;
let restUntil = 0;
const lastError = new Map<string, number>();

export interface LogExtra {
  level?: LogLevel;
  durationMs?: number;
  code?: string;
}

/** 로그를 하나 보낸다. 절대 오류를 던지지 않고, 기다릴 필요도 없다 */
export function sendLog(event: LogEvent, extra: LogExtra = {}): void {
  try {
    const url = import.meta.env.VITE_LOG_URL as string | undefined;
    const now = Date.now();
    if (!url || sent >= MAX_PER_LOAD || now < restUntil) return;
    const level = extra.level ?? LEVEL[event] ?? "info";
    if (level !== "info") {
      const key = `${event}|${extra.code ?? ""}`;
      if (now - (lastError.get(key) ?? -Infinity) < SAME_ERROR_MS) return;
      lastError.set(key, now);
    }
    sent++;
    const body: LogBody = {
      event,
      level,
      page,
      occurredAt: new Date(now).toISOString(),
      durationMs: extra.durationMs === undefined ? undefined : Math.min(Math.max(Math.round(extra.durationMs), 0), 600_000),
      code: extra.code,
    };
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      // 화면을 닫는 중이어도 끝까지 보낸다
      keepalive: true,
    })
      .then((res) => {
        if (res.status === 429 || res.status >= 500) restUntil = Date.now() + REST_MS;
      })
      .catch(() => {
        restUntil = Date.now() + REST_MS;
      });
  } catch {
    // 로그 때문에 앱이 멈추면 안 된다
  }
}

/** 화면이 바뀌었을 때 */
export function logPage(next: LogPage) {
  page = next;
  sendLog("page_view");
}

/** 요청 실패. status 0은 연결 실패나 시간 초과. 4xx는 서비스 고장이 아닌 경우가 많아 warn으로 */
export function logApiError(action: LogAction, status: number, durationMs?: number) {
  sendLog("api_error", { level: status >= 400 && status < 500 ? "warn" : "error", code: `${action}:${status}`, durationMs });
}

const KINDS: readonly LogErrorKind[] = ["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError"];

/** 프로그램 오류. 메시지와 위치에는 입력한 글이나 주소가 섞일 수 있어 종류만 남긴다 */
export function logProgramError(e: unknown) {
  const name = e instanceof Error ? e.name : "";
  // 요청 실패는 api_error로 이미 남겼다
  if (name === "ApiError") return;
  const isDom = typeof DOMException !== "undefined" && e instanceof DOMException;
  const code: LogErrorKind = isDom ? "DOMException" : (KINDS.find((k) => k === name) ?? "Other");
  sendLog("program_error", { code });
}

/** 아무도 처리하지 않은 오류를 듣는다. main.tsx에서 한 번 부른다 */
export function watchErrors() {
  window.addEventListener("error", (e) => {
    // 확장 프로그램 같은 바깥 스크립트의 오류는 우리 오류가 아니다
    if (e.error && (!e.filename || e.filename.startsWith(window.location.origin))) logProgramError(e.error);
  });
  window.addEventListener("unhandledrejection", (e) => logProgramError(e.reason));
}
