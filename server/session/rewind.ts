// 되감기: 끝난 대화를 어떤 턴 "직전"의 스냅샷으로 되돌려 새 시도를 시작한다.
// 엔진 상태는 그 턴의 before 스냅샷을 그대로 쓰므로, 같은 판정을 다시 넣으면 같은 결과가 나온다.

import { summarizeAttempt } from "../feedback/report";
import type { Session } from "./store";

export class RewindError extends Error {}

export function rewind(s: Session, turn: number): void {
  if (!s.state.ended) throw new RewindError("대화가 끝난 뒤에 되감을 수 있습니다");
  const entry = s.log.find((l) => l.turn === turn);
  if (!entry) throw new RewindError("되감을 수 없는 턴입니다");

  // 이번 시도를 비교용으로 남긴다
  s.pastAttempts = [...s.pastAttempts, summarizeAttempt(s)];

  // 대화 기록: 첫 대사 + 앞선 (사용자, 상대) 쌍들. 그 턴의 사용자 발언 직전까지
  const keep = 1 + (turn - 1) * 2;
  s.history = s.history.slice(0, keep);
  s.log = s.log.filter((l) => l.turn < turn);
  s.state = structuredClone(entry.before);
  s.attempt += 1;
  s.rewoundFrom = turn;
  s.feedback = undefined;
  s.card = undefined;
  s.swap = undefined;
}
