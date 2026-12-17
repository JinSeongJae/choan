import { describe, expect, it } from "vitest";
import { loadScenarios } from "../server/scenarios/loader";
import { ScenarioSchema } from "../server/scenarios/schema";
import { initState, runTurns } from "../server/engine/engine";
import { neutralJudgment } from "../server/engine/judgment";
import { resolveRules } from "../server/engine/rules";

describe("시나리오 데이터", () => {
  const all = loadScenarios();

  it("기본 3개 + 깰수록 열리는 4개가 스키마를 통과한다", () => {
    expect([...all.keys()].sort()).toEqual(["holiday", "jeonse", "loan", "noise", "resign", "salary", "wedding"]);
    const locked = [...all.values()].filter((s) => s.unlockOrder !== undefined).map((s) => [s.id, s.unlockOrder]);
    expect(locked.sort((a, b) => (a[1] as number) - (b[1] as number))).toEqual([
      ["resign", 1],
      ["loan", 2],
      ["jeonse", 3],
      ["wedding", 4],
    ]);
  });

  for (const id of ["resign", "loan", "jeonse", "wedding"]) {
    it(`${id}: 1단계(상한까지)와 연습 모드가 있고, 숨은 조건 문구가 첫 대사·상황 설명에 없다`, () => {
      const s = all.get(id)!;
      expect(s.goalOptions.find((g) => g.stage === 1)!.target).toBe(s.hidden.ceiling);
      expect(s.goalOptions.filter((g) => g.stage === undefined)).toHaveLength(1);
      for (const k of s.hidden.guardKeywords) {
        expect(s.openingLine).not.toContain(k);
        expect(s.situation).not.toContain(k);
      }
    });
  }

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
