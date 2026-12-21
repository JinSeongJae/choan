// 계정에 저장하는 기록 = 도전 단계 + 속마음 도감. 대화 내용(사용자 발언)은 담지 않는다.
// 로그인하면 브라우저 기록과 계정 기록을 합친다. 합칠 때 아무것도 잃지 않게 "더 많이 알게 된 쪽"을 남긴다.
// 저장·화면과 떨어진 순수 함수라서 테스트로 검사한다.

import { parseCollection, type Collection, type CollectionCard } from "./collection";

/** 상황 id → 달성한 가장 높은 단계 */
export type Progress = Record<string, number>;

export interface Records {
  progress: Progress;
  collection: Collection;
}

export const RECORDS_VERSION = 1;
/** 혼잣말은 카드마다 최근 3개만 */
const MAX_INNER = 3;

export function parseProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Progress = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "number" && Number.isInteger(v) && v > 0) out[k] = v;
  }
  return out;
}

/** 계정(Firestore)에서 읽은 문서를 기록으로. 모양이 틀린 부분은 버린다 */
export function parseRecords(raw: unknown): Records {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { progress: parseProgress(r.progress), collection: parseCollection(r.collection) };
}

/** 이 앱이 모르는 더 새로운 형식인지. 그러면 덮어쓰지 않는다 (예전 화면이 새 항목을 지우지 않게) */
export function isNewerRecords(raw: unknown): boolean {
  const v = (raw as { v?: unknown } | null | undefined)?.v;
  return typeof v === "number" && v > RECORDS_VERSION;
}

export function mergeProgress(a: Progress, b: Progress): Progress {
  const out: Progress = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

function union(a: string[], b: string[]): string[] {
  return [...a, ...b.filter((x) => !a.includes(x))];
}

export function mergeCard(a: CollectionCard, b: CollectionCard): CollectionCard {
  // 최근에 바뀐 쪽을 앞에 둔다 (혼잣말은 최근 것부터 3개)
  const [recent, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const conditions = recent.conditions.map((c) => ({ ...c }));
  for (const c of older.conditions) {
    const same = conditions.find((x) => x.description === c.description);
    if (same) same.met ||= c.met;
    else conditions.push({ ...c });
  }
  const ceiling = recent.ceilingStage >= older.ceilingStage ? recent : older;
  const best =
    recent.bestLevel === null
      ? older
      : older.bestLevel === null || recent.bestLevel >= older.bestLevel
        ? recent
        : older;
  return {
    scenarioId: recent.scenarioId,
    personalityId: recent.personalityId,
    fears: union(recent.fears, older.fears),
    conditions,
    ceilingLabel: ceiling.ceilingLabel,
    ceilingStage: ceiling.ceilingStage,
    bestLabel: best.bestLabel,
    bestLevel: best.bestLevel,
    clearedStage: Math.max(a.clearedStage, b.clearedStage),
    // 같은 판을 두 곳에 기록했을 수 있어서 더하지 않고 큰 쪽을 쓴다
    plays: Math.max(a.plays, b.plays),
    innerLines: union(recent.innerLines, older.innerLines).slice(0, MAX_INNER),
    updatedAt: recent.updatedAt,
  };
}

export function mergeCollections(a: Collection, b: Collection): Collection {
  const out: Collection = { ...a };
  for (const [k, card] of Object.entries(b)) {
    const mine = out[k];
    out[k] = mine ? mergeCard(mine, card) : card;
  }
  return out;
}

export function mergeRecords(a: Records, b: Records): Records {
  return {
    progress: mergeProgress(a.progress, b.progress),
    collection: mergeCollections(a.collection, b.collection),
  };
}

export function isEmpty(r: Records): boolean {
  return Object.keys(r.progress).length === 0 && Object.keys(r.collection).length === 0;
}
