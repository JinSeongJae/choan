import { useEffect, useState } from "react";
import type { PublicScenario, SessionView } from "../../shared/types";
import { api } from "../api";
import { CustomForm } from "./CustomForm";

/** 라디오 목록에서 "내 상황 직접 넣기"를 가리키는 값 */
const CUSTOM = "__custom__";

export function Setup({ onStarted }: { onStarted: (s: SessionView) => void }) {
  const [scenarios, setScenarios] = useState<PublicScenario[] | null>(null);
  const [scenarioId, setScenarioId] = useState<string>("");
  const [personality, setPersonality] = useState<string>("");
  const [goalIndex, setGoalIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [custom, setCustom] = useState<PublicScenario | null>(null);

  useEffect(() => {
    api
      .scenarios()
      .then((list) => {
        setScenarios(list);
        const first = list[0];
        if (first) {
          setScenarioId(first.id);
          setPersonality(first.personalities[0]?.id ?? "");
        }
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const isCustom = scenarioId === CUSTOM;
  const scenario = isCustom ? custom : scenarios?.find((s) => s.id === scenarioId);

  function pickScenario(id: string) {
    const s = id === CUSTOM ? custom : scenarios?.find((x) => x.id === id);
    if (id !== CUSTOM) setCustom(null);
    setScenarioId(id);
    setPersonality(s?.personalities[0]?.id ?? "");
    setGoalIndex(0);
  }

  function customReady(s: PublicScenario | null) {
    setCustom(s);
    setPersonality(s?.personalities[0]?.id ?? "");
    setGoalIndex(0);
  }

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!scenario || !personality) return;
    setStarting(true);
    setError(null);
    try {
      onStarted(await api.start({ scenarioId: scenario.id, personality, goalIndex }));
    } catch (err) {
      setError((err as Error).message);
      setStarting(false);
    }
  }

  if (!scenarios) {
    return error ? (
      <p role="alert" className="error">
        {error}
      </p>
    ) : (
      <p aria-busy="true">상황을 불러오는 중…</p>
    );
  }

  return (
    <form className="setup" onSubmit={start}>
      <p className="lead">말하기 어려운 대화를 미리 연습해 보세요. 끝나면 상대의 속마음과 다시 해 볼 순간을 알려 드려요.</p>

      <p className="notice" role="note">
        <span aria-hidden="true">🔒 </span>
        실제 이름, 연락처 같은 개인정보는 입력하지 마세요.
      </p>
      <p className="setup-help">
        연습이 아니라 지금 실제로 위험한 상황이라면 <a href="tel:112">112</a>, 마음이 많이 힘들다면{" "}
        <a href="tel:109">109</a>로 연락하세요.
      </p>

      <fieldset>
        <legend>1. 어떤 대화인가요?</legend>
        <div className="choices">
          {scenarios.map((s) => (
            <label key={s.id} className="choice">
              <input
                type="radio"
                name="scenario"
                value={s.id}
                checked={s.id === scenarioId}
                onChange={() => pickScenario(s.id)}
              />
              <span>
                <strong>{s.title}</strong>
                <small>
                  {s.category} · 나: {s.userRole} / 상대: {s.counterpartRole}
                </small>
              </span>
            </label>
          ))}
          <label className="choice custom-choice">
            <input
              type="radio"
              name="scenario"
              value={CUSTOM}
              checked={isCustom}
              onChange={() => pickScenario(CUSTOM)}
            />
            <span>
              <strong>
                <span aria-hidden="true">✍️ </span>내 상황 직접 넣기
              </strong>
              <small>내 고민을 적으면 AI가 연습 상황을 만들어 드려요</small>
            </span>
          </label>
        </div>
        {isCustom && <CustomForm onReady={customReady} />}
        {scenario && !isCustom && (
          <p className="situation">
            {scenario.situation}
            <br />
            <small>관계: {scenario.relationship}</small>
          </p>
        )}
      </fieldset>

      {scenario && (
        <>
          <fieldset>
            <legend>2. 상대는 어떤 사람인가요?</legend>
            <div className="choices">
              {scenario.personalities.map((p) => (
                <label key={p.id} className="choice">
                  <input
                    type="radio"
                    name="personality"
                    value={p.id}
                    checked={p.id === personality}
                    onChange={() => setPersonality(p.id)}
                  />
                  <span>
                    <strong>{p.label}</strong>
                    <small>“{p.example}”</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>3. 목표는요?</legend>
            <div className="choices">
              {scenario.goals.map((g) => (
                <label key={g.index} className="choice">
                  <input
                    type="radio"
                    name="goal"
                    value={g.index}
                    checked={g.index === goalIndex}
                    onChange={() => setGoalIndex(g.index)}
                  />
                  <span>
                    <strong>{g.label}</strong>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <button type="submit" className="primary" disabled={!scenario || !personality || starting}>
        {starting ? "준비 중…" : "대화 시작하기"}
      </button>
    </form>
  );
}
