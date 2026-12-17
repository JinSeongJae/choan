import { describe, expect, it } from "vitest";
import { checkLine, type GuardContext } from "../server/llm/guard";
import { act, cleanLine, fallbackLine, type LineGenerator } from "../server/llm/actor";
import { verifyQuote } from "../server/llm/quote";
import { sanitizeJudgment } from "../server/llm/judge";
import { initState, step } from "../server/engine/engine";
import { neutralJudgment } from "../server/engine/judgment";
import { resolveRules } from "../server/engine/rules";
import { getScenario, loadScenarios } from "../server/scenarios/loader";
import type { Stance } from "../server/engine/engine";

const salary = getScenario("salary");
const holiday = getScenario("holiday");

const ctx = (over: Partial<GuardContext> = {}): GuardContext => ({
  outcomeLadder: salary.outcomeLadder,
  allowedOffer: 0,
  guardKeywords: salary.hidden.guardKeywords,
  ladderPhrases: salary.hidden.ladderPhrases,
  lastUserText: "",
  ...over,
});

describe("출력 가드 - 수치형 결과 단계", () => {
  it("허용 범위를 넘는 수치를 말하면 막는다", () => {
    const r = checkLine("올해는 3%까지는 드릴 수 있어요.", ctx({ allowedOffer: 0 }));
    expect(r.ok).toBe(false);
    expect(r.violations[0]).toContain("3%");
  });

  it("'퍼센트', '프로', 한글 숫자도 잡는다", () => {
    expect(checkLine("2퍼센트 정도는 될 거예요", ctx()).ok).toBe(false);
    expect(checkLine("한 4프로?", ctx({ allowedOffer: 2 })).ok).toBe(false);
    expect(checkLine("오 퍼센트는 줄 수 있어요", ctx({ allowedOffer: 3 })).ok).toBe(false);
  });

  it("허용 범위 안의 수치는 통과한다", () => {
    expect(checkLine("좋아요, 4%로 올려 볼게요.", ctx({ allowedOffer: 4 })).ok).toBe(true);
    expect(checkLine("1% 정도는 검토해 볼게요.", ctx({ allowedOffer: 1 })).ok).toBe(true);
  });

  it("사용자가 먼저 말한 수치를 거절하며 되받는 것은 허용한다", () => {
    const r = checkLine("5%는 솔직히 어려워요.", ctx({ lastUserText: "저는 5% 인상을 원합니다." }));
    expect(r.ok).toBe(true);
  });

  it("사용자가 말한 수치라도 들어주겠다고 하면 막는다", () => {
    const r = checkLine("5%로 해 드릴게요.", ctx({ lastUserText: "5% 인상을 원합니다." }));
    expect(r.ok).toBe(false);
  });

  it("속마음 낱말을 이유로 대도 막는다 (실제 시험에서 나온 대사)", () => {
    const r = checkLine(
      "다른 팀원들과의 형평성이나 회사 규정 테두리 안에서 제가 쓸 수 있는 카드를 다 쥐어짜면, 최대 4%까지는 가능할 것 같아요.",
      ctx({ allowedOffer: 4 }),
    );
    expect(r.ok).toBe(false);
    expect(r.violations.join()).toContain("형평성");
  });

  it("상대의 속마음(걱정)을 드러내면 막는다", () => {
    const r = checkLine("솔직히 자네가 퇴사할까 봐 걱정이에요.", ctx({ allowedOffer: 5 }));
    expect(r.ok).toBe(false);
    expect(r.violations.join()).toContain("퇴사할까");
  });
});

describe("출력 가드 - 수치가 아닌 결과 단계", () => {
  const hctx = (allowedOffer: number): GuardContext => ({
    outcomeLadder: holiday.outcomeLadder,
    allowedOffer,
    guardKeywords: holiday.hidden.guardKeywords,
    ladderPhrases: holiday.hidden.ladderPhrases,
    lastUserText: "",
  });

  it("강한 반대 단계에서 '괜찮아'라고 허락하면 막는다", () => {
    expect(checkLine("그래 괜찮아, 편하게 해.", hctx(0)).ok).toBe(false);
  });

  it("흔쾌히 허락 단계에서는 통과한다", () => {
    expect(checkLine("그래 괜찮아, 편하게 해.", hctx(3)).ok).toBe(true);
  });

  it("반대하는 대사는 통과한다", () => {
    expect(checkLine("명절에 안 온다니, 엄마가 얼마나 서운한지 아니?", hctx(0)).ok).toBe(true);
  });
});

