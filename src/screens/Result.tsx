import { BookOpen, Bot, LockOpen, RefreshCw, Rewind, Trophy } from "lucide-react";
import { Counterpart } from "../vn/Counterpart";
import { useEffect, useRef, useState } from "react";
import type { AttemptSummary, FeedbackReport, Moment, Scorecard, SessionView } from "../../shared/types";
import { api } from "../api";
import { eul, eun, ro } from "../../shared/josa";
import { markCleared } from "../progress";
import { saveReport } from "../collection";
import { saveNote } from "../habits";
import { localSaveFailed } from "../storage";
import type { CardChange } from "../../shared/collection";
import { playEffect, playSting, stingFor } from "../music";
import { saveToAccount, useAccount } from "../account";
import { recordScore, type ScoreRecord } from "../scores";

const TONE_ICON: Record<FeedbackReport["headlineTone"], string> = {
  win_keep: "🌟",
  win_lose: "⚖️",
  lose_keep: "🤝",
  lose_lose: "🌧️",
  partial: "👍",
  better: "📈",
  worse: "🔁",
  same: "🔁",
};

/** 이미 기록한 시도. 역할 바꾸기를 하고 돌아와도 다시 기록하지 않게 화면 밖에 둔다 */
const recorded = new Set<string>();
/** 시도마다, 이번 점수를 남기기 전의 기록 (돌아와도 같은 비교를 보여 주려고) */
const prevScores = new Map<string, ScoreRecord | null>();

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

const MARK_ICON = { moved: "▲", warmed: "♥", flat: "·", pushed: "▼" } as const;

