import { Speech } from "lucide-react";
import { useState } from "react";
import { analyzeHabits } from "../../shared/habits";
import { clearNotes, loadNotes } from "../habits";

/** 내 말버릇: 최근 판에서 되풀이된 밀린 순간 */
export function Habits() {
  const [notes, setNotes] = useState(loadNotes);
  const h = analyzeHabits(notes);
  return (
    <section className="card habits" aria-labelledby="habits-title">
      <h3 id="habits-title">
        <Speech className="ico" aria-hidden="true" />{" "}내 말버릇
      </h3>
      {h.needed > 0 ? (
        <p>연습을 {h.needed}판 더 마치면, 자주 나오는 말버릇을 알려 드려요.</p>
      ) : h.habits.length === 0 ? (
        <p>최근 {h.plays}판에서 되풀이된 버릇이 없어요.</p>
      ) : (
        <ol>
          {h.habits.map((x) => (
            <li key={x.kind}>
              <strong>{x.label}</strong>
              <small>
                최근 {h.plays}판 중 {x.count}판
              </small>
              <p>{x.advice}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="fine">대화 내용은 남기지 않고, 밀린 순간의 종류만 이 브라우저에 저장해요.</p>
      {notes.length > 0 && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            clearNotes();
            setNotes([]);
          }}
        >
          말버릇 기록 지우기
        </button>
      )}
    </section>
  );
}
