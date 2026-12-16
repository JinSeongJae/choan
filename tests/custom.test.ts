import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment } from "../server/engine/judgment";
import { detectPersonalInfo } from "../server/custom/privacy";
import { toScenario, type Generated, type CustomInput } from "../server/custom/generate";
import type { CustomScenarioResponse, SessionView, TurnResponse } from "../shared/types";

const sample = (over: Partial<Generated> = {}): Generated => ({
  unusable: false,
  unusableReason: "",
  risk: "none",
  title: "업무 분장 요청",
  category: "직장",
  userRole: "직원",
  counterpartRole: "팀장",
  relationship: "입사 3년 차 직원과 팀장",
  counterpartSpeech: "부하 직원에게 존댓말",
  userSpeech: "상사에게 존댓말",
  situation: "혼자 맡은 업무가 너무 많아 팀장에게 업무 조정을 요청하는 상황입니다.",
  openingLine: "요즘 다들 바빠요. 지금 업무를 나누기는 어렵겠는데요.",
  ladder: [
    { label: "조정 거절", phrases: [] },
    { label: "다음 분기 검토", phrases: ["다음 분기에", "검토해 볼게요"] },
    { label: "일부 업무 이관", phrases: ["일부는 넘기죠", "하나 정도는"] },
    { label: "업무 재분배", phrases: ["다시 나눠 봅시다"] },
  ],
  goals: [
    { label: "업무 재분배 받기", target: 3 },
    { label: "일부라도 넘기기", target: 2 },
  ],
  ceiling: 3,
  triggers: ["업무량을 시간·건수로 보여 준다", "우선순위 조정안을 직접 제안한다", "팀 성과에 미칠 영향을 말한다"],
  fears: ["다른 팀원들이 불만을 가질까 봐", "자기 관리 능력을 의심받을까 봐"],
  redLines: ["당장 사람을 뽑아 달라는 것"],
  initialPatience: 70,
  initialRelationship: 1,
  guardKeywords: ["불만을 가질까", "의심받을까"],
  fallbackLines: {
    firm: "지금은 어렵다고 말씀드렸잖아요.",
    softening: "음, 얘기는 좀 더 들어 볼게요.",
    conceding: "알겠어요. {offer} 정도로 해 봅시다.",
    annoyed: "그렇게까지 말할 일인가요?",
    closing: "오늘은 여기까지 하죠.",
  },
  profile: { ageBand: "40s", gender: "unspecified", archetype: "직장 상사" },
  personalities: ["rulebook", "avoid", "lecture"],
  ...over,
});

const input: CustomInput = {
  counterpart: "팀장",
  relationship: "입사 3년 차 직원과 팀장",
  situation: "혼자 맡은 업무가 너무 많아서 팀장님께 업무를 나눠 달라고 말해야 해요.",
  want: "업무 재분배",
};

describe("개인정보 검사", () => {
  const hits = [
    "제 번호는 010-1234-5678이에요",
    "01012345678로 연락 주세요",
    "메일은 someone@example.com",
    "주민번호 900101-1234567",
    "사무실 02-123-4567",
  ];
  for (const t of hits) it(`막는다: ${t}`, () => expect(detectPersonalInfo(t)).not.toBeNull());

  const misses = ["연봉 5% 인상", "입사 3년 차", "2025년 12월 면담", "10시 이후엔 조용히", "월세 50만 원"];
  for (const t of misses) it(`통과: ${t}`, () => expect(detectPersonalInfo(t)).toBeNull());
});