/** 채점표: 총점, 항목별 점수, 턴마다 무슨 일이 있었는지, 지난번과 비교 */
function ScoreCard({ score, prev, attempts }: { score: Scorecard; prev: ScoreRecord | null; attempts: AttemptSummary[] }) {
  // 비교 대상: 이번 대화에서 되감기 전 시도가 있으면 그것, 없으면 지난번 기록
  const before = attempts.length > 1 ? attempts.at(-2)!.score : (prev?.last ?? null);
  const beforeLabel = attempts.length > 1 ? "지난 시도" : "지난번";
  const delta = before === null ? null : score.total - before;
  const best = Math.max(score.total, prev?.best ?? 0);
  return (
    <section className="card scorecard" aria-labelledby="scorecard-title">
      <div className="score-total">
        <h3 id="scorecard-title">채점표</h3>
        <p className="total">
          <strong>{score.total}</strong>
          <span>/100</span>
        </p>
        {delta !== null && (
          <p className={`score-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`}>
            {beforeLabel} {before}점 → {delta > 0 ? `+${delta}` : delta === 0 ? "그대로" : delta}
          </p>
        )}
        {delta === null && <p className="score-delta">첫 기록이에요</p>}
        {prev && best > score.total && <p className="score-best">최고 {best}점</p>}
      </div>
      <ul className="score-items">
        {score.items.map((i) => (
          <li key={i.key}>
            <div className="score-row">
              <span>{i.label}</span>
              <span className="pts">
                {i.points}
                <small>/{i.max}</small>
              </span>
            </div>
            <div className="bar" aria-hidden="true">
              <span style={{ width: `${(100 * i.points) / i.max}%` }} />
            </div>
            <small>{i.detail}</small>
            {i.reasons.length > 0 && (
              <ul className="score-reasons" aria-label={`${i.label} 점수의 까닭`}>
                {i.reasons.map((r, k) => (
                  <li key={k}>
                    <q>{r.quote}</q>
                    <span>
                      {r.turn}턴 · {r.text}
                      {r.points !== null && r.points !== 0 && <b> {r.points > 0 ? `+${r.points}` : r.points}점</b>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {score.penalties.map((p) => (
          <li key={p.label} className="penalty">
            <div className="score-row">
              <span>{p.label} 감점</span>
              <span className="pts">{p.points}</span>
            </div>
            <small>{p.detail}</small>
          </li>
        ))}
      </ul>
      {score.turns.length > 0 && (
        <>
          <h4>턴마다</h4>
          <ol className="turn-marks">
            {score.turns.map((t) => (
              <li key={t.turn} className={t.mark} title={t.label}>
                <span className="t-icon" aria-hidden="true">
                  {MARK_ICON[t.mark]}
                </span>
                <span className="t-no">{t.turn}</span>
                <span className="sr-only">
                  {t.turn}턴: {t.label}
                </span>
              </li>
            ))}
          </ol>
          <p className="turn-legend" aria-hidden="true">
            ▲ 상대가 움직임 · ♥ 마음이 풀림 · · 변화 없음 · ▼ 밀림
          </p>
        </>
      )}
    </section>
  );
}

function Compare({ attempts }: { attempts: AttemptSummary[] }) {
  const first = attempts[0]!;
  const last = attempts.at(-1)!;
  const relDelta = last.relationship - first.relationship;
  return (
    <section className="card compare" aria-labelledby="compare-title">
      <h3 id="compare-title">시도 비교</h3>
      <ol>
        {attempts.map((a, i) => (
          <li key={a.attempt} className={i === attempts.length - 1 ? "current" : ""}>
            <small>
              {a.attempt}차{a.fromTurn !== null ? ` (${a.fromTurn}턴부터)` : ""}
              {i === attempts.length - 1 ? " · 이번" : ""}
            </small>
            <strong>
              {a.outcomeLabel} · 관계 {signed(a.relationship)}
            </strong>
            <small>{a.goalMet ? "✔ 목표 달성" : "✗ 목표 미달"}</small>
          </li>
        ))}
      </ol>
      <p className="delta">
        처음과 비교하면 결과 {first.outcomeLabel} → {last.outcomeLabel}, 관계{" "}
        {relDelta === 0 ? "그대로" : `${signed(relDelta)} ${relDelta > 0 ? "좋아졌어요" : "나빠졌어요"}`}
      </p>
    </section>
  );
}

function CardNote({ change, onOpen }: { change: CardChange; onOpen: () => void }) {
  const added = change.newFears + change.newConditions;
  const text = change.isNew
    ? "속마음 도감에 새 카드가 열렸어요"
    : added > 0
      ? `도감 카드에 새로 알게 된 내용 ${added}개가 더해졌어요`
      : null;
  if (!text) return null;
  return (
    <p className="collection-note">
      <BookOpen className="ico" aria-hidden="true" />{" "}
      {text}
      <button type="button" onClick={onOpen}>
        도감 보기
      </button>
    </p>
  );
}

function StageCard({
  stage,
  newlyOpened,
  onNext,
}: {
  stage: NonNullable<FeedbackReport["stage"]>;
  newlyOpened: boolean;
  onNext: (goalIndex: number) => Promise<void>;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!stage.cleared) return null;
  const next = stage.next;

  async function go() {
    if (!next) return;
    setStarting(true);
    setError(null);
    try {
      await onNext(next.index);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  if (!next) {
    return (
      <section className="card stage-card" aria-labelledby="stage-title">
        <h3 id="stage-title">
          <Trophy className="ico" aria-hidden="true" />{" "}마지막 단계까지 달성했어요
        </h3>
        <p>이 상황의 모든 도전 단계를 깼어요.</p>
      </section>
    );
  }
  return (
    <section className="card stage-card" aria-labelledby="stage-title">
      <h3 id="stage-title">
        <LockOpen className="ico" aria-hidden="true" />{" "}
        {newlyOpened ? `${next.stage}단계 도전이 열렸어요` : `${next.stage}단계에 도전해 보세요`}
      </h3>
      <p>
        {next.label} · 상대가 더 까다로워지고, 새로운 속사정이 생겨요.
      </p>
      <button type="button" className="primary" onClick={() => void go()} disabled={starting}>
        {starting ? "준비 중…" : "다음 단계 도전"}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}

export function Result({
  session,
  onRestart,
  onRetry,
  onNextStage,
  onOpenCollection,
  onSwap,
}: {
  session: SessionView;
  onRestart: () => void;
  /** 밀린 순간 직전으로 되감기 */
  onRetry: (moment: Moment) => Promise<void>;
  /** 같은 상황·성격으로 다음 도전 단계 시작 */
  onNextStage: (goalIndex: number) => Promise<void>;
  onOpenCollection: () => void;
  onSwap: (report: FeedbackReport) => void;
}) {
  const account = useAccount();
  const [report, setReport] = useState<FeedbackReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [newlyOpened, setNewlyOpened] = useState(false);
  const attemptKey = `${session.sessionId}-${session.attempt}`;
  const [prevScore, setPrevScore] = useState<ScoreRecord | null>(() => prevScores.get(attemptKey) ?? null);
  const [cardChange, setCardChange] = useState<CardChange | null>(null);
  /** 이번 결과로 새로 열린 기본 상황 이름 */
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sfxTimers = useRef<number[]>([]);

  async function retry(m: Moment) {
    setRetrying(m.turn);
    setRetryError(null);
    try {
      await onRetry(m);
    } catch (e) {
      setRetryError((e as Error).message);
      setRetrying(null);
    }
  }

  function load() {
    setError(null);
    api
      .feedback(session.sessionId)
      .then(setReport)
      .catch((e: Error) => setError(e.message));
  }
  useEffect(load, [session.sessionId]);
  useEffect(() => {
    if (report) headingRef.current?.focus();
  }, [report]);
  // 결과를 브라우저 기록에 남긴다: 단계 달성(처음이면 "열렸어요"), 공개된 속마음은 도감에.
  // 시도마다 한 번만 한다. 결과를 두 번 받으면(개발 모드 등) 두 번째 기록이 "이미 열림"으로 덮어쓰기 때문.
  useEffect(() => {
    const key = `${session.sessionId}-${session.attempt}`;
    if (!report || recorded.has(key)) return;
    recorded.add(key);
    const prev = recordScore(session.scenario.id, session.goalIndex, report.score.total);
    prevScores.set(key, prev);
    setPrevScore(prev);
    saveNote(session, report);
    const opened = report.stage?.cleared ? markCleared(session.scenario.id, report.stage.stage) : false;
    setNewlyOpened(opened);
    // 직접 만든 상황은 도감에 담지 않는다
    const change = session.scenario.custom ? null : saveReport(session.scenario.id, session.personality.id, report);
    setCardChange(change);
    // 로그인해 있으면 계정에도 저장한다
    if (opened || change) saveToAccount();
    // 결과 알림음 → (새로 열렸으면) 해금 효과음 → (새 카드면) 도감 효과음
    playSting(stingFor(report.headlineTone));
    // (효과가 다시 실행돼도 위에서 걸러지므로 예약은 화면을 떠날 때만 지운다)
    if (opened) sfxTimers.current.push(window.setTimeout(() => playEffect("unlock"), 1300));
    if (change?.isNew) sfxTimers.current.push(window.setTimeout(() => playEffect("card"), opened ? 2400 : 1300));
  }, [report, session]);
  useEffect(() => {
    const timers = sfxTimers.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  if (!report) {
    return error ? (
      <div className="result">
        <p role="alert" className="error">
          {error}
        </p>
        <button type="button" className="primary wide" onClick={load}>
          다시 시도
        </button>
      </div>
    ) : (
      <p aria-busy="true" className="loading">
        상대의 속마음을 정리하는 중…
      </p>
    );
  }

  const { outcome, relationship: rel, reveal } = report;
  const cp = session.scenario.counterpartRole;
  const metCount = reveal.triggers.filter((t) => t.met).length;

  return (
    <section className="result" aria-labelledby="result-title">
      <header className="result-hero">
        <span className="hero-icon" aria-hidden="true">
          {TONE_ICON[report.headlineTone]}
        </span>
        <h2 id="result-title" ref={headingRef} tabIndex={-1}>
          {report.headline}
        </h2>
        {report.headline !== report.quadrantText && report.headlineTone !== "partial" && (
          <p className="subhead">{report.quadrantText}</p>
        )}
      </header>

      {localSaveFailed() && (
        <div role="alert" className="card save-failed">
          <p>
            <b>이 브라우저에 기록을 남기지 못했어요.</b> 이번 점수와 새로 열린 단계, 카드가 사라질 수 있어요. 시크릿 모드인지, 저장 공간이 막혀 있는지 확인해 주세요.
          </p>
        </div>
      )}

      {account.saveError && (
        <div role="alert" className="card save-failed">
          <p>
            <b>기록을 계정에 저장하지 못했어요.</b> {account.saveError}
          </p>
          <button type="button" className="secondary" onClick={saveToAccount} disabled={account.busy}>
            {account.busy ? "저장하는 중…" : "다시 저장"}
          </button>
        </div>
      )}

      <ScoreCard score={report.score} prev={prevScore} attempts={report.attempts} />

      {report.stage && <StageCard stage={report.stage} newlyOpened={newlyOpened} onNext={onNextStage} />}


      {report.attempts.length > 1 && <Compare attempts={report.attempts} />}

      <section className="card reveal" aria-labelledby="reveal-title">
        <h3 id="reveal-title">
          <LockOpen className="ico" aria-hidden="true" />{" "}
          {cp}의 속마음
        </h3>
        <div className="inner-scene">
          <Counterpart profile={session.scenario.profile} expression="inner" still className="inner-portrait" />
          <ul className="thoughts">
            {reveal.fears.map((f, i) => (
              <li key={i} style={{ animationDelay: `${i * 0.4}s` }}>
                {f}
              </li>
            ))}
          </ul>
        </div>
        <p className="ceiling">
          {eun(cp)} 사실 <strong>{reveal.ceilingLabel}</strong>까지 가능했어요.
        </p>
        {session.scenario.custom && (
          <p className="fine">
            <Bot className="ico" aria-hidden="true" />{" "}
            적어 주신 상황을 바탕으로 AI가 만든 가상의 조건과 속마음이에요. 실제 상대의 마음과는 다를 수 있어요.
          </p>
        )}
      </section>

      {cardChange && <CardNote change={cardChange} onOpen={onOpenCollection} />}

      <p className="summary">{report.summary}</p>

      <details className="fold">
        <summary>
          {eul(cp)} 움직일 수 있던 방법 <span className="count">{metCount}/{reveal.triggers.length} 했어요</span>
        </summary>
        <ul className="triggers">
          {reveal.triggers.map((t, i) => (
            <li key={i} className={t.met ? "met" : "unmet"}>
              <span className="mark">{t.met ? "✔ 했어요" : "✗ 못 했어요"}</span>
              <span>{t.description}</span>
            </li>
          ))}
        </ul>
      </details>

      {report.moments.length > 0 && (
        <section aria-labelledby="moments-title" className="moments-section">
          <h3 id="moments-title">밀린 순간 {report.moments.length}개</h3>
          {report.moments.map((m, idx) => (
            <details key={m.turn} className="fold moment" open={idx === 0}>
              <summary>
                <span className="badge">{m.turn}턴</span> {m.kindLabel}
              </summary>
              <blockquote>“{m.quote}”</blockquote>
              <p>{m.why}</p>
              <p className="inner">
                <span className="label">그때 {cp}의 속마음</span>
                {m.innerFeeling}
              </p>
              <div className="alts">
                <span className="label">이렇게 말해 볼 수 있었어요</span>
                <ul>
                  {m.alternatives.map((a, i) => (
                    <li key={i}>“{a}”</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                className="secondary wide"
                onClick={() => void retry(m)}
                disabled={retrying !== null}
                aria-label={`${m.turn}턴 직전으로 돌아가 여기서 다시 하기`}
              >
                <Rewind className="ico" aria-hidden="true" />{" "}
                {retrying === m.turn ? "돌아가는 중…" : "여기서 다시 하기"}
              </button>
            </details>
          ))}
        </section>
      )}

      <section className="card" aria-labelledby="swap-card-title">
        <h3 id="swap-card-title">
          <RefreshCw className="ico" aria-hidden="true" />{" "}역할 바꿔 보기
        </h3>
        <p>이번엔 내가 {cp} 자리에서, 내 말을 들어 보세요.</p>
        <button type="button" className="secondary wide" onClick={() => onSwap(report)}>
          {ro(cp)} 대화해 보기
        </button>
      </section>

      {retryError && (
        <p role="alert" className="error">
          {retryError}
        </p>
      )}

      {report.coachFallback && <p className="fine">일부 조언은 기본 문구로 보여 드리고 있어요.</p>}

      <div className="action-bar">
        <button type="button" className="primary grow" onClick={onRestart}>
          새로 연습하기
        </button>
      </div>
    </section>
  );
}
