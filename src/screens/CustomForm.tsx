import { Lock } from "lucide-react";
import { useState } from "react";
import type { CustomScenarioRequest, PublicScenario } from "../../shared/types";
import type { SafetyNotice } from "../../shared/safety";
import { api } from "../api";
import { Counterpart } from "../vn/Counterpart";
import { SafetyPanel } from "./SafetyPanel";

const FIELDS: {
  key: keyof CustomScenarioRequest;
  label: string;
  hint: string;
  max: number;
  multiline?: boolean;
}[] = [
  { key: "counterpart", label: "상대", hint: "예: 팀장, 어머니, 집주인", max: 30 },
  { key: "relationship", label: "관계", hint: "예: 입사 3년 차 직원과 팀장", max: 80 },
  {
    key: "situation",
    label: "상황",
    hint: "예: 다음 주 면담에서 연봉 이야기를 꺼내야 하는데, 회사가 어렵다는 말을 자주 해요.",
    max: 600,
    multiline: true,
  },
  { key: "want", label: "내가 원하는 것", hint: "예: 연봉 5% 인상", max: 150 },
];

const EMPTY: CustomScenarioRequest = { counterpart: "", relationship: "", situation: "", want: "" };

// 이전 단계로 돌아왔다 다시 들어와도 적은 내용이 남아 있게 (서버로는 만들기를 누를 때만 보냄)
let savedForm: CustomScenarioRequest = EMPTY;
let savedOpening: string | null = null;

/** 내 상황 직접 넣기: 입력 → AI가 상황 만들기 → 미리보기. 준비되면 onReady로 상황을 넘긴다. */
export function CustomForm({
  initial,
  onReady,
}: {
  initial: PublicScenario | null;
  onReady: (s: PublicScenario | null) => void;
}) {
  const [form, setFormState] = useState<CustomScenarioRequest>(savedForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PublicScenario | null>(initial);
  const [opening, setOpening] = useState<string | null>(initial ? savedOpening : null);
  const [safety, setSafety] = useState<SafetyNotice | null>(null);

  const setForm = (f: CustomScenarioRequest) => {
    savedForm = f;
    setFormState(f);
  };
  /** 비어 있는 첫 칸. 만들기를 누르면 그 칸을 알려 주고 그리로 옮긴다 */
  const blank = FIELDS.find((f) => form[f.key].trim().length === 0);
  const submit = () => {
    if (!blank) return void generate();
    setError(`${blank.label}${blank.key === "situation" || blank.key === "want" ? "을" : "를"} 입력해 주세요`);
    document.getElementById(`custom-${blank.key}`)?.focus();
  };

  async function generate() {
    if (blank || loading) return;
    setLoading(true);
    setError(null);
    setPreview(null);
    onReady(null);
    try {
      const r = await api.customScenario(form);
      if (r.safety) {
        setSafety(r.safety);
        return;
      }
      savedOpening = r.openingLine;
      setOpening(r.openingLine);
      setPreview(r.scenario);
      onReady(r.scenario);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function edit() {
    setPreview(null);
    onReady(null);
  }

  if (safety) {
    return (
      <SafetyPanel
        notice={safety}
        onRestart={() => {
          setSafety(null);
          setForm(EMPTY);
        }}
      />
    );
  }

  if (preview) {
    return (
      <div className="custom-preview" aria-live="polite">
        <Preview scenario={preview} opening={opening} />
        <div className="inline-actions">
          <button type="button" className="text-button" onClick={edit}>
            내용 고치기
          </button>
          <button type="button" className="text-button" onClick={() => void generate()} disabled={loading}>
            {loading ? "다시 만드는 중…" : "다시 만들기"}
          </button>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="custom-form">
      <p className="hint">
        <Lock className="ico" aria-hidden="true" />{" "}
        실제 이름, 회사 이름, 연락처는 쓰지 말고 “팀장”, “어머니”처럼 역할로 써 주세요. 적은 내용은 연습 상황을 만들기 위해
        AI(Google Gemini)로 보내지고, 따로 저장하지 않아요.
      </p>
      {FIELDS.map((f) => {
        const id = `custom-${f.key}`;
        const common = {
          id,
          value: form[f.key],
          maxLength: f.max,
          placeholder: f.hint,
          disabled: loading,
          required: true,
          "aria-describedby": `${id}-count`,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setForm({ ...form, [f.key]: e.target.value }),
        };
        return (
          <div key={f.key} className="field">
            <label htmlFor={id}>{f.label}</label>
            {f.multiline ? <textarea rows={4} {...common} /> : <input type="text" {...common} />}
            <small id={`${id}-count`} className="count">
              {form[f.key].length}/{f.max}
            </small>
          </div>
        );
      })}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button
        type="button"
        className="secondary wide"
        onClick={submit}
        disabled={loading}
        aria-busy={loading}
      >
        {loading ? "연습 상황을 만드는 중… (10~20초)" : "연습 상황 만들기"}
      </button>
    </div>
  );
}

function Preview({ scenario: s, opening }: { scenario: PublicScenario; opening: string | null }) {
  return (
    <>
      <p className="eyebrow">AI가 만든 연습 상황</p>
      <h3>{s.title}</h3>
      <div className="preview-scene">
        <div className="preview-figure">
          <Counterpart profile={s.profile} expression="neutral" className="figure-card" />
        </div>
        {opening && (
          <p className="bubble">
            <strong>{s.counterpartRole}</strong>“{opening}”
          </p>
        )}
      </div>
      <p className="situation">
        {s.situation}
        <small>
          나: {s.userRole} / 상대: {s.counterpartRole} · {s.relationship}
        </small>
      </p>
      <p className="fine">상대가 속으로 무엇에 움직일지는 대화가 끝난 뒤에 공개돼요.</p>
    </>
  );
}