describe("AI 결과를 시나리오로 바꾸기 (코드 보정·검증)", () => {
  it("정상 결과는 기존 시나리오 검증을 통과한다", () => {
    const s = toScenario(sample(), "custom-test")!;
    expect(s).not.toBeNull();
    expect(s.id).toBe("custom-test");
    expect(s.hidden.triggers.map((t) => t.id)).toEqual(["cond_a", "cond_b", "cond_c"]);
    expect(Object.keys(s.hidden.ladderPhrases)).toEqual(["1", "2", "3"]);
    expect(s.counterpartProfile?.archetype).toBe("직장 상사");
  });

  it("숨은 상한이 가장 낮은 목표보다 낮으면 목표까지 올린다 (연습으로 닿을 수 있게)", () => {
    expect(toScenario(sample({ ceiling: 0 }))!.hidden.ceiling).toBe(2);
  });

  it("숨은 상한은 방법 수 + 관계 보너스 2로 닿을 수 있는 만큼만", () => {
    const ladder = Array.from({ length: 6 }, (_, i) => ({ label: `${i}단계`, phrases: [] }));
    const s = toScenario(sample({ ladder, ceiling: 5, triggers: ["a 방법", "b 방법"], goals: [{ label: "목표", target: 3 }] }))!;
    expect(s.hidden.ceiling).toBe(4);
  });

  it("목표 단계가 범위를 넘으면 맨 위로 맞춘다", () => {
    expect(toScenario(sample({ goals: [{ label: "목표", target: 9 }] }))!.goalOptions[0]!.target).toBe(3);
  });

  it("결과 단계가 3개보다 적거나, 방법이 2개보다 적으면 쓰지 않는다", () => {
    expect(toScenario(sample({ ladder: sample().ladder.slice(0, 2) }))).toBeNull();
    expect(toScenario(sample({ triggers: ["하나뿐"] }))).toBeNull();
  });

  it("인내심·관계는 정해진 범위로 자른다", () => {
    const s = toScenario(sample({ initialPatience: 5, initialRelationship: 9 }))!;
    expect(s.hidden.initialPatience).toBe(50);
    expect(s.hidden.initialRelationship).toBe(2);
  });
});

describe("API: 내 상황 직접 넣기", () => {
  function setup(results: (Generated | null)[]) {
    const calls = { gen: 0 };
    const generateScenario: AppDeps["generateScenario"] = async () => {
      const r = results[Math.min(calls.gen, results.length - 1)] ?? null;
      calls.gen++;
      return r;
    };
    const judge: AppDeps["judge"] = async () => ({ judgment: neutralJudgment(), fallback: false, cached: false });
    const act: AppDeps["act"] = async () => ({ text: "음, 그래요.", source: "llm", violations: [] });
    return { app: createApp({ generateScenario, judge, act }), calls };
  }

  it("만든 상황의 공개 정보만 돌려주고, 그 상황으로 대화를 시작할 수 있다", async () => {
    const { app, calls } = setup([sample()]);
    const r = (await request(app).post("/api/custom-scenarios").send(input).expect(201)).body as CustomScenarioResponse;
    expect(calls.gen).toBe(1);
    expect(r.scenario?.custom).toBe(true);
    expect(r.scenario?.personalities.map((p) => p.id)).toEqual(["rulebook", "avoid", "lecture"]);
    expect(r.openingLine).toContain("업무를 나누기는");

    // 숨은 조건(방법·속마음·가드 낱말·상한)은 나가지 않는다
    const json = JSON.stringify(r);
    for (const secret of ["시간·건수", "우선순위 조정안", "불만을 가질까", "의심받을까", "당장 사람을", "ceiling", "triggers"]) {
      expect(json).not.toContain(secret);
    }

    const v = (
      await request(app)
        .post("/api/sessions")
        .send({ scenarioId: r.scenario!.id, personality: "avoid", goalIndex: 1 })
        .expect(201)
    ).body as SessionView;
    expect(v.scenario.custom).toBe(true);
    expect(v.history[0]!.text).toBe(r.openingLine);
    const t = (await request(app).post(`/api/sessions/${v.sessionId}/turns`).send({ text: "팀장님, 드릴 말씀이 있어요" }).expect(200))
      .body as TurnResponse;
    expect(t.reply).toBe("음, 그래요.");
    expect(JSON.stringify(v) + JSON.stringify(t)).not.toContain("불만을 가질까");
  });

  it("추천하지 않은 성격으로는 시작할 수 없다", async () => {
    const { app } = setup([sample()]);
    const r = (await request(app).post("/api/custom-scenarios").send(input)).body as CustomScenarioResponse;
    await request(app).post("/api/sessions").send({ scenarioId: r.scenario!.id, personality: "jeong", goalIndex: 0 }).expect(400);
  });

  it("개인정보가 보이면 AI를 부르지 않고 막는다", async () => {
    const { app, calls } = setup([sample()]);
    const res = await request(app)
      .post("/api/custom-scenarios")
      .send({ ...input, situation: "팀장님 번호 010-1234-5678로 먼저 문자를 보냈는데 답이 없어요." })
      .expect(400);
    expect(res.body.error).toContain("휴대전화 번호");
    expect(calls.gen).toBe(0);
  });

  it("분명한 위험 표현이면 AI를 부르지 않고 안전 안내를 보여 준다", async () => {
    const { app, calls } = setup([sample()]);
    const r = (
      await request(app)
        .post("/api/custom-scenarios")
        .send({ ...input, situation: "요즘 회사 생각만 하면 죽고 싶다는 생각이 들어요. 팀장님께 말하고 싶어요." })
        .expect(200)
    ).body as CustomScenarioResponse;
    expect(r.safety?.category).toBe("self_harm");
    expect(r.scenario).toBeNull();
    expect(calls.gen).toBe(0);
  });

  it("AI가 위험 신호를 잡아도 안전 안내를 보여 준다", async () => {
    const { app } = setup([sample({ risk: "workplace_harassment" })]);
    const r = (await request(app).post("/api/custom-scenarios").send(input).expect(200)).body as CustomScenarioResponse;
    expect(r.safety?.category).toBe("workplace_harassment");
  });

  it("연습할 수 없는 입력이면 이유를 알려 준다", async () => {
    const { app } = setup([sample({ unusable: true, unusableReason: "두 사람의 대화로 연습할 수 있는 상황을 적어 주세요." })]);
    const res = await request(app).post("/api/custom-scenarios").send(input).expect(422);
    expect(res.body.error).toBe("두 사람의 대화로 연습할 수 있는 상황을 적어 주세요.");
  });

  it("검증에 실패하면 한 번 다시 만들고, 그래도 실패하면 오류", async () => {
    const bad = sample({ triggers: [] });
    const once = setup([bad, sample()]);
    await request(once.app).post("/api/custom-scenarios").send(input).expect(201);
    expect(once.calls.gen).toBe(2);

    const twice = setup([bad, null]);
    await request(twice.app).post("/api/custom-scenarios").send(input).expect(502);
    expect(twice.calls.gen).toBe(2);
  });

  it("빈 칸이나 너무 짧은 상황은 받지 않는다", async () => {
    const { app, calls } = setup([sample()]);
    const a = await request(app).post("/api/custom-scenarios").send({ ...input, counterpart: " " }).expect(400);
    expect(a.body.error).toBe("상대를 입력해 주세요");
    const b = await request(app).post("/api/custom-scenarios").send({ ...input, situation: "짧음" }).expect(400);
    expect(b.body.error).toContain("10자 이상");
    expect(calls.gen).toBe(0);
  });
});

