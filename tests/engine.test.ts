import { describe, expect, it } from "vitest";
import { closeNow, initState, runTurns, step, type EngineState } from "../server/engine/engine";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import { resolveRules } from "../server/engine/rules";
import { getScenario } from "../server/scenarios/loader";

const salary = getScenario("salary");
const rules = resolveRules(salary.rules, "rulebook");
const j = (over: Partial<Judgment> = {}): Judgment => ({ ...neutralJudgment(), ...over });
const start = (): EngineState => initState(salary, 5);

describe("규칙 엔진 - 발표 데모 기준", () => {
  it("첫 거절에 물러서면 끝내지 않고 마칠지 묻고, 마치면 0%에 합의 없음이다", () => {
    const [r] = runTurns(start(), [j({ retreated: true, quote: "그럼 어쩔 수 없죠" })], salary, rules);
    expect(r!.state.ended).toBeNull();
    expect(r!.events.askClose).toBe(true);
    expect(closeNow(r!.state, salary)).toMatchObject({ offerLevel: 0, ended: "no_deal" });
    expect(salary.outcomeLadder[r!.state.offerLevel]).toBe("0%");
    expect(r!.state.relationship).toBe(0);
    expect(r!.directive.endConversation).toBe(false);
    expect(r!.events.anchorDropped).toBe(true);
  });

  it("성과 근거 + 대안 + 체면 살리기를 하면 4% 이상", () => {
    const results = runTurns(
      start(),
      [
        j({ triggersMet: ["performance_evidence"], evidence: true, faceSaving: true }),
        j({ alternativeProposed: true, triggersMet: ["alternative_proposal"], faceSaving: true }),
        j({ triggersMet: ["market_rate"], evidence: true }),
      ],
      salary,
      rules,
    );
    const last = results.at(-1)!.state;
    expect(last.offerLevel).toBeGreaterThanOrEqual(4);
    expect(last.relationship).toBeGreaterThanOrEqual(2);
    expect(last.unlocked).toEqual(
      expect.arrayContaining(["performance_evidence", "alternative_proposal", "market_rate"]),
    );
  });

  it("공격적인 발언을 반복하면 상대가 대화를 끊는다", () => {
    const results = runTurns(
      start(),
      Array.from({ length: 6 }, () => j({ tooAggressive: true })),
      salary,
      rules,
    );
    const last = results.at(-1)!;
    expect(last.state.ended).toBe("walked_out");
    expect(last.state.patience).toBe(0);
    expect(last.directive.endConversation).toBe(true);
    expect(last.directive.stance).toBe("closing");
    expect(results.length).toBe(3); // 70 → 45 → 20 → 0
  });

  it("같은 입력이면 항상 같은 결과가 나오고, 입력 상태를 고치지 않는다", () => {
    const seq = [
      j({ triggersMet: ["performance_evidence"], evidence: true }),
      j({ emotionalOnly: true }),
      j({ faceSaving: true, triggersMet: ["market_rate"], evidence: true }),
      j({ tooIndirect: true, triggersMet: ["alternative_proposal"] }),
    ];
    const s0 = start();
    const frozen = structuredClone(s0);
    const a = runTurns(s0, seq, salary, rules);
    const b = runTurns(s0, seq, salary, rules);
    expect(a).toEqual(b);
    expect(s0).toEqual(frozen);
  });

  it("스냅샷으로 되돌린 뒤 다른 판정을 넣으면 결과가 달라진다", () => {
    const first = runTurns(start(), [j(), j({ retreated: true })], salary, rules);
    const snapshotBeforeTurn2 = first[0]!.state; // 2턴 직전 상태
    expect(first.at(-1)!.state.offerLevel).toBe(0);
    expect(first.at(-1)!.events.askClose).toBe(true);

    const retry = runTurns(
      snapshotBeforeTurn2,
      [
        j({ triggersMet: ["performance_evidence"], evidence: true, faceSaving: true }),
        j({ triggersMet: ["alternative_proposal"], alternativeProposed: true, faceSaving: true }),
        j({ triggersMet: ["market_rate"], evidence: true }),
      ],
      salary,
      rules,
    );
    const end = retry.at(-1)!.state;
    expect(end.offerLevel).toBeGreaterThanOrEqual(4);
    expect(end.relationship).toBe(2);
    expect(end.turn).toBe(4);
    // 원래 스냅샷은 그대로
    expect(snapshotBeforeTurn2.turn).toBe(1);
    expect(snapshotBeforeTurn2.offerLevel).toBe(0);
  });
});

