import { useEffect, useRef, useState } from "react";
import type { ChatLine, Moment, Mood, PublicEnd, SessionView } from "../../shared/types";
import { api } from "../api";
import { END_TEXT, MOOD } from "../mood";
import type { SafetyNotice } from "../../shared/safety";
import { SafetyPanel } from "./SafetyPanel";
import { useSpeechInput } from "../speech";
import { Stage } from "../vn/Stage";
import { Dialogue } from "../vn/Dialogue";

const MAX_LEN = 500;

export function Chat({
  initial,
  hint,
  onRestart,
  onFinished,
}: {
  initial: SessionView;
  /** 되감기로 들어왔을 때: 그 밀린 순간 */
  hint?: Moment;
  onRestart: () => void;
  onFinished: () => void;
}) {
  const [history, setHistory] = useState<ChatLine[]>(initial.history);
  const [turn, setTurn] = useState(initial.turn);
  const [maxTurns, setMaxTurns] = useState(initial.maxTurns);
  const [mood, setMood] = useState<Mood>(initial.mood);
  const [ended, setEnded] = useState<PublicEnd | null>(initial.ended);
  const [safety, setSafety] = useState<SafetyNotice | null>(initial.safety);
  const [draft, setDraft] = useState("");
  /** 장면(미연시) 화면인지, 예전 채팅 화면인지 */
  const [vn, setVn] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const { scenario, personality } = initial;
  const remaining = Math.max(0, maxTurns - turn);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [history, sending]);

  useEffect(() => {
    if (!ended && !sending) inputRef.current?.focus();
  }, [ended, sending]);

  // 음성 입력: 말한 내용은 입력칸에만 채운다 (자동 전송 없음). 말하기 시작할 때 이미 쓴 글 뒤에 붙인다.
  const speechBase = useRef("");
  const speech = useSpeechInput((spoken) => {
    const base = speechBase.current;
    setDraft((base ? `${base} ${spoken}` : spoken).slice(0, MAX_LEN));
  });
  function toggleSpeech() {
    if (speech.listening) {
      speech.stop();
    } else {
      speechBase.current = draft.trim();
      speech.start();
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending || ended || safety) return;
    if (speech.listening) speech.stop();
    setSending(true);
    setError(null);
    setHistory((h) => [...h, { speaker: "user", text }]);
    setDraft("");
    try {
      const r = await api.turn(initial.sessionId, text);
      if (r.safety) {
        setSafety(r.safety);
        return;
      }
      const reply = r.reply ?? "";
      setHistory((h) => [...h, { speaker: "counterpart", text: reply }]);
      setTurn(r.turn);
      setMaxTurns(r.maxTurns);
      setMood(r.mood);
      setEnded(r.ended);
    } catch (e) {
      // 실패한 말은 되돌려서 다시 보낼 수 있게 한다
      setHistory((h) => h.slice(0, -1));
      setDraft(text);
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  const m = MOOD[mood];
  const lastCounterpart = [...history].reverse().find((l) => l.speaker === "counterpart")?.text ?? "";
  const lastUser = [...history].reverse().find((l) => l.speaker === "user")?.text ?? null;
  const showLog = !vn || logOpen;

  return (
    <section className="chat" aria-label="대화">
      <div className="chat-status">
        <div>
          <strong>{scenario.title}</strong>
          <small>
            {scenario.counterpartRole} · {personality.label} · 목표: {initial.goalLabel}
          </small>
        </div>
        <div className="status-right">
          {!safety && <span className="mood" role="img" aria-label={`상대 표정: ${m.text}`} title={m.text}>
            <span aria-hidden="true" className="mood-icon">
              {m.icon}
            </span>
            <span className="mood-text" aria-hidden="true">
              {m.text}
            </span>
          </span>}
          <span className="turns" aria-label={`${turn}번째 턴, ${remaining}턴 남음`}>
            {turn}/{maxTurns}턴 · 남은 {remaining}턴
          </span>
        </div>
      </div>

      {initial.rewoundFrom !== null && (
        <div className="rewind-banner" role="status">
          <p>
            <span aria-hidden="true">⏪ </span>
            <strong>{initial.attempt}번째 시도</strong> · {initial.rewoundFrom}턴 직전으로 돌아왔어요. 이번엔 다르게 말해 보세요.
          </p>
          {hint && (
            <details>
              <summary>지난번에 밀린 말과 힌트 보기</summary>
              <p className="was">지난번: “{hint.quote}”</p>
              <ul>
                {hint.alternatives.map((a, i) => (
                  <li key={i}>“{a}”</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="view-tools">
        {vn && (
          <button
            type="button"
            className="secondary small"
            aria-expanded={logOpen}
            aria-controls="chat-log"
            onClick={() => setLogOpen((o) => !o)}
          >
            <span aria-hidden="true">📜 </span>
            {logOpen ? "대화 기록 닫기" : "대화 기록"}
          </button>
        )}
        <button
          type="button"
          className="secondary small"
          onClick={() => {
            setVn((v) => !v);
            setLogOpen(false);
          }}
        >
          {vn ? "채팅 화면으로 보기" : "장면 화면으로 보기"}
        </button>
      </div>

      {vn && (
        <>
          <Stage category={scenario.category} profile={scenario.profile} expression={mood} />
          <Dialogue
            name={scenario.counterpartRole}
            line={lastCounterpart}
            myName={`나(${scenario.userRole})`}
            myLine={lastUser}
            thinking={sending}
          />
        </>
      )}

      {showLog && (
        <ol
          id="chat-log"
          className={`messages${vn ? " backlog" : ""}`}
          aria-live={vn ? "off" : "polite"}
          aria-relevant="additions"
          aria-label="대화 기록"
        >
          {history.map((line, i) => (
            <li key={i} className={`msg ${line.speaker}`}>
              <span className="who">{line.speaker === "user" ? `나(${scenario.userRole})` : scenario.counterpartRole}</span>
              <p>{line.text}</p>
            </li>
          ))}
          {sending && !vn && (
            <li className="msg counterpart pending" aria-label={`${scenario.counterpartRole}가 대답을 생각하는 중`}>
              <span className="who">{scenario.counterpartRole}</span>
              <p aria-hidden="true">…</p>
            </li>
          )}
        </ol>
      )}
      <div ref={endRef} className="chat-end" />

      {safety ? (
        <SafetyPanel notice={safety} onRestart={onRestart} />
      ) : ended ? (
        <div className="ended" role="status">
          <p>
            <span aria-hidden="true">{m.icon} </span>
            {END_TEXT[ended]}
          </p>
          <div className="row">
            <button type="button" className="secondary" onClick={onRestart}>
              처음으로
            </button>
            <button type="button" className="primary" onClick={onFinished} autoFocus>
              결과와 숨은 조건 보기
            </button>
          </div>
        </div>
      ) : (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <label htmlFor="utterance" className="sr-only">
            {scenario.counterpartRole}에게 할 말
          </label>
          <textarea
            id="utterance"
            ref={inputRef}
            value={draft}
            maxLength={MAX_LEN}
            rows={2}
            placeholder={`${scenario.counterpartRole}에게 할 말을 입력하세요 (Enter 보내기, Shift+Enter 줄바꿈)`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={sending}
          />
          {speech.error && (
            <p role="alert" className="error">
              {speech.error}
            </p>
          )}
          {speech.listening && (
            <p className="listening" role="status">
              <span aria-hidden="true">🔴 </span>듣고 있어요. 다 말했으면 "말하기 끝"을 누르고, 내용을 확인한 뒤 보내 주세요.
            </p>
          )}
          <div className="row">
            <small aria-live="off">
              {draft.length}/{MAX_LEN}
            </small>
            <div className="actions">
              {speech.supported && (
                <button
                  type="button"
                  className={`secondary mic${speech.listening ? " on" : ""}`}
                  onClick={toggleSpeech}
                  disabled={sending}
                  aria-pressed={speech.listening}
                >
                  <span aria-hidden="true">{speech.listening ? "⏹ " : "🎤 "}</span>
                  {speech.listening ? "말하기 끝" : "말로 입력"}
                </button>
              )}
              <button type="submit" className="primary" disabled={sending || !draft.trim()}>
                {sending ? "기다리는 중…" : "보내기"}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
