import { useEffect, useState } from "react";
import type { LogEvent, LogLevel, LogPage, ServiceLogList } from "../../shared/serviceLog";
import { idToken } from "../account";
import { api } from "../api";

const EVENT: Record<LogEvent, string> = {
  page_view: "화면 열기",
  practice_started: "대화 시작",
  turn_completed: "대화 한 턴",
  practice_ended: "대화 끝내기",
  result_viewed: "결과 보기",
  rewind_used: "되감기",
  call_started: "음성 통화",
  custom_scenario_requested: "내 상황 만들기",
  swap_started: "역할 바꾸기 시작",
  swap_turn_completed: "역할 바꾸기 한 턴",
  swap_finished: "역할 바꾸기 마침",
  record_saved: "기록 저장",
  record_save_failed: "기록 저장 실패",
  account_saved: "계정에 저장",
  account_save_failed: "계정 저장 실패",
  api_error: "요청 실패",
  program_error: "프로그램 오류",
};
const PAGE: Record<LogPage, string> = {
  intro: "첫 화면",
  setup: "설정",
  chat: "대화",
  result: "결과",
  swap: "역할 바꾸기",
  collection: "도감",
  account: "내 계정",
  admin: "관리자",
};
const LEVEL: Partial<Record<LogLevel, string>> = { error: "오류", warn: "주의" };
const took = (ms: number) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}초`);

/** 이용 로그: 어떤 기능이 쓰이고 어디서 오류가 나는지. 누구인지는 담겨 있지 않다 */
export function AdminServiceLogs() {
  const [data, setData] = useState<ServiceLogList | null>(null);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let on = true;
    setData(null);
    setError(null);
    idToken()
      .then((t) => api.admin.serviceLogs(t, errorsOnly))
      .then((d) => on && setData(d))
      .catch((e: Error) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, [errorsOnly, tick]);

  if (data && !data.enabled)
    return (
      <div className="card">
        <h3>로그 수집이 꺼져 있어요</h3>
        <p>켜면 화면 이동, 기능 사용, 오류가 여기에 나와요. 방법은 docs/logging.md에 있어요.</p>
      </div>
    );
  return (
    <>
      <p className="muted">누가 했는지와 대화 내용은 남기지 않아요. 최근 100개만 보여 주고, 30일 뒤 지워요.</p>
      <div className="tabs" role="group" aria-label="로그 종류">
        <button type="button" aria-pressed={!errorsOnly} onClick={() => setErrorsOnly(false)}>
          전체
        </button>
        <button type="button" aria-pressed={errorsOnly} onClick={() => setErrorsOnly(true)}>
          오류·주의만
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <p aria-busy="true">이용 로그를 불러오는 중…</p>}
      {data?.logs.length === 0 && <p>{errorsOnly ? "오류가 없어요." : "아직 로그가 없어요."}</p>}
      <ul className="admin-list">
        {data?.logs.map((l, i) => (
          <li key={`${l.at}-${i}`} className="card">
            <span className="option-text">
              <strong className={l.level === "error" ? "error" : undefined}>
                {LEVEL[l.level] ? `${LEVEL[l.level]} · ` : ""}
                {EVENT[l.event] ?? l.event}
              </strong>
              <small>
                {new Date(l.at).toLocaleString("ko-KR")} · {PAGE[l.page] ?? l.page}
                {l.durationMs !== null && ` · ${took(l.durationMs)}`}
                {l.code && ` · ${l.code}`}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {(data || error) && (
        <button type="button" className="secondary wide" onClick={() => setTick((t) => t + 1)}>
          새로 고침
        </button>
      )}
    </>
  );
}
