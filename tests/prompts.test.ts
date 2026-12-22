import { describe, expect, it } from "vitest";
import { actorSystemPrompt } from "../server/llm/prompts";
import { getScenario } from "../server/scenarios/loader";

describe("연기 프롬프트 - 대화 종류", () => {
  it("감정형(명절)은 협상하지 말라는 지시와 버티는 방식을 넣는다", () => {
    const p = actorSystemPrompt(getScenario("holiday"), "jeong");
    expect(p).toContain("이 대화는 협상이 아니다");
    expect(p).toContain("이유를 캐묻는다");
    expect(p).toContain("낚싯대");
  });

  it("협상형(연봉)에는 넣지 않는다", () => {
    const p = actorSystemPrompt(getScenario("salary"), "rulebook");
    expect(p).not.toContain("이 대화는 협상이 아니다");
    expect(p).not.toContain("[단서]");
  });
});
