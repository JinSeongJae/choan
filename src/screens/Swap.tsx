import { ArrowUp, Ellipsis } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FeedbackReport, SessionView, SwapReflection, SwapView } from "../../shared/types";
import { eul, ro } from "../../shared/josa";
import { api } from "../api";
import { SafetyPanel } from "./SafetyPanel";

/** 역할 바꾸기: 내가 상대 역을 맡고, AI가 내 역을 한다. 점수는 없다 */
export function Swap({
  session,
  report,
  onBack,
  onRestart,
}: {
  session: SessionView;
  report: FeedbackReport;
  onBack: () => void;
  onRestart: () => void;
}) {
  const { counterpartRole: myRole, userRole: aiRole } = session.scenario;
  const [view, setView] = useState<SwapView | null>(null);
  const [reflection, setReflection] = useState<SwapReflection | null>(null);
  const [draft, setDraft] = useState("");
  /** 보냈지만 아직 대답을 못 받은 말 */
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [view, pending, reflection]);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const start = () => run(async () => setView(await api.swapStart(session.sessionId)));
  const finish = () => run(async () => setReflection(await api.swapReflection(session.sessionId)));
  function send() {
    const text = draft.trim();
    if (!text) return;
    void run(async () => {
      setPending(text);
      setDraft("");
      try {
        setView(await api.swapTurn(session.sessionId, text, (view?.turn ?? 0) + 1));
      } catch (e) {
        setDraft(text);
        throw e;
      } finally {
        setPending(null);
      }
    });
  }

  const alert = error && (
    <p role="alert" className="error">
      {error}
    </p>
  );

  if (!view) {
    return (
      <section className="swap" aria-labelledby="swap-title">
        <h2 id="swap-title">이번엔 내가 {myRole}</h2>
        <p>
          AI가 {aiRole} 역을 맡아 말을 걸어요. {myRole} 자리에서 듣고, 솔직한 마음으로 대답해 보세요. 점수는 없어요. AI가 말하는
          숫자나 사례는 지어낸 예시예요.
        </p>
        <div className="card">
          <h3>{myRole}의 속사정</h3>
          <ul>
            {report.reveal.fears.map((f) => (
              <li key={f}>{f}</li>
            ))}
            <li>사실 {report.reveal.ceilingLabel}까지는 가능해요</li>
          </ul>
        </div>
        {alert}
        <div className="action-bar">
          <button type="button" className="text-button" onClick={onBack}>
            결과로
          </button>
          <button type="button" className="primary grow" disabled={busy} onClick={() => void start()}>
            {busy ? "준비 중…" : "시작하기"}
          </button>
        </div>
      </section>
    );
  }

  const talking = !view.safety && !view.ended && !reflection;
  return (
    <section className="swap" aria-label="역할 바꾸기 대화">
      <div className="chat-bar">
        <div className="who-block">
          <strong>나는 {myRole}</strong>
          <small>AI가 {aiRole} 역을 하고 있어요</small>
        </div>
        <span className="turn-chip">남은 {view.maxTurns - view.turn}턴</span>
      </div>
      <ol className="messages" aria-live="polite" aria-label="대화 기록">
        {view.history.map((l, i) => (
          <li key={i} className={`msg ${l.speaker}`}>
            <span className="who">{l.speaker === "user" ? `나 (${myRole})` : aiRole}</span>
            <p>{l.text}</p>
          </li>
        ))}
        {pending && (
          <>
            <li className="msg user">
              <span className="who">나 ({myRole})</span>
              <p>{pending}</p>
            </li>
            <li className="msg counterpart pending" aria-label="대답을 생각하는 중">
              <p aria-hidden="true">…</p>
            </li>
          </>
        )}
      </ol>
      {reflection && (
        <section className="card swap-reflection" aria-labelledby="reflect-title">
          <h3 id="reflect-title">{myRole} 자리에서 보니</h3>
          <p>{reflection.summary}</p>
          {reflection.moved.length > 0 && (
            <>
              <h4>마음을 움직인 말</h4>
              <ul>
                {reflection.moved.map((m) => (
                  <li key={m.quote}>
                    “{m.quote}”<small>{m.why}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h4>돌아가서 해 볼 것</h4>
          <p>{reflection.tryNext}</p>
        </section>
      )}
      <div ref={endRef} className="chat-end" />
      {view.safety ? (
        <SafetyPanel notice={view.safety} onRestart={onRestart} />
      ) : talking ? (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {alert}
          <div className="input-row">
            <label htmlFor="swap-text" className="sr-only">
              {eul(myRole)} 맡아 할 말
            </label>
            <textarea
              id="swap-text"
              rows={1}
              maxLength={500}
              value={draft}
              placeholder={`${ro(myRole)}서 할 말`}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button type="submit" className="send-button" aria-label="보내기" disabled={busy || !draft.trim()}>
              {busy ? <Ellipsis className="ico" aria-hidden="true" /> : <ArrowUp className="ico" aria-hidden="true" />}
            </button>
          </div>
          {view.turn > 0 && (
            <button type="button" className="text-button wide" disabled={busy} onClick={() => void finish()}>
              여기서 끝내고 돌아보기
            </button>
          )}
        </form>
      ) : (
        <div className="action-bar">
          {alert}
          {!reflection && (
            <button type="button" className="primary grow" disabled={busy} onClick={() => void finish()}>
              {busy ? "정리하는 중…" : "돌아보기"}
            </button>
          )}
          <button type="button" className={reflection ? "primary grow" : "text-button"} disabled={busy} onClick={onBack}>
            결과로 돌아가기
          </button>
        </div>
      )}
    </section>
  );
}
