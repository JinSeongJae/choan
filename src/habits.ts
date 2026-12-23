// 말버릇 기록 저장 (이 브라우저에만). 세는 규칙은 shared/habits.ts에 있다.
import type { FeedbackReport, SessionView } from "../shared/types";
import { addNote, parseNotes, type PlayNote } from "../shared/habits";
import { saveLocal } from "./storage";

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
  saveLocal(KEY, notes);
  return notes;
}

export function clearNotes() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 지울 것이 없다
  }
}
