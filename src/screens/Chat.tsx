import { ArrowUp, CircleDot, Ellipsis, MessageCircle, Mic, Pause, Rewind, Square, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatLine, Moment, Mood, PublicEnd, SessionView } from "../../shared/types";
import { api } from "../api";
import { MOOD } from "../mood";
import type { SafetyNotice } from "../../shared/safety";
import { SafetyPanel } from "./SafetyPanel";
import { afterListening, PHASE_TEXT, SILENCE_MS, type CallPhase } from "../call";
import { useSpeechInput } from "../speech";
import { Stage } from "../vn/Stage";
import { Dialogue } from "../vn/Dialogue";
import { ga } from "../../shared/josa";
import { setSoundPrefs, useSoundPrefs, useVoice } from "../sound";

const MAX_LEN = 500;

const PHASE_ICON = { speaking: Volume2, listening: Mic, thinking: MessageCircle, paused: Pause } as const;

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
  const [endText, setEndText] = useState(initial.endText);
  /** 물러선 뒤 "여기서 마칠까요?"를 묻는 중 */
  const [askClose, setAskClose] = useState(false);
  const [closing, setClosing] = useState(false);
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
  // ── 음성 통화: 사용자가 켰을 때만, 말을 멈추면 자동으로 보낸다 ──
  const [call, setCall] = useState(false);
  const callRef = useRef(false);
  const [phase, setPhase] = useState<CallPhase>("paused");
  /** 통화 중 상대 대사를 글자로도 볼지 */
  const [caption, setCaption] = useState(false);
  const heard = useRef("");
  const emptyCount = useRef(0);
  const silence = useRef<number | undefined>(undefined);
  const callStarted = useRef(false);

  // 처음 들어왔을 때(첫 대사, 되감기 직후) 마지막 상대 대사를 읽는다
  useEffect(() => {
    if (lastCounterpartIndex >= 0 && !callRef.current) void voice.play(lastCounterpartIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.play]);

  useEffect(() => {
    if (!vn || logOpen) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [history, sending, vn, logOpen]);

  useEffect(() => {
    if (!ended && !sending && !askClose && !callRef.current) inputRef.current?.focus();
  }, [ended, sending, askClose]);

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
  const speech = useSpeechInput(
    (spoken) => {
      const base = speechBase.current;
      const text = (base ? `${base} ${spoken}` : spoken).slice(0, MAX_LEN);
      setDraft(text);
      if (!callRef.current) return;
      heard.current = text;
      window.clearTimeout(silence.current);
      if (text) silence.current = window.setTimeout(submitHeard, SILENCE_MS);
    },
    (error) => {
      if (!callRef.current) return;
      const next = afterListening(heard.current, error, emptyCount.current);
      if (next === "send") submitHeard();
      else if (next === "relisten") {
        emptyCount.current += 1;
        listen();
      } else setPhase("paused");
    },
  );

  function listen() {
    window.clearTimeout(silence.current);
    speech.cancel();
    heard.current = "";
    speechBase.current = "";
    setDraft("");
    setPhase("listening");
    speech.start();
  }
  function submitHeard() {
    window.clearTimeout(silence.current);
    const text = heard.current.trim();
    if (!callRef.current || !text) return;
    heard.current = "";
    emptyCount.current = 0;
    speech.cancel();
    void send(text);
  }
  async function speakThenListen(index: number, last = false) {
    setPhase("speaking");
    const r = await voice.play(index);
    if (r === "stopped" || !callRef.current) return;
    // 소리를 못 냈으면 글자로 보여 주고 이어 간다
    if (r === "failed") setCaption(true);
    if (last) endCall();
    else listen();
  }
  function startCall() {
    voice.stop();
    speech.cancel();
    setSoundPrefs({ voice: true });
    callRef.current = true;
    callStarted.current = false;
    emptyCount.current = 0;
    setCaption(false);
    setLogOpen(false);
    setVn(true);
    setError(null);
    setDraft("");
    setCall(true);
    // 횟수만 센다. 실패해도 통화에는 영향이 없다
    api.callStarted(initial.sessionId).catch(() => {});
  }
  function endCall() {
    callRef.current = false;
    window.clearTimeout(silence.current);
    speech.cancel();
    voice.stop();
    setCall(false);
  }
  function callAction() {
    // 대화가 끝났으면 마지막 대사만 끊고 결과로 갈 수 있게 한다
    if (ended) return endCall();
    emptyCount.current = 0;
    if (phase === "listening") {
      if (heard.current.trim()) submitHeard();
    } else {
      voice.stop();
      listen();
    }
  }
  // 목소리 설정이 켜진 다음에 마지막 상대 대사부터 시작한다
  useEffect(() => {
    if (!call || !voiceOn || callStarted.current) return;
    callStarted.current = true;
    void speakThenListen(lastCounterpartIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, voiceOn]);
  // 화면을 떠나면 통화도 끝난다
  useEffect(
    () => () => {
      callRef.current = false;
      window.clearTimeout(silence.current);
    },
    [],
  );
  function toggleSpeech() {
    if (speech.listening) {
      speech.stop();
    } else {
      speechBase.current = draft.trim();
      speech.start();
    }
  }

  async function send(spoken?: string) {
    const text = (spoken ?? draft).trim();
    if (!text || sending || closing || ended || safety) return;
    if (speech.listening) speech.stop();
    voice.stop();
    if (callRef.current) setPhase("thinking");
    setSending(true);
    setError(null);
    setHistory((h) => [...h, { speaker: "user", text }]);
    setDraft("");
    try {
      const r = await api.turn(initial.sessionId, text, turn + 1);
      if (r.safety) {
        endCall();
        setSafety(r.safety);
        return;
      }
      const reply = r.reply ?? "";
      // 응답만 끊겼던 턴이면 서버에 실제로 전달된 말로 맞추고, 고쳐 쓴 말은 입력창에 돌려준다
      const said = r.replayOf ?? text;
      setHistory((h) => [...h.slice(0, -1), { speaker: "user", text: said }, { speaker: "counterpart", text: reply }]);
      if (said !== text) {
        if (!callRef.current && !r.ended) setDraft(text);
        setError("앞서 보낸 말이 이미 전달돼 있었어요. 그 대답부터 보여 드릴게요.");
      }
      // k턴의 대답은 대화 기록의 2k번째 (0번은 첫 대사)
      if (callRef.current) void speakThenListen(r.turn * 2, r.ended !== null);
      else void voice.play(r.turn * 2);
      setTurn(r.turn);
      setMaxTurns(r.maxTurns);
      setMood(r.mood);
      setEnded(r.ended);
      setEndText(r.endText);
      // 고쳐 쓴 말이 입력창에 남아 있으면 그 말부터 보내게 둔다
      setAskClose(r.askClose && said === text);
    } catch (e) {
      // 실패한 말은 되돌려서 다시 보낼 수 있게 한다
      setHistory((h) => h.slice(0, -1));
      setDraft(text);
      setError((e as Error).message);
      if (callRef.current) setPhase("paused");
    } finally {
      setSending(false);
    }
  }

  /** 사용자가 직접 대화를 끝내고 결과로 간다 */
  async function finish() {
    if (sending || closing) return;
    if (callRef.current) endCall();
    if (speech.listening) speech.stop();
    voice.stop();
    setClosing(true);
    setError(null);
    try {
      await api.end(initial.sessionId);
      onFinished();
    } catch (e) {
      setError((e as Error).message);
      setClosing(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  const PhaseIcon = PHASE_ICON[phase];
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
        {initial.voice && !call && (
          <button
            type="button"
            className={`icon-button plain sound-toggle${voiceOn ? " on" : ""}`}
            aria-pressed={voiceOn}
            aria-label={voiceOn ? "상대 목소리 끄기" : "상대 목소리 켜기"}
            title={voiceOn ? "상대 목소리 끄기" : "상대 목소리 켜기"}
            onClick={() => setSoundPrefs({ voice: !sound.voice })}
          >
            {voiceOn ? <Volume2 className="ico" aria-hidden="true" /> : <VolumeX className="ico" aria-hidden="true" />}
          </button>
        )}
        <span className="turn-chip" aria-label={`${turn}번째 턴, ${remaining}턴 남음`}>
          남은 {remaining}턴
        </span>
        <Menu
          items={[
            ...(initial.voice && speech.supported && !call && !ended && !safety && !sending
              ? [{ label: "음성 통화로 하기", run: startCall }]
              : []),
            ...(call ? [{ label: "통화 끝내고 글자로 하기", run: endCall }] : []),
            ...(!call && voiceOn && lastCounterpartIndex >= 0
              ? [{ label: "마지막 말 다시 듣기", run: () => void voice.play(lastCounterpartIndex) }]
              : []),
            ...(vn && !call
              ? [{ label: logOpen ? "대화 기록 닫기" : "대화 기록 보기", run: () => setLogOpen((o) => !o) }]
              : []),
            ...(call
              ? []
              : [
                  {
                    label: vn ? "채팅 화면으로 보기" : "장면 화면으로 보기",
                    run: () => {
                      setVn((v) => !v);
                      setLogOpen(false);
                    },
                  },
                ]),
            ...(turn > 0 && !ended && !safety && !sending && !closing
              ? [{ label: "대화 끝내고 속마음 보기", run: () => void finish() }]
              : []),
            { label: "그만하고 처음으로", run: onRestart },
          ]}
        />
      </div>

      {initial.rewoundFrom !== null && (
        <div className="rewind-banner" role="status">
          <p>
            <Rewind className="ico" aria-hidden="true" />{" "}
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
        <div className="chat-scene">
          <Stage
            category={scenario.category}
            profile={scenario.profile}
            expression={mood}
            talking={!sending && (voice.speaking || (!call && typing))}
          />
          {(!call || caption) && <Dialogue
            name={scenario.counterpartRole}
            line={lastCounterpart}
            myName="나"
            myLine={lastUser}
            thinking={sending}
            onTyping={setTyping}
          />}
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
      ) : call ? (
        <div className="composer call-panel">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {speech.error && phase === "paused" && (
            <p role="alert" className="error">
              {speech.error}
            </p>
          )}
          <p className="call-status" role="status">
            <PhaseIcon className="ico" aria-hidden="true" />{" "}
            {PHASE_TEXT[phase].status}
          </p>
          {phase === "listening" && <p className="call-heard">{draft || "말을 멈추면 자동으로 보내요."}</p>}
          <div className="call-actions">
            <button type="button" className="text-button" aria-pressed={caption} onClick={() => setCaption((c) => !c)}>
              {caption ? "글자 숨기기" : "글자 보기"}
            </button>
            {PHASE_TEXT[phase].action && (
              <button
                type="button"
                className="primary grow"
                disabled={phase === "listening" && !draft}
                onClick={callAction}
              >
                {PHASE_TEXT[phase].action}
              </button>
            )}
            <button type="button" className="secondary" onClick={endCall}>
              통화 끝
            </button>
          </div>
        </div>
      ) : ended ? (
        <div className="ended" role="status">
          <p>
            <span aria-hidden="true">{m.icon} </span>
            {endText}
          </p>
          <button type="button" className="primary wide" onClick={onFinished} autoFocus>
            결과와 숨은 조건 보기
          </button>
          <button type="button" className="text-button" onClick={onRestart}>
            처음으로
          </button>
        </div>
      ) : askClose ? (
        <div className="ended" role="group" aria-labelledby="ask-close">
          <p id="ask-close" role="status">
            여기서 마칠까요?
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="button" className="primary wide" disabled={closing} onClick={() => void finish()}>
            마치고 속마음 보기
          </button>
          <button type="button" className="secondary wide" disabled={closing} onClick={() => setAskClose(false)}>
            더 이야기하기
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
              <CircleDot className="ico" aria-hidden="true" />{" "}듣고 있어요. 다 말했으면 ⏹을 누르고, 내용을 확인한 뒤 보내 주세요.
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
                {speech.listening ? <Square className="ico" aria-hidden="true" /> : <Mic className="ico" aria-hidden="true" />}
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
              disabled={sending || closing}
              aria-describedby="utterance-help"
            />
            <button
              type="submit"
              className="send-button"
              disabled={sending || closing || !draft.trim()}
              aria-label={sending ? "기다리는 중" : "보내기"}
              title="보내기"
            >
              {sending ? <Ellipsis className="ico" aria-hidden="true" /> : <ArrowUp className="ico" aria-hidden="true" />}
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
          {turn > 0 && (
            <button type="button" className="text-button wide end-talk" disabled={sending || closing} onClick={() => void finish()}>
              대화 끝내고 속마음 보기
            </button>
          )}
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
        <Ellipsis className="ico" aria-hidden="true" />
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
