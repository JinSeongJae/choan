import { describe, expect, it } from "vitest";
import { addReport, cardKey, parseCollection, type Collection } from "../shared/collection";
import type { FeedbackReport } from "../shared/types";

function report(over: Partial<FeedbackReport> & { stageNo?: number | null; cleared?: boolean } = {}): FeedbackReport {
  const { stageNo = 1, cleared = false, ...rest } = over;
  return {
    outcome: { agreedLabel: "3%", goalLabel: "5% 인상 받기", goalMet: false, ended: "agreed", endText: "" },
    relationship: { start: 0, end: 1, min: -3, max: 3 },
    stage: stageNo === null ? null : { stage: stageNo, cleared, next: null },
    quadrant: "lose_keep",
    quadrantText: "",
    headline: "",
    headlineTone: "partial",
    reveal: {
      ceilingLabel: "5%",
      triggers: [
        { description: "성과", met: true },
        { description: "시세", met: false },
      ],
      fears: ["퇴사 걱정"],
    },
    moments: [],
    score: { total: 50, items: [], penalties: [], turns: [] },
    attempts: [{ attempt: 1, fromTurn: null, outcomeLabel: "3%", outcomeLevel: 3, agreed: true, goalMet: false, relationship: 1, turns: 4, score: 50 }],
    summary: "",
    coachFallback: false,
    ...rest,
  };
}

describe("속마음 도감", () => {
  it("처음 끝낸 조합은 새 카드가 열리고, 공개된 속마음·조건·상한·최고 결과만 담긴다", () => {
    const { collection, change } = addReport({}, "salary", "rulebook", report(), 1);
    expect(change).toEqual({ isNew: true, newFears: 1, newConditions: 2 });
    const card = collection[cardKey("salary", "rulebook")]!;
    expect(card).toMatchObject({
      fears: ["퇴사 걱정"],
      conditions: [
        { description: "성과", met: true },
        { description: "시세", met: false },
      ],
      ceilingLabel: "5%",
      bestLabel: "3%",
      plays: 1,
    });
    // 사용자 발언이 들어갈 자리가 없다
    expect(JSON.stringify(card)).not.toContain("quote");
  });

  it("단계가 올라가면 새로 알게 된 조건·속마음이 같은 카드에 더해지고, 상한은 높은 단계 값으로 바뀐다", () => {
    let c: Collection = addReport({}, "salary", "rulebook", report(), 1).collection;
    const r2 = report({
      stageNo: 2,
      cleared: true,
      reveal: {
        ceilingLabel: "7%",
        triggers: [
          { description: "성과", met: false },
          { description: "시세", met: true },
          { description: "내년 역할", met: true },
        ],
        fears: ["퇴사 걱정", "내년에도 올려 달라 할까 봐"],
      },
      attempts: [{ attempt: 1, fromTurn: null, outcomeLabel: "7%", outcomeLevel: 7, agreed: true, goalMet: true, relationship: 3, turns: 6, score: 90 }],
    });
    const res = addReport(c, "salary", "rulebook", r2, 2);
    c = res.collection;
    expect(res.change).toEqual({ isNew: false, newFears: 1, newConditions: 1 });
    const card = c[cardKey("salary", "rulebook")]!;
    expect(card.conditions).toEqual([
      { description: "성과", met: true }, // 한 번 해 본 것은 그대로 남는다
      { description: "시세", met: true },
      { description: "내년 역할", met: true },
    ]);
    expect(card.ceilingLabel).toBe("7%");
    expect(card.bestLabel).toBe("7%");
    expect(card.clearedStage).toBe(2);
    expect(card.plays).toBe(2);

    // 다시 1단계를 해도 상한·최고 결과는 내려가지 않는다
    const back = addReport(c, "salary", "rulebook", report(), 3).collection[cardKey("salary", "rulebook")]!;
    expect(back.ceilingLabel).toBe("7%");
    expect(back.bestLabel).toBe("7%");
  });

  it("합의 없이 끝나면 최고 결과는 비어 있고, 원래 도감은 바뀌지 않는다", () => {
    const empty: Collection = {};
    const r = report({
      attempts: [{ attempt: 1, fromTurn: null, outcomeLabel: "합의 없음", outcomeLevel: null, agreed: false, goalMet: false, relationship: -1, turns: 10, score: 10 }],
    });
    const { collection } = addReport(empty, "noise", "rank", r);
    expect(collection[cardKey("noise", "rank")]!.bestLabel).toBeNull();
    expect(empty).toEqual({});
  });

  it("상대 혼잣말은 최근 3개까지만, 겹치지 않게", () => {
    const m = (innerFeeling: string, turn: number) => ({
      turn, kind: "missed" as const, kindLabel: "", quote: "", why: "", alternatives: [], innerFeeling,
    });
    let c: Collection = {};
    c = addReport(c, "salary", "rulebook", report({ moments: [m("가", 1), m("나", 2)] })).collection;
    c = addReport(c, "salary", "rulebook", report({ moments: [m("나", 1), m("다", 2), m("라", 3)] })).collection;
    expect(c[cardKey("salary", "rulebook")]!.innerLines).toEqual(["다", "라", "가"]);
  });

  it("저장소에서 읽은 값이 망가졌으면 그 카드만 버린다", () => {
    const good = addReport({}, "salary", "rulebook", report()).collection;
    const parsed = parseCollection({ ...good, "x:y": { scenarioId: "x" }, "a:b": null });
    expect(Object.keys(parsed)).toEqual([cardKey("salary", "rulebook")]);
    expect(parseCollection("망가짐")).toEqual({});
    expect(parseCollection([1, 2])).toEqual({});
  });
});
