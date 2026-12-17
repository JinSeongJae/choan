// 속마음 도감: 상황 × 상대 성격마다 카드 한 장. 대화가 끝난 뒤 결과 화면에서 "이미 공개된 내용"만 모은다.
// 대화 내용(사용자 발언)은 담지 않는다. 브라우저에 저장하고, 나중에 로그인하면 계정으로 옮긴다.
// 저장·화면과 떨어진 순수 함수라서 테스트로 검사한다.

import type { FeedbackReport } from "./types";

export const COLLECTION_VERSION = 1;

export interface CollectionCard {
  scenarioId: string;
  personalityId: string;
  /** 지금까지 알게 된 상대의 속마음(걱정) */
  fears: string[];
  /** 지금까지 알게 된 양보 조건. met: 한 번이라도 충족해 봤는가 */
  conditions: { description: string; met: boolean }[];
  /** 지금까지 알게 된 가장 높은 상한 (예: "10%")과 그 단계 */
  ceilingLabel: string;
  ceilingStage: number;
  /** 가장 좋았던 합의 결과 (없으면 null) */
  bestLabel: string | null;
  bestLevel: number | null;
  /** 달성한 가장 높은 도전 단계 (없으면 0) */
  clearedStage: number;
  /** 결과를 본 횟수 */
  plays: number;
  /** 최근 속마음 한마디 (최대 3개, 상대의 혼잣말이라 사용자 발언은 들어 있지 않다) */
  innerLines: string[];
  updatedAt: number;
}

export type Collection = Record<string, CollectionCard>;

export const cardKey = (scenarioId: string, personalityId: string) => `${scenarioId}:${personalityId}`;

export interface CardChange {
  /** 이번에 처음 열린 카드인가 */
  isNew: boolean;
  newFears: number;
  newConditions: number;
}

const MAX_INNER = 3;

/** 결과 보고서 하나를 도감에 더한다. 원래 도감은 바꾸지 않고 새 도감을 돌려준다. */
export function addReport(
  collection: Collection,
  scenarioId: string,
  personalityId: string,
  report: FeedbackReport,
  now = Date.now(),
): { collection: Collection; change: CardChange } {
  const key = cardKey(scenarioId, personalityId);
  const prev = collection[key];
  const card: CollectionCard = prev
    ? structuredClone(prev)
    : {
        scenarioId,
        personalityId,
        fears: [],
        conditions: [],
        ceilingLabel: report.reveal.ceilingLabel,
        ceilingStage: 0,
        bestLabel: null,
        bestLevel: null,
        clearedStage: 0,
        plays: 0,
        innerLines: [],
        updatedAt: now,
      };

  let newFears = 0;
  for (const f of report.reveal.fears) {
    if (!card.fears.includes(f)) {
      card.fears.push(f);
      newFears++;
    }
  }

  let newConditions = 0;
  for (const t of report.reveal.triggers) {
    const c = card.conditions.find((x) => x.description === t.description);
    if (c) c.met ||= t.met;
    else {
      card.conditions.push({ description: t.description, met: t.met });
      newConditions++;
    }
  }

  // 상한은 더 높은 단계에서 알게 된 값으로 바꾼다 (연습 모드는 1단계와 같은 설정)
  const stage = report.stage?.stage ?? 1;
  if (stage >= card.ceilingStage) {
    card.ceilingStage = stage;
    card.ceilingLabel = report.reveal.ceilingLabel;
  }

  for (const a of report.attempts) {
    if (a.outcomeLevel !== null && (card.bestLevel === null || a.outcomeLevel > card.bestLevel)) {
      card.bestLevel = a.outcomeLevel;
      card.bestLabel = a.outcomeLabel;
    }
  }
  if (report.stage?.cleared) card.clearedStage = Math.max(card.clearedStage, report.stage.stage);

  const lines = report.moments.map((m) => m.innerFeeling).filter((l) => l && !card.innerLines.includes(l));
  card.innerLines = [...lines, ...card.innerLines].slice(0, MAX_INNER);

  card.plays += 1;
  card.updatedAt = now;
  return {
    collection: { ...collection, [key]: card },
    change: { isNew: !prev, newFears, newConditions },
  };
}

/** 저장소에서 읽은 값이 도감 모양인지 확인하고, 틀린 카드는 버린다 */
export function parseCollection(raw: unknown): Collection {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Collection = {};
  const strArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = v as Partial<CollectionCard> | null;
    if (
      !c ||
      typeof c.scenarioId !== "string" ||
      typeof c.personalityId !== "string" ||
      k !== cardKey(c.scenarioId, c.personalityId) ||
      !strArr(c.fears) ||
      !Array.isArray(c.conditions) ||
      !c.conditions.every((x) => x && typeof x.description === "string" && typeof x.met === "boolean") ||
      typeof c.ceilingLabel !== "string" ||
      typeof c.ceilingStage !== "number" ||
      typeof c.plays !== "number" ||
      !strArr(c.innerLines)
    ) {
      continue;
    }
    out[k] = {
      scenarioId: c.scenarioId,
      personalityId: c.personalityId,
      fears: c.fears,
      conditions: c.conditions.map((x) => ({ description: x.description, met: x.met })),
      ceilingLabel: c.ceilingLabel,
      ceilingStage: c.ceilingStage,
      bestLabel: typeof c.bestLabel === "string" ? c.bestLabel : null,
      bestLevel: typeof c.bestLevel === "number" ? c.bestLevel : null,
      clearedStage: typeof c.clearedStage === "number" ? c.clearedStage : 0,
      plays: c.plays,
      innerLines: c.innerLines,
      updatedAt: typeof c.updatedAt === "number" ? c.updatedAt : 0,
    };
  }
  return out;
}
