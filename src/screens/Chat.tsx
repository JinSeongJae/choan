import { useEffect, useRef, useState } from "react";
import type { ChatLine, Moment, Mood, PublicEnd, SessionView } from "../../shared/types";
import { api } from "../api";
import { END_TEXT, MOOD } from "../mood";
import type { SafetyNotice } from "../../shared/safety";
import { SafetyPanel } from "./SafetyPanel";
import { useSpeechInput } from "../speech";
import { Stage } from "../vn/Stage";
import { Dialogue } from "../vn/Dialogue";
import { ga } from "../../shared/josa";
import { setSoundPrefs, useSoundPrefs, useVoice } from "../sound";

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
  /** 장면 화면인지, 채팅 화면인지 */
  const [vn, setVn] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const { scenario, personality } = initial;
  const remaining = Math.max(0, maxTurns - turn);

  // 상대 목소리: 서버에 음성 키가 있고 사용자가 켜 두었을 때만
  const sound = useSoundPrefs();
  const voiceOn = initial.voice && sound.voice;
  const voice = useVoice(initial.sessionId, voiceOn);
  /** 대사가 한 자씩 나오는 중 (목소리를 꺼도 그동안은 입이 움직인다) */
  const [typing, setTyping] = useState(false);
  const lastCounterpartIndex = history.map((l) => l.speaker).lastIndexOf("counterpart");
  // 처음 들어왔을 때(첫 대사, 되감기 직후) 마지막 상대 대사를 읽는다
  useEffect(() => {
    if (lastCounterpartIndex >= 0) void voice.play(lastCounterpartIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.play]);

  useEffect(() => {
    if (!vn || logOpen) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [history, sending, vn, logOpen]);

  useEffect(() => {
    if (!ended && !sending) inputRef.current?.focus();
  }, [ended, sending]);

  // 입력칸 높이를 글 길이에 맞춘다 (최대 4줄)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    // 테두리(위아래 2px씩)까지 더해야 스크롤바가 생기지 않는다
    const h = el.scrollHeight + 4;
    el.style.height = `${Math.min(h, 120)}px`;
    el.style.overflowY = h > 120 ? "auto" : "hidden";
  }, [draft]);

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
    voice.stop();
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
      // k턴의 대답은 대화 기록의 2k번째 (0번은 첫 대사)
      void voice.play(r.turn * 2);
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
      <div className="chat-bar">
        <div className="who-block">
          <strong>{scenario.counterpartRole}</strong>
          <small>
            {personality.label} · 목표 {initial.stage !== null && `${initial.stage}단계 · `}{initial.goalLabel}
          </small>
        </div>
        {!safety && (
          <span className="mood-chip" role="img" aria-label={`상대 표정: ${m.text}`} title={m.text}>
            <span aria-hidden="true">{m.icon}</span>
            <span className="mood-text" aria-hidden="true">
              {m.text}
            </span>
          </span>
        )}
        {initial.voice && (
          <button
            type="button"
            className={`icon-button plain sound-toggle${voiceOn ? " on" : ""}`}
            aria-pressed={voiceOn}
            aria-label={voiceOn ? "상대 목소리 끄기" : "상대 목소리 켜기"}
            title={voiceOn ? "상대 목소리 끄기" : "상대 목소리 켜기"}
            onClick={() => setSoundPrefs({ voice: !sound.voice })}
          >
            <span aria-hidden="true">{voiceOn ? "🔊" : "🔇"}</span>
          </button>
        )}
        <span className="turn-chip" aria-label={`${turn}번째 턴, ${remaining}턴 남음`}>
          남은 {remaining}턴
        </span>
        <Menu
          items={[
            ...(voiceOn && lastCounterpartIndex >= 0
              ? [{ label: "마지막 말 다시 듣기", run: () => void voice.play(lastCounterpartIndex) }]
              : []),
            ...(vn
              ? [{ label: logOpen ? "대화 기록 닫기" : "대화 기록 보기", run: () => setLogOpen((o) => !o) }]
              : []),
            {
              label: vn ? "채팅 화면으로 보기" : "장면 화면으로 보기",
              run: () => {
                setVn((v) => !v);
                setLogOpen(false);
              },
            },
            { label: "그만하고 처음으로", run: onRestart },
          ]}
        />
      </div>

      {initial.rewoundFrom !== null && (
        <div className="rewind-banner" role="status">
          <p>
            <span aria-hidden="true">⏪ </span>
            <strong>{initial.attempt}번째 시도</strong> · {initial.rewoundFrom}턴 직전으로 돌아왔어요. 이번엔 다르게 말해 보세요.
          </p>
          {hint && (
            <details>
              <summary>지난번에 밀린 말과 힌트</summary>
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

      {vn && (
        <div className="scene">
          <Stage
            category={scenario.category}
            profile={scenario.profile}
            expression={mood}
            talking={!sending && (voice.speaking || typing)}
          />
          <Dialogue
            name={scenario.counterpartRole}
            line={lastCounterpart}
            myName="나"
            myLine={lastUser}
            thinking={sending}
            onTyping={setTyping}
          />
        </div>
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
              <span className="who">{line.speaker === "user" ? "나" : scenario.counterpartRole}</span>
              <p>{line.text}</p>
            </li>
          ))}
          {sending && !vn && (
            <li className="msg counterpart pending" aria-label={`${ga(scenario.counterpartRole)} 대답을 생각하는 중`}>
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
          <button type="button" className="primary wide" onClick={onFinished} autoFocus>
            결과와 숨은 조건 보기
          </button>
          <button type="button" className="text-button" onClick={onRestart}>
            처음으로
          </button>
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
          {speech.error && (
            <p role="alert" className="error">
              {speech.error}
            </p>
          )}
          {speech.listening && (
            <p className="listening" role="status">
              <span aria-hidden="true">🔴 </span>듣고 있어요. 다 말했으면 ⏹을 누르고, 내용을 확인한 뒤 보내 주세요.
            </p>
          )}
          <div className="input-row">
            {speech.supported && (
              <button
                type="button"
                className={`icon-button${speech.listening ? " on" : ""}`}
                onClick={toggleSpeech}
                disabled={sending}
                aria-pressed={speech.listening}
                aria-label={speech.listening ? "말하기 끝" : "말로 입력"}
                title={speech.listening ? "말하기 끝" : "말로 입력"}
              >
                <span aria-hidden="true">{speech.listening ? "⏹" : "🎤"}</span>
              </button>
            )}
            <label htmlFor="utterance" className="sr-only">
              {scenario.counterpartRole}에게 할 말
            </label>
            <textarea
              id="utterance"
              ref={inputRef}
              value={draft}
              maxLength={MAX_LEN}
              rows={1}
              placeholder={`${scenario.counterpartRole}에게 할 말`}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              disabled={sending}
              aria-describedby="utterance-help"
            />
            <button
              type="submit"
              className="send-button"
              disabled={sending || !draft.trim()}
              aria-label={sending ? "기다리는 중" : "보내기"}
              title="보내기"
            >
              <span aria-hidden="true">{sending ? "…" : "↑"}</span>
            </button>
          </div>
          <p id="utterance-help" className="input-help">
            Enter 보내기 · Shift+Enter 줄바꿈
            {draft.length > MAX_LEN - 100 && (
              <span>
                {" "}
                · {draft.length}/{MAX_LEN}
              </span>
            )}
          </p>
        </form>
      )}
    </section>
  );
}

/** 오른쪽 위 ⋯ 메뉴. Esc나 바깥을 누르면 닫힌다 */
function Menu({ items }: { items: { label: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    box.current?.querySelector<HTMLButtonElement>(".menu-list button")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={box}>
      <button
        ref={button}
        type="button"
        className="icon-button plain"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="메뉴"
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <ul className="menu-list">
          {items.map((it) => (
            <li key={it.label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  it.run();
                }}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
