import { describe, expect, it } from "vitest";
import { costUsd, describeUsage, emptyUsage, recordUsage, withUsage } from "../server/llm/usage";

const t = (i: number, o: number, th = 0) => ({ inputTokens: i, outputTokens: o, thinkingTokens: th });

describe("AI 비용 측정", () => {
  it("세션 안의 호출만 그 세션에 더하고, 용도별로도 나눠 센다", async () => {
    const a = emptyUsage();
    const b = emptyUsage();
    recordUsage("judge", t(999, 999)); // 세션 밖: 무시
    await Promise.all([
      withUsage(a, async () => {
        recordUsage("judge", t(100, 20));
        await new Promise((r) => setTimeout(r, 5));
        recordUsage("actor", t(200, 30, 10));
      }),
      withUsage(b, async () => {
        recordUsage("feedback", t(1000, 500));
      }),
    ]);
    expect(a).toMatchObject({ calls: 2, inputTokens: 300, outputTokens: 50, thinkingTokens: 10 });
    expect(a.byPurpose.judge).toEqual({ calls: 1, inputTokens: 100, outputTokens: 20, thinkingTokens: 0 });
    expect(a.byPurpose.actor?.calls).toBe(1);
    expect(b).toMatchObject({ calls: 1, inputTokens: 1000, outputTokens: 500 });
  });

  it("100만 토큰당 단가로 비용을 계산한다", () => {
    const u = { ...emptyUsage(), inputTokens: 1_000_000, outputTokens: 1_000_000 };
    expect(costUsd(u, { input: 1.5, output: 7.5 })).toBeCloseTo(9);
    expect(describeUsage({ ...emptyUsage(), calls: 1 })).toContain("호출 1번");
  });
});
