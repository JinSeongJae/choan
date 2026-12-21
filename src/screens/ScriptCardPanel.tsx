import { useState } from "react";
import { BLANK, CARD_NOTICE, cardSections, cardText, hasBlank, type ScriptCard } from "../../shared/card";
import { api } from "../api";
import { cardImage, downloadBlob } from "../cardImage";

/** 실전 대본 카드: 누르면 만들고, 복사하거나 이미지로 저장한다 */
export function ScriptCardPanel({ sessionId }: { sessionId: string }) {
  const [card, setCard] = useState<ScriptCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const copy = (c: ScriptCard) =>
    run(async () => {
      try {
        await navigator.clipboard.writeText(cardText(c));
      } catch {
        throw new Error("복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요");
      }
      setNote("복사했어요");
    });
  const save = (c: ScriptCard) =>
    run(async () => {
      downloadBlob(await cardImage(c), "실전-대본-카드.png");
      setNote("이미지를 저장했어요");
    });

  return (
    <section className="card script-card" aria-labelledby="script-title">
      <h3 id="script-title">
        <span aria-hidden="true">📝 </span>실전 대본 카드
      </h3>
      {card ? (
        <>
          <p className="script-goal">목표: {card.goal}</p>
          {cardSections(card).map((s) => (
            <div key={s.title} className="script-part">
              <h4>{s.title}</h4>
              {s.lines.map((l, i) => (
                <p key={i} className={l.startsWith("상대:") ? "they" : undefined}>
                  {l}
                </p>
              ))}
            </div>
          ))}
          {hasBlank(card) && <p className="hint">{BLANK} 자리는 실제 숫자나 사례로 바꿔 말하세요.</p>}
          <div className="script-actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => void copy(card)}>
              글 복사
            </button>
            <button type="button" className="primary" disabled={busy} onClick={() => void save(card)}>
              이미지 저장
            </button>
          </div>
          <p className="fine">
            {CARD_NOTICE} 숫자와 사례가 사실인지 확인하세요. 카드는 계정에 저장되지 않으니 필요하면 지금 저장해 주세요.
          </p>
        </>
      ) : (
        <>
          <p>첫마디부터 받아칠 말까지, 실제 대화 직전에 볼 한 장으로 정리해요.</p>
          <button
            type="button"
            className="primary wide"
            disabled={busy}
            onClick={() => void run(async () => setCard(await api.card(sessionId)))}
          >
            {busy ? "대본을 쓰는 중…" : "실전 대본 만들기"}
          </button>
        </>
      )}
      <p role="status" className="script-note">
        {note}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
