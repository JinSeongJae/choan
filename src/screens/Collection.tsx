import { useEffect, useRef, useState } from "react";
import type { PublicPersonality, PublicScenario } from "../../shared/types";
import { cardKey, type CollectionCard } from "../../shared/collection";
import { wa } from "../../shared/josa";
import { api } from "../api";
import { loadCollection } from "../collection";
import { clearedStage, isScenarioLocked } from "../progress";
import { Habits } from "./Habits";
import { useAccount } from "../account";

/** 속마음 도감: 상황 × 상대 성격마다 카드 한 장. 대화를 끝내야 열린다 */
export function Collection({ onPractice }: { onPractice: () => void }) {
  const [scenarios, setScenarios] = useState<PublicScenario[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cards] = useState(loadCollection);
  const account = useAccount();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    api
      .scenarios()
      .then(setScenarios)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (scenarios) headingRef.current?.focus();
  }, [scenarios]);

  if (!scenarios) {
    return error ? (
      <p role="alert" className="error">
        {error}
      </p>
    ) : (
      <p aria-busy="true" className="loading">
        도감을 불러오는 중…
      </p>
    );
  }

  // 내가 직접 만든 상황은 도감에 넣지 않는다 (목록에도 없다)
  const preset = scenarios.filter((s) => !s.custom);
  const total = preset.reduce((n, s) => n + s.personalities.length, 0);
  const opened = preset.reduce(
    (n, s) => n + s.personalities.filter((p) => cards[cardKey(s.id, p.id)]).length,
    0,
  );

  return (
    <section className="collection" aria-labelledby="collection-title">
      <header className="collection-head">
        <h2 id="collection-title" ref={headingRef} tabIndex={-1}>
          <span aria-hidden="true">📖 </span>속마음 도감
        </h2>
        <p className="collection-count">
          <strong>{opened}</strong> / {total}장
        </p>
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={opened}
          aria-label="모은 카드"
        >
          <span style={{ width: `${total ? (opened / total) * 100 : 0}%` }} />
        </div>
        <p className="fine">
          대화를 끝내면 그 상대의 속마음 카드가 열려요. 단계를 올라갈수록 새로 알게 된 조건이 카드에 더해져요.{" "}
          {account.status === "signedIn" && account.guest
            ? "기록은 비회원 계정에 저장돼요. 구글로 로그인하면 다른 기기에서도 이어서 볼 수 있어요."
            : account.status === "signedIn"
            ? "기록은 내 계정에 저장돼요."
            : account.status === "signedOut"
              ? "기록은 이 브라우저에 저장돼요. 로그인하면 다른 기기에서도 이어서 볼 수 있어요."
              : "기록은 이 브라우저에 저장돼요."}
        </p>
      </header>

      <Habits />

      {preset.map((s) => {
        const locked = isScenarioLocked(s);
        const stage = clearedStage(s.id);
        const maxStage = Math.max(0, ...s.goals.map((g) => g.stage ?? 0));
        return (
          <section key={s.id} className="collection-group" aria-labelledby={`cg-${s.id}`}>
            <h3 id={`cg-${s.id}`}>
              {s.title}
              {maxStage > 0 && (
                <small className="stage-progress">
                  {" "}
                  · 도전 {stage} / {maxStage}단계
                </small>
              )}
            </h3>
            {locked ? (
              <p className="fine">
                <span aria-hidden="true">🔒 </span>1단계를 깬 상황이 {s.unlockAfter}개가 되면 열리는 상황이에요. 카드{" "}
                {s.personalities.length}장이 기다리고 있어요.
              </p>
            ) : (
            <ul className="cards">
              {s.personalities.map((p) => (
                <li key={p.id}>
                  <Card scenario={s} personality={p} card={cards[cardKey(s.id, p.id)] ?? null} />
                </li>
              ))}
            </ul>
            )}
          </section>
        );
      })}

      <div className="action-bar">
        <button type="button" className="primary grow" onClick={onPractice}>
          연습하러 가기
        </button>
      </div>
    </section>
  );
}

function Card({
  scenario,
  personality,
  card,
}: {
  scenario: PublicScenario;
  personality: PublicPersonality;
  card: CollectionCard | null;
}) {
  const who = `${personality.label} ${scenario.counterpartRole}`;
  if (!card) {
    return (
      <div className="ccard locked">
        <span className="ccard-icon" aria-hidden="true">
          🔒
        </span>
        <div>
          <strong>
            {who}
            <span className="sr-only"> (잠김)</span>
          </strong>
          <small>{wa(who)} 대화하면 열려요</small>
        </div>
      </div>
    );
  }
  const met = card.conditions.filter((c) => c.met).length;
  return (
    <details className="ccard fold">
      <summary>
        <span className="ccard-icon" aria-hidden="true">
          💭
        </span>
        <span className="ccard-title">
          <strong>{who}</strong>
          <small>
            {card.bestLabel ? `최고 ${card.bestLabel}` : "아직 합의 없음"} · 조건 {met}/{card.conditions.length} · {card.plays}번 봄
          </small>
        </span>
      </summary>
      <div className="ccard-body">
        <p className="label">속마음</p>
        <ul className="thoughts static">
          {card.fears.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        {card.innerLines.length > 0 && (
          <>
            <p className="label">그때 들었던 혼잣말</p>
            <ul className="inner-lines">
              {card.innerLines.map((l) => (
                <li key={l}>“{l}”</li>
              ))}
            </ul>
          </>
        )}
        <p className="label">움직일 수 있던 방법</p>
        <ul className="triggers">
          {card.conditions.map((c) => (
            <li key={c.description} className={c.met ? "met" : "unmet"}>
              <span className="mark">{c.met ? "✔ 해 봤어요" : "✗ 아직"}</span>
              <span>{c.description}</span>
            </li>
          ))}
        </ul>
        <p className="fine">사실 {card.ceilingLabel}까지 가능했어요.</p>
      </div>
    </details>
  );
}
