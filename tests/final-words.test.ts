import { describe, expect, it } from "vitest";
import { checkLine } from "../server/llm/guard";

const ctx = { outcomeLadder: ["0%", "3%", "5%"], allowedOffer: 1, guardKeywords: [], ladderPhrases: {}, lastUserText: "" };

describe("대화가 이어지는데 결론을 못 박는 말", () => {
  it("끝나지 않은 턴에는 막고, 끝나는 턴에는 허용한다", () => {
    for (const line of ["3%로 최종 결정했어요.", "이게 최종 제안이에요.", "이야기는 여기까지 하죠."]) {
      expect(checkLine(line, ctx).ok, line).toBe(false);
      expect(checkLine(line, { ...ctx, ending: true }).ok, line).toBe(true);
    }
  });
  it("누가 정하는지 말하는 것은 괜찮다", () => {
    expect(checkLine("최종 결정은 위에서 해요.", ctx).ok).toBe(true);
    expect(checkLine("저한테 최종 결정권이 없어요.", ctx).ok).toBe(true);
  });
});