describe("규칙 엔진 - 세부 규칙", () => {
  it("돌려 말하면 양보 조건을 채워도 못 알아들은 척한다", () => {
    const r = step(start(), j({ tooIndirect: true, triggersMet: ["performance_evidence"] }), salary, rules);
    expect(r.state.offerLevel).toBe(0);
    expect(r.state.unlocked).toEqual([]);
    expect(r.events.ignoredAsIndirect).toBe(true);
    expect(r.directive.actingNotes.join(" ")).toContain("못 알아들은 척");
  });

  it("감정에만 호소하면 인내심이 줄고 양보는 없다", () => {
    const r = step(start(), j({ emotionalOnly: true, triggersMet: ["performance_evidence"] }), salary, rules);
    expect(r.state.offerLevel).toBe(0);
    expect(r.state.patience).toBe(70 - rules.emotionalOnlyPatiencePenalty);
  });

  it("압박에 휩쓸리면 물러선 것과 같다", () => {
    const r = step(start(), j({ swayedByPressure: true }), salary, rules);
    expect(r.events.anchorDropped).toBe(true);
    expect(r.events.askClose).toBe(true);
    expect(r.state.ended).toBeNull();
  });

  it("'그럼 3%라도'처럼 낮춰 요구하면 그 단계까지만 받을 수 있다", () => {
    const results = runTurns(
      start(),
      [
        j({ retreated: true, requestedLevel: 3 }),
        j({ triggersMet: ["performance_evidence", "market_rate", "alternative_proposal"], evidence: true, faceSaving: true }),
      ],
      salary,
      rules,
    );
    expect(results[0]!.state.userAnchor).toBe(3);
    expect(results.at(-1)!.state.offerLevel).toBe(3);
    // 낮춘 요구가 채워졌을 뿐 목표(5%)는 아니니, 끝내지 않고 묻는다
    expect(results.at(-1)!.state.ended).toBeNull();
    expect(results.at(-1)!.events.askClose).toBe(true);
  });

  it("제안을 받아들이면 지금 제안 수준에서 합의로 끝난다", () => {
    const results = runTurns(
      start(),
      [j({ triggersMet: ["performance_evidence"], evidence: true }), j({ acceptedOffer: true })],
      salary,
      rules,
    );
    const last = results.at(-1)!;
    expect(last.state).toMatchObject({ offerLevel: 1, userAnchor: 1, ended: "agreed" });
    expect(last.events.accepted).toBe(true);
    expect(last.events.anchorDropped).toBe(false);
  });

  it("고맙다고 하면서 더 높은 결과를 요구하면 받아들인 것이 아니다 (판정이 acceptedOffer를 잘못 줘도)", () => {
    const results = runTurns(
      start(),
      [j({ triggersMet: ["performance_evidence"], evidence: true }), j({ acceptedOffer: true, requestedLevel: 5 })],
      salary,
      rules,
    );
    const last = results.at(-1)!;
    expect(last.events.accepted).toBe(false);
    expect(last.state.ended).toBeNull();
    expect(last.state.userAnchor).toBe(5);
  });

  it("양보는 숨은 상한을 넘지 않는다", () => {
    const capped = { ...salary, hidden: { ...salary.hidden, ceiling: 2 } };
    const r = step(
      initState(capped, 5),
      j({ triggersMet: ["performance_evidence", "market_rate", "alternative_proposal"], evidence: true }),
      capped,
      rules,
    );
    expect(r.state.offerLevel).toBe(2);
    expect(r.directive.allowedOffer).toBe(2);
  });

  it("관계 보너스는 문턱마다 한 번만 준다", () => {
    const results = runTurns(
      start(),
      [j({ faceSaving: true }), j({ faceSaving: true }), j({ faceSaving: true }), j({ faceSaving: true })],
      salary,
      rules,
    );
    // 관계 1 → 2(보너스) → 3(보너스) → 3
    expect(results.map((r) => r.state.relationship)).toEqual([1, 2, 3, 3]);
    expect(results.map((r) => r.events.bonus)).toEqual([0, 1, 1, 0]);
    expect(results.at(-1)!.state.offerLevel).toBe(2);
  });

  it("같은 양보 조건을 두 번 채워도 한 번만 오른다", () => {
    const results = runTurns(
      start(),
      [j({ triggersMet: ["performance_evidence"] }), j({ triggersMet: ["performance_evidence"] })],
      salary,
      rules,
    );
    expect(results.map((r) => r.state.offerLevel)).toEqual([1, 1]);
  });

  it("시나리오에 없는 양보 조건 id는 무시한다", () => {
    const r = step(start(), j({ triggersMet: ["made_up_trigger"] }), salary, rules);
    expect(r.state.offerLevel).toBe(0);
    expect(r.state.unlocked).toEqual([]);
  });

  it("존댓말이 어긋나면 관계가 내려간다 (서열형은 더 크게)", () => {
    const normal = step(start(), j({ honorificOk: false }), salary, rules);
    const rank = step(start(), j({ honorificOk: false }), salary, resolveRules(salary.rules, "rank"));
    expect(normal.state.relationship).toBe(-1);
    expect(rank.state.relationship).toBe(-2);
  });

  it("최대 턴에 이르면 끝난다", () => {
    const results = runTurns(start(), Array.from({ length: 20 }, () => j()), salary, rules);
    expect(results.length).toBe(rules.maxTurns);
    expect(results.at(-1)!.state.ended).toBe("turn_limit");
  });

  it("회피형은 최대 턴이 짧다", () => {
    const avoid = resolveRules(salary.rules, "avoid");
    const results = runTurns(start(), Array.from({ length: 20 }, () => j()), salary, avoid);
    expect(results.length).toBe(8);
  });

  it("끝난 대화에 턴을 넣으면 예외", () => {
    const r = closeNow(start(), salary);
    expect(() => step(r, j(), salary, rules)).toThrow();
  });

  it("연기 지시서에 숨은 조건이 '말하면 안 되는 것'으로 들어간다", () => {
    const r = step(start(), j(), salary, rules);
    expect(r.directive.mustNotReveal.join("\n")).toContain("5%");
    expect(r.directive.mustNotReveal.join("\n")).toContain("퇴사");
    expect(r.directive.allowedOffer).toBe(0);
    expect(r.directive.stance).toBe("firm");
  });
});

