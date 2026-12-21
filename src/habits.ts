// 말버릇 기록 저장 (이 브라우저에만). 세는 규칙은 shared/habits.ts에 있다.
import type { FeedbackReport, SessionView } from "../shared/types";
import { addNote, parseNotes, type PlayNote } from "../shared/habits";

const KEY = "ttr.habits.v1";

export function loadNotes(): PlayNote[] {
  try {
    return parseNotes(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveNote(session: SessionView, report: FeedbackReport): PlayNote[] {
  const notes = addNote(loadNotes(), `${session.sessionId}-${session.attempt}`, report.moments, session.rewoundFrom);
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
  } catch {
    // 저장소를 못 쓰는 브라우저에서는 쌓이지 않는다
  }
  return notes;
}

export function clearNotes() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 지울 것이 없다
  }
}
