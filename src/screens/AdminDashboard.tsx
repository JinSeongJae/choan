import { useEffect, useState } from "react";
import type { AdminOverview, Counter } from "../../shared/adminStats";
import type { PublicScenario } from "../../shared/types";
import { idToken } from "../account";
import { api } from "../api";

/** 화면을 켜 두면 이 간격으로 새로 고친다 */
const REFRESH_MS = 60_000;
const n = (v: number) => v.toLocaleString("ko-KR");
const usd = (v: number) => `$${v.toFixed(2)}`;
const rate = (done: number, all: number) => (all > 0 ? `${Math.min(100, Math.round((done / all) * 100))}%` : "-");

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="score">
      <h3>{label}</h3>
      <p className="big">{value}</p>
      {sub && <small>{sub}</small>}
    </div>
  );
}

/** 관리자 첫 화면의 숫자들 */
export function AdminDashboard() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [scenarios, setScenarios] = useState<PublicScenario[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [updated, setUpdated] = useState("");

  useEffect(() => {
    // 다른 탭을 보는 동안에는 쉰다
    const id = window.setInterval(() => !document.hidden && setTick((t) => t + 1), REFRESH_MS);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let on = true;
    setError(null);
    idToken()
      .then((t) => api.admin.overview(t))
      .then((d) => {
        if (!on) return;
        setData(d);
        setUpdated(new Date().toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }));
      })
      .catch((e: Error) => on && setError(e.message));
    api.scenarios().then((s) => on && setScenarios(s)).catch(() => {});
    return () => {
      on = false;
    };
  }, [tick]);

  if (error && !data)
    return (
      <div className="card">
        <p role="alert" className="error">
          {error}
        </p>
        <button type="button" className="secondary" onClick={() => setTick((t) => t + 1)}>
          다시 불러오기
        </button>
      </div>
    );
  if (!data) return <p aria-busy="true">숫자를 불러오는 중…</p>;

  const title = (id: string) => (id === "custom" ? "직접 만든 상황" : (scenarios.find((s) => s.id === id)?.title ?? id));
  const today = data.days.at(-1)!;
  const sum = (c: Counter) => data.days.reduce((t, d) => t + d.counts[c], 0);
  const popular = new Map<string, number>();
  for (const d of data.days) for (const [id, v] of Object.entries(d.scenarios)) popular.set(id, (popular.get(id) ?? 0) + v);
  const m = data.members;

  return (
    <div className="dashboard">
      <p className="muted small">{updated} 기준 · 1분마다 새로 고쳐요</p>
      {error && (
        <p role="alert" className="error">
          새 숫자를 불러오지 못했어요. {error}
        </p>
      )}
      <h3>회원</h3>
      <p className="muted small">구글로 로그인한 사람만 세요. 비회원 계정은 {n(m.guests)}개예요. 최대 5분 늦게 바뀌어요.</p>
      <div className="scores three">
        <Tile label="전체" value={`${n(m.total)}명`} sub={m.partial ? "일부만 셌어요" : undefined} />
        <Tile label="7일 내 가입" value={`${n(m.newWeek)}명`} />
        <Tile label="7일 내 접속" value={`${n(m.activeWeek)}명`} />
      </div>

      <h3>오늘</h3>
      <p className="muted small">로그인하지 않은 사람도 함께 세요.</p>
      <div className="scores three">
        <Tile label="방문" value={`${n(today.counts.visits)}번`} />
        <Tile label="대화 시작" value={`${n(today.counts.starts)}번`} sub={`끝까지 함 ${rate(today.counts.finishes, today.counts.starts)}`} />
        <Tile label="예상 AI 비용" value={usd(today.costUsd)} sub={`AI 호출 ${n(today.counts.aiCalls)}번`} />
      </div>
      <p className="muted small">
        오늘 AI 요청 {n(data.limit.used)} / {n(data.limit.max)}번 (서버가 켜진 뒤부터 셈). 실제 요금과 남은 크레딧은 Google AI
        Studio에서 확인하세요.
      </p>

      <h3>최근 7일</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">날짜</th>
              <th scope="col">방문</th>
              <th scope="col">시작</th>
              <th scope="col">완료</th>
              <th scope="col">비용</th>
            </tr>
          </thead>
          <tbody>
            {[...data.days].reverse().map((d) => (
              <tr key={d.day}>
                <th scope="row">{d.day.slice(5).replace("-", "/")}</th>
                <td>{n(d.counts.visits)}</td>
                <td>{n(d.counts.starts)}</td>
                <td>{rate(d.counts.finishes, d.counts.starts)}</td>
                <td>{usd(d.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>7일 동안 쓴 기능</h3>
        <dl>
          {(
            [
              ["되감기", "rewinds"],
              ["실전 대본 카드", "cards"],
              ["역할 바꾸기", "swaps"],
              ["음성 통화", "calls"],
            ] as const
          ).map(([label, c]) => (
            <div key={c}>
              <dt>{label}</dt>
              <dd>{n(sum(c))}번</dd>
            </div>
          ))}
          <div>
            <dt>목소리로 읽은 글자</dt>
            <dd>{n(sum("ttsChars"))}자</dd>
          </div>
        </dl>
      </div>

      <div className="card">
        <h3>7일 동안 많이 고른 상황</h3>
        {popular.size === 0 ? (
          <p>아직 기록이 없어요.</p>
        ) : (
          <dl>
            {[...popular]
              .sort((a, b) => b[1] - a[1])
              .map(([id, v]) => (
                <div key={id}>
                  <dt>{title(id)}</dt>
                  <dd>{n(v)}번</dd>
                </div>
              ))}
          </dl>
        )}
      </div>

      <div className="card">
        <h3>단계를 깬 사람</h3>
        {data.stages.length === 0 ? (
          <p>아직 깬 사람이 없어요.</p>
        ) : (
          <dl>
            {data.stages.map((s) => (
              <div key={s.scenarioId}>
                <dt>{title(s.scenarioId)}</dt>
                <dd>{s.reached.map((v, i) => (v > 0 ? `${i + 1}단계 ${n(v)}명` : null)).filter(Boolean).join(" · ")}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <button type="button" className="secondary wide" onClick={() => setTick((t) => t + 1)}>
        새로 고침
      </button>
    </div>
  );
}