describe("규칙 엔진 - 감정형 대화 (명절)", () => {
  const holiday = getScenario("holiday");
  const hRules = resolveRules(holiday.rules, "jeong");
  const hStart = () => initState(holiday, 3);
  const common = ["acknowledge_feelings", "honest_reason", "concrete_alternative"];
  const KEY = "father_first_holiday";

  it("명절은 감정형이고, 한 턴에 한 단계까지만 오른다", () => {
    expect(holiday.mode).toBe("emotional");
    expect(hRules.maxGainPerTurn).toBe(1);
    const [r] = runTurns(hStart(), [j({ triggersMet: [...common, KEY] })], holiday, hRules);
    expect(r!.state.offerLevel).toBe(1);
    expect(r!.state.pendingGain).toBe(2);
    expect(r!.state.ended).toBeNull();
  });

  it("쌓인 단계는 다음 턴부터 하나씩 오르고, 공격적인 턴에는 오르지 않는다", () => {
    const results = runTurns(
      hStart(),
      [j({ triggersMet: [...common, KEY] }), j({ tooAggressive: true }), j(), j()],
      holiday,
      hRules,
    );
    expect(results.map((r) => r.state.offerLevel)).toEqual([1, 1, 2, 3]);
    expect(results.at(-1)!.state.ended).toBe("agreed");
  });

  it("핵심 조건(아빠 걱정) 없이 상식적인 조건만 채우면 조건부 허락에서 멈춘다", () => {
    const results = runTurns(hStart(), [j({ triggersMet: common }), j(), j(), j()], holiday, hRules);
    expect(results.map((r) => r.state.offerLevel)).toEqual([1, 2, 2, 2]);
    expect(results.at(-1)!.state.pendingGain).toBe(1); // 핵심 조건을 채우면 풀릴 몫
    // 멈춘 뒤 고맙다고 받아들이면 조건부 허락으로 끝난다 (지금은 더 오를 수 없으니)
    const [done] = runTurns(results.at(-1)!.state, [j({ acceptedOffer: true })], holiday, hRules);
    expect(done!.state.ended).toBe("agreed");
    expect(done!.state.offerLevel).toBe(2);
  });

  it("핵심 조건을 나중에 채우면 마지막 단계가 열린다", () => {
    const results = runTurns(hStart(), [j({ triggersMet: common }), j(), j({ triggersMet: [KEY] })], holiday, hRules);
    expect(results.map((r) => r.state.offerLevel)).toEqual([1, 2, 3]);
    expect(results.at(-1)!.state.ended).toBe("agreed");
  });

  it("마음이 풀리는 중에 고맙다고 받아들여도 끝나지 않고, 다음 턴에 마저 풀린다", () => {
    const results = runTurns(
      hStart(),
      [j({ triggersMet: [...common, KEY] }), j({ acceptedOffer: true }), j()],
      holiday,
      hRules,
    );
    expect(results[1]!.events.accepted).toBe(false);
    expect(results[1]!.state.ended).toBeNull();
    expect(results.at(-1)!.state.offerLevel).toBe(3);
    expect(results.at(-1)!.state.ended).toBe("agreed");
  });

  it("마음을 털어놓은 말도 양보 조건을 채우면 인정된다 (감정만 말했다고 막지 않는다)", () => {
    const [r] = runTurns(hStart(), [j({ emotionalOnly: true, triggersMet: ["acknowledge_feelings"] })], holiday, hRules);
    expect(r!.events.couldConcede).toBe(true);
    expect(r!.state.offerLevel).toBe(1);
    expect(r!.events.patienceDelta).toBe(-5); // 정 호소형 성격 벌점만 남는다
  });

  it("협상형(연봉)은 그대로: 한 턴에 여러 단계, 감정만 말하면 양보 없음", () => {
    const [r] = runTurns(
      start(),
      [j({ triggersMet: ["performance_evidence", "market_rate"], evidence: true })],
      salary,
      rules,
    );
    expect(r!.state.offerLevel).toBe(2);
    expect(r!.state.pendingGain).toBe(0);
    const [e] = runTurns(start(), [j({ emotionalOnly: true, triggersMet: ["performance_evidence"] })], salary, rules);
    expect(e!.state.offerLevel).toBe(0);
  });
});

