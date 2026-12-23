// 내 말버릇: 여러 판의 "밀린 순간" 분류만 모아 자주 나오는 버릇을 알려 준다.
// 저장하는 것은 분류 태그와 시각뿐이다. 대화 원문·인용·상황 이름은 담지 않는다. 브라우저에만 두고 계정에는 올리지 않는다.
// 기준: 3판부터 보여 준다 · 최근 10판만 본다 · 2판 이상 나온 버릇만, 많이 나온 순서로 최대 3개 · 버릇마다 조언 1개

import type { MomentKind } from "./types";

export const HABIT_MIN_PLAYS = 3;
export const HABIT_WINDOW = 10;
export const HABIT_MIN_COUNT = 2;
export const HABIT_MAX_SHOWN = 3;
const MAX_NOTES = 30;

export const HABITS: Record<MomentKind, { label: string; advice: string }> = {
  retreat: { label: "먼저 물러서는 편이에요", advice: "거절을 들으면 요구를 낮추기 전에 “어떤 조건이면 가능할까요?”를 먼저 물어보세요." },
  swayed: { label: "압박에 밀리는 편이에요", advice: "상대 마음을 인정한 뒤 “그래도”로 내 요구를 한 번 더 말해 보세요." },
  aggressive: { label: "말이 날카로워지는 편이에요", advice: "상대를 탓하는 말 대신, 내가 원하는 것을 “저는”으로 시작해 보세요." },
  emotional_only: { label: "감정에만 기대는 편이에요", advice: "서운함을 말한 뒤 숫자나 사례를 하나 붙여 보세요." },
  too_indirect: { label: "돌려 말하는 편이에요", advice: "원하는 것을 첫 두 문장 안에 분명히 말해 보세요." },
  honorific: { label: "말투가 어긋나는 편이에요", advice: "첫마디의 말투를 미리 정해 두고 끝까지 지켜 보세요." },
  took_back: { label: "앞에서 한 말을 뒤집는 편이에요", advice: "틀린 부분만 짧게 바로잡고, 아직 맞는 근거를 이어서 말해 보세요." },
  settled_early: { label: "너무 일찍 받아들이는 편이에요", advice: "고맙다고 한 뒤 “한 가지만 더 말씀드려도 될까요?”를 붙여 보세요." },
  missed: { label: "근거 없이 말할 때가 많아요", advice: "말하기 전에 근거를 하나 정해 두고, 말마다 하나씩 써 보세요." },
};

/** 한 판(시도)의 기록 */
export interface PlayNote {
  /** 같은 결과를 두 번 봐도 한 번만 세기 위한 번호 */
  id: string;
  at: number;
  kinds: MomentKind[];
}

export function parseNotes(raw: unknown): PlayNote[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (n): n is PlayNote => !!n && typeof n.id === "string" && typeof n.at === "number" && Array.isArray(n.kinds),
    )
    .map((n) => ({ id: n.id, at: n.at, kinds: [...new Set(n.kinds.filter((k) => Object.hasOwn(HABITS, k)))] }))
    .slice(-MAX_NOTES);
}

/**
 * 한 판을 더한다. 되감은 판이면 되감은 턴부터만 센다 (앞부분은 지난 시도에서 이미 셌다).
 */
export function addNote(
  notes: PlayNote[],
  id: string,
  moments: { turn: number; kind: MomentKind }[],
  fromTurn: number | null,
  now = Date.now(),
): PlayNote[] {
  if (notes.some((n) => n.id === id)) return notes;
  const kinds = [...new Set(moments.filter((m) => m.turn >= (fromTurn ?? 1)).map((m) => m.kind))];
  return [...notes, { id, at: now, kinds }].slice(-MAX_NOTES);
}

export interface HabitSummary {
  /** 살펴본 판 수 (최대 10) */
  plays: number;
  /** 분석까지 남은 판 수 (0이면 분석됨) */
  needed: number;
  habits: { kind: MomentKind; label: string; advice: string; count: number }[];
}

export function analyzeHabits(notes: PlayNote[]): HabitSummary {
  const recent = notes.slice(-HABIT_WINDOW);
  const needed = Math.max(0, HABIT_MIN_PLAYS - recent.length);
  if (needed > 0) return { plays: recent.length, needed, habits: [] };
  const habits = (Object.keys(HABITS) as MomentKind[])
    .map((kind) => ({ kind, ...HABITS[kind], count: recent.filter((n) => n.kinds.includes(kind)).length }))
    .filter((h) => h.count >= HABIT_MIN_COUNT)
    .sort((a, b) => b.count - a.count)
    .slice(0, HABIT_MAX_SHOWN);
  return { plays: recent.length, needed: 0, habits };
}
