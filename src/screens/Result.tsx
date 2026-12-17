import { Portrait } from "../vn/Portrait";
import { useEffect, useRef, useState } from "react";
import type { AttemptSummary, FeedbackReport, Moment, SessionView } from "../../shared/types";
import { api } from "../api";
import { eul, eun } from "../../shared/josa";
import { markCleared } from "../progress";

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

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function RelationshipScale({ start, end }: { start: number; end: number }) {
  const cells = [-3, -2, -1, 0, 1, 2, 3];
  return (
    <div className="scale" aria-hidden="true">
      {cells.map((c) => (
        <span key={c} className={`cell${c === end ? " now" : ""}${c === start ? " start" : ""}`}>
          {c === end ? "●" : c === start ? "○" : ""}
        </span>
      ))}
    </div>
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
          <span aria-hidden="true">🏆 </span>마지막 단계까지 달성했어요
        </h3>
        <p>이 상황의 모든 도전 단계를 깼어요.</p>
      </section>
    );
  }
  return (
    <section className="card stage-card" aria-labelledby="stage-title">
      <h3 id="stage-title">
        <span aria-hidden="true">🔓 </span>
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
}: {
  session: SessionView;
  onRestart: () => void;
  /** 밀린 순간 직전으로 되감기 */
  onRetry: (moment: Moment) => Promise<void>;
  /** 같은 상황·성격으로 다음 도전 단계 시작 */
  onNextStage: (goalIndex: number) => Promise<void>;
}) {
  const [report, setReport] = useState<FeedbackReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [newlyOpened, setNewlyOpened] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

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
  // 단계를 달성했으면 브라우저 기록에 남긴다 (처음 달성이면 "열렸어요"로 알린다)
  useEffect(() => {
    if (report?.stage?.cleared) setNewlyOpened(markCleared(session.scenario.id, report.stage.stage));
  }, [report, session.scenario.id]);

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

      <div className="scores">
        <div className="score">
          <h3>결과</h3>
          <p className="big">{outcome.agreedLabel ?? "합의 없음"}</p>
          <p className={outcome.goalMet ? "ok" : "no"}>
            {outcome.goalMet ? "✔ 목표 달성" : "✗ 목표 미달"} <small>({outcome.goalLabel})</small>
          </p>
        </div>
        <div className="score">
          <h3>관계</h3>
          <p className="big">
            {signed(rel.start)} → {signed(rel.end)}
          </p>
          <RelationshipScale start={rel.start} end={rel.end} />
          <small>
            {rel.end > rel.start ? "더 가까워졌어요" : rel.end === rel.start ? "그대로예요" : "멀어졌어요"} · ○ 시작 ● 끝
          </small>
        </div>
      </div>

      {report.stage && <StageCard stage={report.stage} newlyOpened={newlyOpened} onNext={onNextStage} />}

      {report.attempts.length > 1 && <Compare attempts={report.attempts} />}

      <section className="card reveal" aria-labelledby="reveal-title">
        <h3 id="reveal-title">
          <span aria-hidden="true">🔓 </span>
          {cp}의 속마음
        </h3>
        <div className="inner-scene">
          <Portrait profile={session.scenario.profile} expression="inner" className="inner-portrait" />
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
            <span aria-hidden="true">🤖 </span>
            적어 주신 상황을 바탕으로 AI가 만든 가상의 조건과 속마음이에요. 실제 상대의 마음과는 다를 수 있어요.
          </p>
        )}
      </section>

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
                <span aria-hidden="true">⏪ </span>
                {retrying === m.turn ? "돌아가는 중…" : "여기서 다시 하기"}
              </button>
            </details>
          ))}
        </section>
      )}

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
