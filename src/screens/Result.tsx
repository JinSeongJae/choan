import { Portrait } from "../vn/Portrait";
import { useEffect, useRef, useState } from "react";
import type {
  AttemptSummary,
  FeedbackReport,
  Moment,
  Quadrant,
  SessionView,
} from "../../shared/types";
import { api } from "../api";
import { eul, eun } from "../../shared/josa";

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
        <span
          key={c}
          className={`cell${c === end ? " now" : ""}${c === start ? " start" : ""}`}
        >
          {c === end ? "●" : c === start ? "○" : ""}
        </span>
      ))}
    </div>
  );
}

const attemptText = (a: AttemptSummary) => `${a.outcomeLabel} · 관계 ${signed(a.relationship)}`;

function Compare({ attempts }: { attempts: AttemptSummary[] }) {
  const first = attempts[0]!;
  const last = attempts.at(-1)!;
  const relDelta = last.relationship - first.relationship;
  return (
    <section className="compare" aria-labelledby="compare-title">
      <h3 id="compare-title">시도 비교</h3>
      <ol>
        {attempts.map((a, i) => (
          <li key={a.attempt}>
            {i > 0 && (
              <span className="arrow" aria-hidden="true">
                →
              </span>
            )}
            <span className={`attempt${i === attempts.length - 1 ? " current" : ""}`}>
              <small>
                {a.attempt}차{a.fromTurn !== null ? ` (${a.fromTurn}턴부터)` : ""}
                {i === attempts.length - 1 ? " · 이번" : ""}
              </small>
              <span className="value">{attemptText(a)}</span>
              <small>{a.goalMet ? "✔ 목표 달성" : "✗ 목표 미달"}</small>
            </span>
          </li>
        ))}
      </ol>
      <p className="delta">
        처음과 비교하면: 결과 {first.outcomeLabel} → {last.outcomeLabel}, 관계{" "}
        {relDelta === 0 ? "그대로" : `${signed(relDelta)} ${relDelta > 0 ? "좋아졌어요" : "나빠졌어요"}`}
      </p>
    </section>
  );
}

export function Result({
  session,
  onRestart,
  onRetry,
}: {
  session: SessionView;
  onRestart: () => void;
  /** 밀린 순간 직전으로 되감기 */
  onRetry: (moment: Moment) => Promise<void>;
}) {
  const [report, setReport] = useState<FeedbackReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);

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
  const headingRef = useRef<HTMLHeadingElement>(null);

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

  if (!report) {
    return error ? (
      <div>
        <p role="alert" className="error">
          {error}
        </p>
        <button type="button" className="primary" onClick={load}>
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

  return (
    <section className="result" aria-labelledby="result-title">
      <h2 id="result-title" ref={headingRef} tabIndex={-1} className="quadrant">
        <span aria-hidden="true">{TONE_ICON[report.headlineTone]} </span>
        {report.headline}
      </h2>
      {report.headline !== report.quadrantText && report.headlineTone !== "partial" && (
        <p className="subhead">{report.quadrantText}</p>
      )}

      {report.attempts.length > 1 && <Compare attempts={report.attempts} />}

      <div className="axes">
        <div className="axis">
          <h3>결과</h3>
          <p className="big">{outcome.agreedLabel ?? "합의 없음"}</p>
          <p>
            목표 {outcome.goalLabel}:{" "}
            <strong>{outcome.goalMet ? "✔ 달성" : "✗ 미달"}</strong>
          </p>
          <small>{outcome.endText}</small>
        </div>
        <div className="axis">
          <h3>관계</h3>
          <p className="big">
            {signed(rel.start)} → {signed(rel.end)}
          </p>
          <RelationshipScale start={rel.start} end={rel.end} />
          <small>
            {rel.end > rel.start ? "더 가까워졌어요" : rel.end === rel.start ? "그대로예요" : "멀어졌어요"} (−3 ~ +3, ○ 시작 ● 끝)
          </small>
        </div>
      </div>

      <section className="reveal" aria-labelledby="reveal-title">
        <h3 id="reveal-title">숨은 조건 공개</h3>
        {session.scenario.custom && (
          <p className="setup-help">
            <span aria-hidden="true">🤖 </span>
            적어 주신 상황을 바탕으로 AI가 만든 가상의 조건과 속마음이에요. 실제 상대의 마음과는 다를 수 있어요.
          </p>
        )}
        <p className="ceiling">
          {eun(cp)} 사실 <strong>{reveal.ceilingLabel}</strong>까지 가능했어요.
        </p>
        <h4>{eul(cp)} 움직일 수 있던 방법</h4>
        <ul className="triggers">
          {reveal.triggers.map((t, i) => (
            <li key={i} className={t.met ? "met" : "unmet"}>
              <span className="mark">{t.met ? "✔ 했어요" : "✗ 못 했어요"}</span>
              <span>{t.description}</span>
            </li>
          ))}
        </ul>
        <h4>{cp}의 속마음</h4>
        <div className="inner-scene">
          <Portrait profile={session.scenario.profile} expression="inner" className="inner-portrait" />
          <ul className="fears thoughts">
            {reveal.fears.map((f, i) => (
              <li key={i} style={{ animationDelay: `${i * 0.5}s` }}>
                {f}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <p className="summary">{report.summary}</p>

      {report.moments.length > 0 && (
        <section aria-labelledby="moments-title">
          <h3 id="moments-title">밀린 순간</h3>
          <ol className="moments">
            {report.moments.map((m) => (
              <li key={m.turn} className="moment">
                <p className="moment-head">
                  <span className="badge">{m.turn}턴</span> {m.kindLabel}
                </p>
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
                  className="primary"
                  onClick={() => void retry(m)}
                  disabled={retrying !== null}
                  aria-label={`${m.turn}턴 직전으로 돌아가 여기서 다시 하기`}
                >
                  <span aria-hidden="true">⏪ </span>
                  {retrying === m.turn ? "돌아가는 중…" : "여기서 다시 하기"}
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {retryError && (
        <p role="alert" className="error">
          {retryError}
        </p>
      )}

      {report.coachFallback && (
        <p className="note">일부 조언은 기본 문구로 보여 드리고 있어요.</p>
      )}

      <div className="row">
        <button type="button" className="secondary" onClick={onRestart}>
          처음으로
        </button>
      </div>
    </section>
  );
}