describe("결과에서 드러난 문제 보정", () => {
  it("가드 낱말: 짧은 낱말과 첫 대사에 이미 나온 말은 빼고, 속마음 끝말로 채운다", async () => {
    const { guardKeywordsOf } = await import("../server/custom/generate");
    const g = sample({
      openingLine: "나 요즘 진짜 빠듯한 거 알잖아.",
      guardKeywords: ["우정", "사정", "빠듯", "소문날까"],
      fears: ["돈 문제 때문에 우정이 완전히 깨질까 봐", "돈 안 갚는 사람으로 소문날까 봐"],
    });
    expect(guardKeywordsOf(g, g.ladder.map((l) => l.label))).toEqual(["소문날까", "깨질까"]);
  });

  it("기본 대사의 {offer} 뒤 조사를 받침에 맞게 고른다", async () => {
    const { fallbackLine } = await import("../server/llm/actor");
    const s = toScenario(
      sample({
        ladder: [
          { label: "거절", phrases: [] },
          { label: "절반 부담", phrases: [] },
          { label: "전액 부담", phrases: [] },
          { label: "노후 확인 후 수리", phrases: [] },
        ],
        fallbackLines: { ...sample().fallbackLines, conceding: "알겠어요. {offer}(으)로 합시다. {offer}(을)를 약속해요." },
      }),
    )!;
    const d = (allowedOffer: number) => ({ stance: "conceding", allowedOffer }) as Parameters<typeof fallbackLine>[1];
    expect(fallbackLine(s, d(1))).toBe("알겠어요. 절반 부담으로 합시다. 절반 부담을 약속해요.");
    expect(fallbackLine(s, d(3))).toBe("알겠어요. 노후 확인 후 수리로 합시다. 노후 확인 후 수리를 약속해요.");
  });
});
