// 속마음 도감 저장 (브라우저). 더하는 규칙은 shared/collection.ts, 계정 기록과 합치는 규칙은 shared/records.ts에 있다.

import type { FeedbackReport } from "../shared/types";
import { addReport, parseCollection, type CardChange, type Collection } from "../shared/collection";
import { saveLocal } from "./storage";

const KEY = "ttr.collection.v1";

export function loadCollection(): Collection {
  try {
    return parseCollection(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function storeCollection(c: Collection) {
  saveLocal(KEY, c);
}

/** 결과를 도감에 더하고 무엇이 바뀌었는지 돌려준다. 내가 직접 만든 상황은 담지 않는다 (호출하는 쪽에서 거른다) */
export function saveReport(scenarioId: string, personalityId: string, report: FeedbackReport): CardChange {
  const { collection, change } = addReport(loadCollection(), scenarioId, personalityId, report);
  storeCollection(collection);
  return change;
}
