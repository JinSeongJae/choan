import { Fragment, useEffect, useRef, useState } from "react";
import type { PublicScenario, SessionView } from "../../shared/types";
import { api } from "../api";
import { CustomForm } from "./CustomForm";
import { eul, eun } from "../../shared/josa";
import { clearedScenarioCount, isLocked, isScenarioLocked } from "../progress";

/** 단계: 상황 → (내 상황 직접 넣기) → 상대 성격 → 목표 */
type Step = "scenario" | "custom" | "personality" | "goal";

const STEP_NO: Record<Step, number> = { scenario: 1, custom: 1, personality: 2, goal: 3 };

export function Setup({ onStarted }: { onStarted: (s: SessionView) => void }) {
  const [scenarios, setScenarios] = useState<PublicScenario[] | null>(null);
  const [step, setStep] = useState<Step>("scenario");
  const [scenario, setScenario] = useState<PublicScenario | null>(null);
  const [custom, setCustom] = useState<PublicScenario | null>(null);
  const [personality, setPersonality] = useState("");
  const [goalIndex, setGoalIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    api
      .scenarios()
      .then(setScenarios)
      .catch((e: Error) => setError(e.message));
  }, []);

  // 단계가 바뀌면 제목으로 초점을 옮겨, 화면 읽기 프로그램이 새 질문을 읽게 한다
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [step]);

  function choose(s: PublicScenario) {
    setScenario(s);
    setPersonality(s.personalities[0]?.id ?? "");
    setGoalIndex(0);
  }

  function customReady(s: PublicScenario | null) {
    setCustom(s);
    if (s) choose(s);
  }

  async function start() {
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
      <p aria-busy="true" className="loading">
        상황을 불러오는 중…
      </p>
    );
  }

  const no = STEP_NO[step];
  const back = () =>
    setStep(step === "goal" ? "personality" : step === "personality" ? (scenario?.custom ? "custom" : "scenario") : "scenario");

  let title = "";
  let body: React.ReactNode = null;
  let next: { label: string; disabled: boolean; go: () => void } | null = null;

  if (step === "scenario") {
    title = "어떤 대화를 연습할까요?";
    body = (
      <>
        <p className="hint">
          <span aria-hidden="true">🔒 </span>실제 이름, 연락처 같은 개인정보는 입력하지 마세요.
        </p>
        <div className="options" role="radiogroup" aria-labelledby="setup-title">
          {scenarios.map((s, i) => {
            // 잠긴 상황은 여는 조건만 보여 준다
            const locked = isScenarioLocked(s);
            const firstExtra = s.unlockAfter !== null && (i === 0 || scenarios[i - 1]!.unlockAfter === null);
            return (
              <Fragment key={s.id}>
                {firstExtra && (
                  <p className="options-heading">
                    <span aria-hidden="true">🔓 </span>깰수록 열리는 상황
                  </p>
                )}
                <Option
                  name="scenario"
                  checked={scenario?.id === s.id}
                  onChange={() => choose(s)}
                  title={s.title}
                  sub={
                    locked
                      ? `1단계를 깬 상황이 ${s.unlockAfter}개가 되면 열려요 (지금 ${clearedScenarioCount()}개)`
                      : `${s.category} · 나: ${s.userRole} / 상대: ${s.counterpartRole}`
                  }
                  locked={locked}
                />
              </Fragment>
            );
          })}
          <button type="button" className="option option-link" onClick={() => setStep("custom")}>
            <span className="option-text">
              <strong>
                <span aria-hidden="true">✍️ </span>내 상황 직접 넣기
              </strong>
              <small>내 고민을 적으면 AI가 연습 상황을 만들어 드려요</small>
            </span>
            <span className="chev" aria-hidden="true">
              ›
            </span>
          </button>
        </div>
        {scenario && !scenario.custom && (
          <p className="situation">
            {scenario.situation}
            <small>관계: {scenario.relationship}</small>
          </p>
        )}
        <p className="fine">
          연습이 아니라 지금 실제로 위험한 상황이라면 <a href="tel:112">112</a>, 마음이 많이 힘들다면{" "}
          <a href="tel:109">109</a>로 연락하세요.
        </p>
      </>
    );
    next = {
      label: "다음",
      disabled: !scenario || !!scenario.custom,
      go: () => setStep("personality"),
    };
  } else if (step === "custom") {
    title = "내 상황을 알려 주세요";
    body = <CustomForm initial={custom} onReady={customReady} />;
    next = { label: "다음", disabled: !custom, go: () => setStep("personality") };
  } else if (step === "personality" && scenario) {
    title = `${eun(scenario.counterpartRole)} 어떤 사람인가요?`;
    body = (
      <>
        <p className="context">{scenario.title}</p>
        <div className="options" role="radiogroup" aria-labelledby="setup-title">
          {scenario.personalities.map((p) => (
            <Option
              key={p.id}
              name="personality"
              checked={p.id === personality}
              onChange={() => setPersonality(p.id)}
              title={p.label}
              sub={`“${p.example}”`}
            />
          ))}
        </div>
      </>
    );
    next = { label: "다음", disabled: !personality, go: () => setStep("goal") };
  } else if (step === "goal" && scenario) {
    title = "목표는 무엇인가요?";
    body = (
      <>
        <p className="context">
          {scenario.title} · {scenario.personalities.find((p) => p.id === personality)?.label}
        </p>
        <div className="options" role="radiogroup" aria-labelledby="setup-title">
          {goalsInOrder(scenario).map((g) => {
            // 잠긴 단계는 여는 조건만 보여 준다 (그 단계의 숨은 조건은 서버에만 있다)
            const locked = isLocked(scenario.id, g);
            const need = g.requires === null ? null : scenario.goals[g.requires];
            return (
              <Option
                key={g.index}
                name="goal"
                checked={g.index === goalIndex}
                onChange={() => setGoalIndex(g.index)}
                title={g.label}
                tag={g.stage !== null ? `${g.stage}단계` : scenario.goals.some((x) => x.stage !== null) ? "연습" : undefined}
                sub={locked && need ? `${eul(need.label)} 달성하면 열려요` : undefined}
                locked={locked}
              />
            );
          })}
        </div>
        <p className="fine">
          {scenario.goals.some((g) => g.stage !== null) && "단계가 올라갈수록 상대도 더 까다로워지고, 새로운 속사정이 생겨요. "}
          상대가 속으로 무엇에 움직일지는 대화가 끝난 뒤에 공개돼요.
        </p>
      </>
    );
    next = { label: starting ? "준비 중…" : "대화 시작하기", disabled: starting, go: () => void start() };
  }

  return (
    <div className="setup">
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${(no / 3) * 100}%` }} />
      </div>
      <p className="step-no">{no} / 3 단계</p>
      <h2 id="setup-title" ref={headingRef} tabIndex={-1}>
        {title}
      </h2>
      {body}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {step === "goal" && (
        <p className="terms">시작하면 만 18세 이상인 것으로 볼게요. 내가 한 말은 AI(Google)로 보내지니 이름이나 연락처는 쓰지 마세요.</p>
      )}
      <div className="action-bar">
        {step !== "scenario" && (
          <button type="button" className="text-button" onClick={back}>
            <span aria-hidden="true">‹ </span>이전
          </button>
        )}
        {next && (
          <button type="button" className="primary grow" disabled={next.disabled} onClick={next.go}>
            {next.label}
          </button>
        )}
      </div>
    </div>
  );
}

/** 목표 보여 줄 순서: 도전 단계(1, 2, 3…) 먼저, 연습 모드는 뒤에 */
function goalsInOrder(s: PublicScenario) {
  const staged = s.goals.filter((g) => g.stage !== null).sort((a, b) => a.stage! - b.stage!);
  return [...staged, ...s.goals.filter((g) => g.stage === null)];
}

function Option({
  name,
  checked,
  onChange,
  title,
  sub,
  tag,
  locked = false,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  sub?: string;
  /** 제목 옆 작은 꼬리표 (예: "2단계") */
  tag?: string;
  /** 잠긴 선택지: 고를 수 없고 🔒를 보인다 */
  locked?: boolean;
}) {
  return (
    <label className={`option${checked ? " checked" : ""}${locked ? " locked" : ""}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={locked} />
      <span className="option-text">
        <strong>
          {tag && <span className="tag">{tag}</span>}
          {title}
          {locked && <span className="sr-only"> (잠김)</span>}
        </strong>
        {sub && <small>{sub}</small>}
      </span>
      <span className="check" aria-hidden="true">
        {locked ? "🔒" : checked ? "✓" : ""}
      </span>
    </label>
  );
}