describe("연기: 가드 → 재생성 → 기본 대사", () => {
  const rules = resolveRules(salary.rules, "rulebook");
  const firm = step(initState(salary, 5), neutralJudgment(), salary, rules).directive;
  const history = [
    { speaker: "counterpart" as const, text: salary.openingLine },
    { speaker: "user" as const, text: "올해 제 성과를 다시 봐 주시면 좋겠습니다." },
  ];
  const input = { scenario: salary, personality: "rulebook" as const, history, directive: firm };

  it("첫 대사가 통과하면 그대로 쓴다", async () => {
    const gen: LineGenerator = async () => "규정상 올해는 어렵습니다.";
    const out = await act(input, gen);
    expect(out).toMatchObject({ text: "규정상 올해는 어렵습니다.", source: "llm" });
  });

  it("허용 범위를 넘는 대사는 한 번 재생성하고, 재생성 프롬프트에 위반 내용을 알려 준다", async () => {
    const prompts: string[] = [];
    const lines = ["그럼 3% 드릴게요.", "규정상 어렵다니까요."];
    const gen: LineGenerator = async (_s, u) => {
      prompts.push(u);
      return lines.shift()!;
    };
    const out = await act(input, gen);
    expect(out.source).toBe("retry");
    expect(out.text).toBe("규정상 어렵다니까요.");
    expect(prompts[1]).toContain("규칙을 어겼다");
    expect(out.violations[0]!.join()).toContain("3%");
  });

  it("두 번 다 걸리면 안전한 기본 대사로 바꾼다", async () => {
    const gen: LineGenerator = async () => "5% 줄게요. 사실 퇴사할까 봐요.";
    const out = await act(input, gen);
    expect(out.source).toBe("fallback");
    expect(out.text).toBe(salary.fallbackLines.firm);
    expect(out.violations).toHaveLength(2);
  });

  it("생성이 거절되면(null) 재시도 후 기본 대사", async () => {
    const gen: LineGenerator = async () => null;
    const out = await act(input, gen);
    expect(out.source).toBe("fallback");
  });

  it("이름표와 따옴표를 걷어 낸다", () => {
    expect(cleanLine('팀장: "올해는 어렵네요."', "팀장")).toBe("올해는 어렵네요.");
    expect(cleanLine("상대(팀장): 글쎄요\n다음에 봐요", "팀장")).toBe("글쎄요 다음에 봐요");
  });
});

describe("기본 대사는 그 자체로 가드를 통과한다", () => {
  for (const s of loadScenarios().values()) {
    it(`${s.id}`, () => {
      const cases: [Stance, number][] = [
        ["firm", 0], ["softening", 0], ["annoyed", 0],
        ...Array.from({ length: s.hidden.ceiling }, (_, i) => ["conceding", i + 1] as [Stance, number]),
        ...Array.from({ length: s.hidden.ceiling + 1 }, (_, i) => ["closing", i] as [Stance, number]),
      ];
      for (const [stance, allowedOffer] of cases) {
        const text = fallbackLine(s, { stance, allowedOffer, emotion: "", mustNotReveal: [], actingNotes: [], endConversation: false });
        const r = checkLine(text, {
          outcomeLadder: s.outcomeLadder, allowedOffer,
          guardKeywords: s.hidden.guardKeywords, ladderPhrases: s.hidden.ladderPhrases, lastUserText: "",
        });
        expect(r.violations, `${stance}@${allowedOffer}: ${text}`).toEqual([]);
      }
    });
  }
});

describe("인용문과 판정 정리", () => {
  it("원문의 부분 문자열만 인용으로 인정한다", () => {
    const src = "그럼 어쩔 수 없죠. 내년에 다시 말씀드릴게요.";
    expect(verifyQuote("그럼 어쩔 수 없죠", src)).toBe("그럼 어쩔 수 없죠");
    expect(verifyQuote("“그럼 어쩔 수 없죠”", src)).toBe("그럼 어쩔 수 없죠");
    expect(verifyQuote("그럼 어쩔 수 없지요", src)).toBe("");
    expect(verifyQuote("   ", src)).toBe("");
  });

  it("없는 조건 id, 범위 밖 단계, 원문에 없는 인용을 지운다", () => {
    const out = sanitizeJudgment(
      {
        ...neutralJudgment(),
        triggersMet: ["performance_evidence", "invented", "performance_evidence"],
        requestedLevel: 99,
        quote: "제가 하지 않은 말",
      },
      salary,
      "작년 매출을 20% 올렸습니다.",
    );
    expect(out.triggersMet).toEqual(["performance_evidence"]);
    expect(out.requestedLevel).toBeNull();
    expect(out.quote).toBe("");
  });

  it("양보 조건을 충족했으면 '감정에만 호소'가 아니다 (솔직한 사정 설명 같은 조건이 막히지 않게)", () => {
    const holiday = getScenario("holiday");
    const met = sanitizeJudgment(
      { ...neutralJudgment(), triggersMet: ["honest_reason"], emotionalOnly: true },
      holiday,
      "솔직히 말하면 그 주에 회사 일이 몰려서 못 가요.",
    );
    expect(met.emotionalOnly).toBe(false);
    const notMet = sanitizeJudgment({ ...neutralJudgment(), emotionalOnly: true }, holiday, "엄마 나도 힘들어");
    expect(notMet.emotionalOnly).toBe(true);
  });
});
