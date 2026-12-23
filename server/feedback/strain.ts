// 대화가 끝날 때 상대가 언짢았는지. 화면에 보인 표정과 결과 문구가 어긋나지 않게, 표정과 같은 함수(moodOf)로 정한다.

import type { Session } from "../session/store";
import { moodOf } from "../session/views";

export type Strain = "annoyed" | "walked_out";

export const STRAIN_TEXT: Record<Strain, string> = {
  annoyed: "상대가 언짢은 채로 끝났어요.",
  walked_out: "상대가 먼저 대화를 끊었어요.",
};

/** 사용자가 마지막으로 본 상대 표정이 나빴으면 그 종류, 아니면 null */
export function strainOf(s: Pick<Session, "state" | "log">): Strain | null {
  const last = s.log.at(-1);
  if (!last) return null;
  // 사용자가 직접 끝냈으면 마지막 턴의 표정이 곧 끝날 때 표정이다
  const mood = moodOf(last.after, last.directive.stance);
  if (mood === "walked_out") return "walked_out";
  return mood === "annoyed" ? "annoyed" : null;
}
