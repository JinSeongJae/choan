import { describe, expect, it } from "vitest";
import { loadScenarios } from "../server/scenarios/loader";
import { ScenarioSchema } from "../server/scenarios/schema";
import { initState, runTurns } from "../server/engine/engine";
import { neutralJudgment } from "../server/engine/judgment";
import { resolveRules } from "../server/engine/rules";

describe("시나리오 데이터", () => {
  const all = loadScenarios();

  it("MVP 시나리오 3개가 스키마를 통과한다", () => {
    expect([...all.keys()].sort()).toEqual(["holiday", "noise", "salary"]);
  });

  it("상한이 결과 단계 범위를 넘으면 스키마가 거부한다", () => {
    const bad = structuredClone(all.get("salary")!);
    bad.hidden.ceiling = 99;
    expect(ScenarioSchema.safeParse(bad).success).toBe(false);
  });

  // 모든 시나리오·성격 조합에서, 양보 조건을 모두 채우고 체면을 살리면 상한까지 갈 수 있어야 한다.
  // (숨은 조건 공개 때 "~까지 가능했다"는 말이 거짓이 되지 않게)
  for (const s of all.values()) {
    for (const p of s.personalityOptions) {
      it(`${s.id} × ${p}: 모든 조건을 채우면 상한(${s.outcomeLadder[s.hidden.ceiling]})에 닿는다`, () => {
        const rules = resolveRules(s.rules, p);
        const judgments = s.hidden.triggers.map((t) => ({
          ...neutralJudgment(),
          triggersMet: [t.id],
          evidence: true,
          faceSaving: true,
        }));
        const res = runTurns(initState(s, s.outcomeLadder.length - 1), judgments, s, rules);
        expect(res.at(-1)!.state.offerLevel).toBe(s.hidden.ceiling);
      });
    }
  }
});