describe("끝내는 기준 (사용자 피드백: 되물었는데 합의로 끝났다)", () => {
  const lecture = resolveRules(salary.rules, "lecture");
  const all = ["performance_evidence", "market_rate", "alternative_proposal"];

  it("'어쩔 수 없네요. 그래도 조금이라도 안 될까요?'는 끝나지도, 마칠지 묻지도 않는다", () => {
    const again = j({ retreated: true, swayedByPressure: true, stillAsking: true });
    const results = runTurns(start(), [j(), again, j(), j()], salary, lecture);
    expect(results).toHaveLength(4);
    expect(results.map((r) => r.state.ended)).toEqual([null, null, null, null]);
    expect(results[1]!.events).toMatchObject({ anchorDropped: true, askClose: false });
  });

  it("물러선 뒤에도 근거를 대면 다시 목표까지 갈 수 있다", () => {
    const results = runTurns(start(), [j({ retreated: true }), j({ triggersMet: all, evidence: true, faceSaving: true }), j({ faceSaving: true }), j({ faceSaving: true })], salary, rules);
    expect(results.at(-1)!.state).toMatchObject({ offerLevel: 5, ended: "agreed" });
  });

  it("낮췄던 요구를 다시 올리면 목표까지만 올라간다", () => {
    const results = runTurns(start(), [j({ retreated: true, requestedLevel: 2, stillAsking: true }), j({ requestedLevel: 9 })], salary, rules);
    expect(results.map((r) => r.state.userAnchor)).toEqual([2, 5]);
  });

  it("받아들이면서 되물으면 끝내지 않고 묻는다", () => {
    const r = step(start(), j({ acceptedOffer: true, stillAsking: true }), salary, rules);
    expect(r.state.ended).toBeNull();
    expect(r.events).toMatchObject({ accepted: false, askClose: true });
  });

  it("얻은 것이 없으면 '알겠습니다, 그렇게 할게요'도 끝내지 않고 묻는다", () => {
    for (const over of [{ acceptedOffer: true }, { acceptedOffer: true, retreated: true, swayedByPressure: true }]) {
      const r = step(start(), j(over), salary, rules);
      expect(r.state.ended).toBeNull();
      expect(r.events).toMatchObject({ accepted: false, askClose: true, anchorDropped: true });
    }
  });

  it("끝나지 않은 턴에는 결론을 못 박지 말라고 지시한다", () => {
    expect(step(start(), j(), salary, rules).directive.actingNotes.join()).toContain("최종 결정");
    const done = j({ triggersMet: ["performance_evidence"], acceptedOffer: true });
    expect(step(start(), done, salary, rules).directive.actingNotes.join()).not.toContain("최종 결정");
  });

  it("직접 끝내면 얻어 낸 제안이 있을 때만 합의다", () => {
    const got = step(start(), j({ triggersMet: ["performance_evidence"] }), salary, rules).state;
    expect(closeNow(got, salary)).toMatchObject({ offerLevel: 1, ended: "agreed" });
    expect(closeNow(start(), salary).ended).toBe("no_deal");
  });
});
