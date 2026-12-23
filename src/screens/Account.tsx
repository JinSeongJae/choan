import { useState } from "react";
import { deleteAccount, signIn, signOut, useAccount } from "../account";

/** 내 계정: 로그인 · 무엇을 저장하는지 · 로그아웃 · 회원 탈퇴 */
export function Account({ onDone, onAdmin }: { onDone: () => void; onAdmin: () => void }) {
  const acc = useAccount();
  const [confirming, setConfirming] = useState(false);
  const [deleted, setDeleted] = useState(false);
  /** 마지막 기록을 저장하지 못해 로그아웃을 멈춘 상태 */
  const [unsaved, setUnsaved] = useState(false);

  if (deleted) {
    return (
      <section className="account card" aria-labelledby="account-title">
        <h2 id="account-title">모두 지웠어요</h2>
        <p>계정과 저장된 기록을 모두 지웠어요. 연습해 주셔서 고마워요.</p>
        <button type="button" className="primary" onClick={onDone}>
          처음으로
        </button>
      </section>
    );
  }

  return (
    <section className="account" aria-labelledby="account-title">
      <h2 id="account-title">내 계정</h2>

      {acc.status === "off" && <p>지금은 로그인을 쓸 수 없어요. 기록은 이 브라우저에 저장돼요.</p>}
      {acc.status === "loading" && <p aria-busy="true">확인하는 중…</p>}

      {acc.status === "signedIn" && acc.guest && (
        <div className="card">
          <p>
            <strong>비회원으로 이용 중</strong>
          </p>
          <p className="muted" aria-live="polite">
            {acc.busy ? "기록을 저장하는 중…" : "이름과 이메일 없이 임의의 번호로 도전 단계와 속마음 도감을 저장해요."}
          </p>
          <p className="muted">
            마지막으로 이용한 뒤 90일이 지나면 서버에서 지워요. 브라우저 데이터를 지우거나 기기를 바꾸면 이 계정을 되찾을 수 없어요.
          </p>
        </div>
      )}

      {(acc.status === "signedOut" || acc.guest) && (
        <div className="card">
          <p>
            로그인하면 <strong>도전 단계</strong>와 <strong>속마음 도감</strong>이 계정에 저장돼요. 다른 기기에서도 이어서 할 수
            있어요.
          </p>
          <dl className="notice">
            <dt>받는 정보</dt>
            <dd>구글 계정 이름, 이메일 주소, 계정 고유 번호</dd>
            <dt>쓰는 곳</dt>
            <dd>로그인, 기록 저장, 다른 기기에서 이어 하기</dd>
            <dt>보관 기간</dt>
            <dd>탈퇴할 때까지</dd>
          </dl>
          <p className="muted">로그인하지 않아도 모든 연습을 할 수 있어요. 만 18세 이상만 이용할 수 있어요.</p>
          <p className="muted">대화 내용(내가 한 말)은 저장하지 않아요. 지금 이 브라우저의 기록은 로그인하면 계정으로 합쳐져요.</p>
          <button type="button" className="primary" onClick={() => void signIn()} disabled={acc.busy || acc.signingIn}>
            {acc.signingIn ? "로그인 창을 확인해 주세요…" : "구글로 로그인"}
          </button>
        </div>
      )}

      {acc.status === "signedIn" && (
        <>
          {!acc.guest && <div className="card">
            <p>
              <strong>{acc.name ?? "로그인됨"}</strong>
              {acc.email && <span className="muted"> · {acc.email}</span>}
            </p>
            <p className="muted" aria-live="polite">
              {acc.busy ? "기록을 저장하는 중…" : "도전 단계와 속마음 도감이 계정에 저장돼요."}
            </p>
            {!unsaved ? (
              <button
                type="button"
                className="secondary"
                onClick={() => void signOut().then((ok) => setUnsaved(!ok))}
                disabled={acc.busy}
              >
                로그아웃
              </button>
            ) : (
              <>
                <p role="alert">마지막 기록을 계정에 저장하지 못했어요. 지금 로그아웃하면 저장되지 않은 기록은 사라져요.</p>
                <div className="row">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void signOut().then((ok) => setUnsaved(!ok))}
                    disabled={acc.busy}
                  >
                    다시 저장하고 로그아웃
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void signOut(true).then((ok) => setUnsaved(!ok))}
                    disabled={acc.busy}
                  >
                    그래도 로그아웃
                  </button>
                </div>
              </>
            )}
            <p className="muted small">로그아웃하면 이 브라우저에서는 기록이 지워져요. 다시 로그인하면 돌아와요.</p>
          </div>}

          {acc.admin && (
            <button type="button" className="secondary wide" onClick={onAdmin}>
              관리자 화면
            </button>
          )}

          <div className="card danger-zone">
            <h3>{acc.guest ? "내 기록 모두 지우기" : "회원 탈퇴"}</h3>
            {!confirming ? (
              <>
                <p className="muted">계정과 저장된 기록(도전 단계, 속마음 도감)을 모두 지워요. 되돌릴 수 없어요.</p>
                <button type="button" className="secondary" onClick={() => setConfirming(true)} disabled={acc.busy}>
                  {acc.guest ? "모두 지우기" : "탈퇴하기"}
                </button>
              </>
            ) : (
              <>
                <p role="alert">
                  {acc.guest
                    ? "정말 모두 지울까요? 기록은 되살릴 수 없어요."
                    : "정말 탈퇴할까요? 기록은 되살릴 수 없어요. 확인을 위해 구글 로그인 창이 한 번 더 열려요."}
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="primary danger"
                    disabled={acc.busy}
                    onClick={() => {
                      void deleteAccount().then((ok) => {
                        if (ok) setDeleted(true);
                        else setConfirming(false);
                      });
                    }}
                  >
                    {acc.busy ? "지우는 중…" : acc.guest ? "네, 지울게요" : "네, 탈퇴할게요"}
                  </button>
                  <button type="button" className="secondary" onClick={() => setConfirming(false)} disabled={acc.busy}>
                    취소
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {acc.error && (
        <p role="alert" className="error">
          {acc.error}
        </p>
      )}

      <p className="muted small">
        <a href="/privacy.html" target="_blank" rel="noopener">
          개인정보처리방침
        </a>
        {" · "}
        <a href="/terms.html" target="_blank" rel="noopener">
          이용약관
        </a>
      </p>
    </section>
  );
}
