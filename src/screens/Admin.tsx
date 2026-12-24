import { useCallback, useEffect, useState } from "react";
import type { AccessLog, AdminUser, AdminUserDetail } from "../../shared/admin";
import type { PublicScenario } from "../../shared/types";
import { PERSONALITIES, type PersonalityId } from "../../shared/personalities";
import { freshIdToken, idToken } from "../account";
import { api } from "../api";
import { AdminDashboard } from "./AdminDashboard";
import { AdminServiceLogs } from "./AdminServiceLogs";

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("ko-KR") : "-");

/** 관리자 화면: 가입자 목록 · 기록 보기 · 삭제. 권한은 서버가 요청마다 확인한다 */
export function Admin() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [tab, setTab] = useState<"stats" | "users" | "logs" | "service">("stats");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async (page?: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.admin.users(await idToken(), page);
      setUsers((u) => (page ? [...u, ...r.users] : r.users));
      setNext(r.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  // 회원 정보는 가입자 탭을 열 때만 불러온다 (볼 때마다 접속기록이 남는다)
  useEffect(() => {
    if (tab === "users") void load();
  }, [tab, load]);

  if (open) {
    return (
      <Detail
        user={open}
        onBack={() => setOpen(null)}
        onDeleted={() => {
          setUsers((u) => u.filter((x) => x.uid !== open.uid));
          setNote(`${open.email ?? "사용자"} 계정과 기록을 지웠어요.`);
          setOpen(null);
        }}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const shown = q ? users.filter((u) => `${u.name ?? ""} ${u.email ?? ""} ${u.uid}`.toLowerCase().includes(q)) : users;
  return (
    <section className="admin" aria-labelledby="admin-title">
      <h2 id="admin-title">관리자</h2>
      <div className="tabs" role="group" aria-label="보기">
        <button type="button" aria-pressed={tab === "stats"} onClick={() => setTab("stats")}>
          한눈에 보기
        </button>
        <button type="button" aria-pressed={tab === "users"} onClick={() => setTab("users")}>
          가입자
        </button>
        <button type="button" aria-pressed={tab === "logs"} onClick={() => setTab("logs")}>
          접속기록
        </button>
        <button type="button" aria-pressed={tab === "service"} onClick={() => setTab("service")}>
          이용 로그
        </button>
      </div>
      {tab === "stats" ? (
        <AdminDashboard />
      ) : tab === "logs" ? (
        <Logs />
      ) : tab === "service" ? (
        <AdminServiceLogs />
      ) : (
        <>
      <p className="muted">
        회원 {users.filter((u) => !u.guest).length}명 · 비회원 {users.filter((u) => u.guest).length}명{next ? " 이상" : ""}
      </p>
      <div className="field">
        <label htmlFor="admin-q">이름·이메일 찾기</label>
        <input id="admin-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p role="status" className="status-note">
        {note}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <ul className="admin-list">
        {shown.map((u) => (
          <li key={u.uid}>
            <button type="button" className="option" onClick={() => setOpen(u)}>
              <span className="option-text">
                <strong>{u.guest ? "비회원" : (u.name ?? "이름 없음")}</strong>
                <small>{u.email ?? u.uid}</small>
                <small>
                  가입 {day(u.createdAt)} · 최근 접속 {day(u.lastActiveAt)}
                </small>
              </span>
              <span className="chev" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {busy && <p aria-busy="true">불러오는 중…</p>}
      {!busy && !error && shown.length === 0 && (
        <p>{q && next ? "불러온 사람 중에는 없어요. 더 불러와 보세요." : "해당하는 사람이 없어요."}</p>
      )}
      {next && (
        <button type="button" className="secondary wide" disabled={busy} onClick={() => void load(next)}>
          더 불러오기
        </button>
      )}
        </>
      )}
    </section>
  );
}

const ACTIONS: Record<AccessLog["action"], string> = { list: "가입자 목록 봄", view: "기록 봄", delete: "계정 삭제" };

/** 관리자가 개인정보를 본 기록. 모르는 접속이 없는지 확인한다 */
function Logs() {
  const [logs, setLogs] = useState<AccessLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    idToken()
      .then((t) => api.admin.logs(t))
      .then((l) => on && setLogs(l))
      .catch((e: Error) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, []);
  if (error)
    return (
      <p role="alert" className="error">
        {error}
      </p>
    );
  if (!logs) return <p aria-busy="true">접속기록을 불러오는 중…</p>;
  return (
    <>
      <p className="muted">회원 정보를 보거나 지울 때마다 남아요. 최근 100개만 보여 주고, 400일 뒤 지워요.</p>
      {logs.length === 0 && <p>아직 기록이 없어요.</p>}
      <ul className="admin-list">
        {logs.map((l, i) => (
          <li key={`${l.at}-${i}`} className="card">
            <span className="option-text">
              <strong>{ACTIONS[l.action]}</strong>
              <small>
                {new Date(l.at).toLocaleString("ko-KR")} · 접속 위치 {l.ip}
              </small>
              <small>{l.targets.length === 1 ? `회원 번호 ${l.targets[0]}` : `회원 ${l.targets.length}명`}</small>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Detail({ user, onBack, onDeleted }: { user: AdminUser; onBack: () => void; onDeleted: () => void }) {
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [scenarios, setScenarios] = useState<PublicScenario[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    idToken()
      .then((t) => api.admin.user(t, user.uid))
      .then((d) => on && setDetail(d))
      .catch((e: Error) => on && setError(e.message));
    // 상황 이름을 못 불러와도 id로 보여 준다
    api.scenarios().then((s) => on && setScenarios(s)).catch(() => {});
    return () => {
      on = false;
    };
  }, [user.uid]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.admin.remove(await freshIdToken(), user.uid);
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setConfirming(false);
    }
  }

  const title = (id: string) => scenarios.find((s) => s.id === id)?.title ?? id;
  const cards = Object.values(detail?.records.collection ?? {}).sort((a, b) => b.updatedAt - a.updatedAt);
  const stages = Object.entries(detail?.records.progress ?? {});
  return (
    <section className="admin" aria-labelledby="admin-user">
      <button type="button" className="text-button" onClick={onBack} disabled={busy}>
        ‹ 목록으로
      </button>
      <h2 id="admin-user">{user.guest ? "비회원" : (user.name ?? "이름 없음")}</h2>
      <p className="muted">
        {user.email ?? (user.guest ? user.uid : "이메일 없음")}
        <br />
        가입 {day(user.createdAt)} · 최근 접속 {day(user.lastActiveAt)}
      </p>
      {!detail && !error && <p aria-busy="true">기록을 불러오는 중…</p>}
      {detail && !detail.hasRecord && <p className="card">저장된 기록이 없어요.</p>}
      {detail?.hasRecord && (
        <>
          <div className="card">
            <h3>도전 단계</h3>
            {stages.length === 0 ? (
              <p>아직 깬 단계가 없어요.</p>
            ) : (
              <ul>
                {stages.map(([id, n]) => (
                  <li key={id}>
                    {title(id)}: {n}단계
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card">
            <h3>도감 카드 {cards.length}장</h3>
            <ul>
              {cards.map((c) => (
                <li key={`${c.scenarioId}:${c.personalityId}`}>
                  {title(c.scenarioId)} · {PERSONALITIES[c.personalityId as PersonalityId]?.label ?? c.personalityId}
                  <small>
                    {c.plays}번 봄 · 최고 {c.bestLabel ?? "합의 없음"} ·{" "}
                    {c.updatedAt ? new Date(c.updatedAt).toLocaleDateString("ko-KR") : "-"}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="card danger-zone">
        <h3>계정 삭제</h3>
        {!confirming ? (
          <button type="button" className="secondary" onClick={() => setConfirming(true)}>
            이 사용자 삭제
          </button>
        ) : (
          <>
            <p role="alert">
              <strong>{user.email ?? user.uid}</strong>의 계정과 기록을 모두 지울까요? 되돌릴 수 없어요. 확인을
              위해 구글 로그인 창이 한 번 더 열려요.
            </p>
            <div className="row">
              <button type="button" className="primary danger" disabled={busy} onClick={() => void remove()}>
                {busy ? "지우는 중…" : "네, 지울게요"}
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                취소
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
