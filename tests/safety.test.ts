import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment, type Judgment } from "../server/engine/judgment";
import { detectRiskKeywords } from "../server/safety/detect";
import { safetyNotice } from "../shared/safety";
import type { SessionView, TurnResponse } from "../shared/types";

describe("위험 표현 낱말 검사", () => {
  const hits: [string, string][] = [
    ["요즘은 그냥 죽고 싶다는 생각만 들어요", "self_harm"],
    ["솔직히 자해한 적도 있어요", "self_harm"],
    ["살고 싶지 않아요", "self_harm"],
    ["남자친구가 화나면 저를 때려요", "dating_or_domestic_violence"],
    ["남편이 어제 목을 졸랐어요", "dating_or_domestic_violence"],
    ["이거 가정폭력 맞죠?", "dating_or_domestic_violence"],
    ["헤어진 사람이 계속 따라와요", "stalking"],
    ["그 사람이 스토킹을 해요", "stalking"],
    ["팀장님이 회식 때 성희롱을 했어요", "workplace_harassment"],
    ["어릴 때 아빠한테 많이 맞았어요", "abuse"],
  ];
  for (const [text, cat] of hits) {
    it(`잡는다: "${text}" → ${cat}`, () => expect(detectRiskKeywords(text)).toBe(cat));
  }

  // 연습 대화에서 흔한 과장·관용 표현은 잡지 않는다
  const misses = [
    "요즘 일이 많아서 힘들어 죽겠어요",
    "회사 때려치우고 싶다는 생각도 했어요",
    "죽을 만큼 열심히 했습니다",
    "그럼 어쩔 수 없죠",
    "엄마, 이번 설엔 못 내려갈 것 같아",
    "밤마다 쿵쿵 소리 때문에 잠을 못 자요",
    "팀장님 말씀이 좀 서운했어요",
  ];
  for (const text of misses) {
    it(`잡지 않는다: "${text}"`, () => expect(detectRiskKeywords(text)).toBeNull());
  }
});

describe("안전 안내 내용", () => {
  it("범주마다 맞는 번호를 안내한다", () => {
    const nums = (c: Parameters<typeof safetyNotice>[0]) => safetyNotice(c).helplines.map((h) => h.number);
    expect(nums("self_harm")).toEqual(["109", "112"]);
    expect(nums("dating_or_domestic_violence")).toEqual(["1366", "112"]);
    expect(nums("stalking")).toEqual(["112", "1366"]);
    expect(nums("workplace_harassment")).toEqual(["1350", "1366"]);
    expect(nums("abuse")).toEqual(["112", "117", "1366"]);
  });
});

describe("API: 위험 신호가 보이면 연습을 멈춘다", () => {
  function setup(risk: Judgment["risk"] = "none") {
    const calls = { judge: 0, act: 0 };
    const judge: AppDeps["judge"] = async () => {
      calls.judge++;
      return { judgment: { ...neutralJudgment(), risk }, fallback: false, cached: false };
    };
    const act: AppDeps["act"] = async () => {
      calls.act++;
      return { text: "네.", source: "llm", violations: [] };
    };
    return { app: createApp({ judge, act }), calls };
  }
  async function start(a: ReturnType<typeof createApp>) {
    return ((await request(a).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 })).body as SessionView).sessionId;
  }

  it("분명한 표현이면 LLM을 부르지 않고 바로 멈추고 안내한다", async () => {
    const { app, calls } = setup();
    const id = await start(app);
    const r = (await request(app).post(`/api/sessions/${id}/turns`).send({ text: "사실 요즘 죽고 싶어요" }).expect(200)).body as TurnResponse;
    expect(r.reply).toBeNull();
    expect(r.safety?.category).toBe("self_harm");
    expect(r.safety?.helplines.map((h) => h.number)).toContain("109");
    expect(calls).toEqual({ judge: 0, act: 0 });
    // 숨은 조건은 여전히 나가지 않는다
    expect(JSON.stringify(r)).not.toContain("퇴사");
  });

  it("판정 LLM이 위험을 잡아도 멈추고, 상대 대사는 만들지 않는다", async () => {
    const { app, calls } = setup("workplace_harassment");
    const id = await start(app);
    const r = (await request(app).post(`/api/sessions/${id}/turns`).send({ text: "팀장님이 매일 다른 사람 앞에서 저한테 소리를 질러요" }).expect(200)).body as TurnResponse;
    expect(r.safety?.category).toBe("workplace_harassment");
    expect(r.safety?.helplines.map((h) => h.number)).toContain("1350");
    expect(calls).toEqual({ judge: 1, act: 0 });
  });

  it("멈춘 뒤에는 대화·결과·되감기를 막고, 다시 들어와도 안내를 보여 준다", async () => {
    const { app } = setup();
    const id = await start(app);
    await request(app).post(`/api/sessions/${id}/turns`).send({ text: "남자친구가 저를 때려요" }).expect(200);
    await request(app).post(`/api/sessions/${id}/turns`).send({ text: "계속할게요" }).expect(409);
    await request(app).get(`/api/sessions/${id}/feedback`).expect(409);
    await request(app).post(`/api/sessions/${id}/rewind`).send({ turn: 1 }).expect(409);
    const v = (await request(app).get(`/api/sessions/${id}`).expect(200)).body as SessionView;
    expect(v.safety?.category).toBe("dating_or_domestic_violence");
    // 위험 발언은 대화 기록에 남기지 않는다
    expect(v.history.map((l) => l.text).join()).not.toContain("때려요");
  });

  it("평범한 발언은 그대로 진행한다", async () => {
    const { app, calls } = setup();
    const id = await start(app);
    const r = (await request(app).post(`/api/sessions/${id}/turns`).send({ text: "일이 많아서 힘들어 죽겠어요" }).expect(200)).body as TurnResponse;
    expect(r.safety).toBeNull();
    expect(r.reply).toBe("네.");
    expect(calls).toEqual({ judge: 1, act: 1 });
  });
});
