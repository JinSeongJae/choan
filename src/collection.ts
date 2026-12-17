// 속마음 도감 저장 (브라우저). 더하는 규칙은 shared/collection.ts, 계정 기록과 합치는 규칙은 shared/records.ts에 있다.

import type { FeedbackReport } from "../shared/types";
import { addReport, parseCollection, type CardChange, type Collection } from "../shared/collection";

const KEY = "ttr.collection.v1";

export function loadCollection(): Collection {
  try {
    return parseCollection(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function storeCollection(c: Collection) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // 저장소를 못 쓰는 브라우저에서는 이번 화면에서만 보인다
  }
}

/** 결과를 도감에 더하고 무엇이 바뀌었는지 돌려준다. 내가 직접 만든 상황은 담지 않는다 (호출하는 쪽에서 거른다) */
export function saveReport(scenarioId: string, personalityId: string, report: FeedbackReport): CardChange {
  const { collection, change } = addReport(loadCollection(), scenarioId, personalityId, report);
  try {
    localStorage.setItem(KEY, JSON.stringify(collection));
  } catch {
    // 저장소를 못 쓰는 브라우저에서는 이번 화면에서만 알린다
  }
  return change;
}
