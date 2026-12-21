import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../server/app";
import { neutralJudgment } from "../server/engine/judgment";
import type { CardDraft } from "../server/card/card";
import type { SwapLine } from "../server/swap/swap";
import { cardText, hasBlank, wrapText, type ScriptCard } from "../shared/card";
import type { SessionView } from "../shared/types";

const draft: CardDraft = {
  opening: "“팀장님, 시간 내 주셔서 감사합니다.”",
  points: ["매출을 ○○% 올렸습니다.", "시세도 확인했습니다.", "상반기에 다시 봐 주세요.", "네 번째"],
  rebuttals: [
    { they: "올해는 어려워요.", me: "어떤 조건이면 될까요?" },
    { they: "형평성이 있어요.", me: "제 경우를 설명드릴게요." },
  ],
  bottomLine: "5%가 안 되면 재논의 날짜를 받는다.",
  closing: "오늘 이야기 정리해서 보내 드리겠습니다.",
};
const line = (over: Partial<SwapLine> = {}): SwapLine => ({ risk: "none", reply: "매출을 올렸습니다.", done: false, ...over });

async function setup(over: Partial<AppDeps> = {}, finish = true) {
  const app = createApp({
    judge: async () => ({ judgment: { ...neutralJudgment(), retreated: true }, fallback: false, cached: false }),
    act: async () => ({ text: "네.", source: "llm", violations: [] }),
    coach: async () => null,
    writeCard: async () => draft,
    swapActor: async () => line(),
    swapReflector: async () => ({
      summary: "처음엔 거절했어요.",
      moved: [{ quote: "매출을 올렸습니다", why: "말투가 누그러졌어요." }, { quote: "한 적 없는 말", why: "x" }],
      tryNext: "근거부터 말해 보세요.",
    }),
    ...over,
  });
  const s = (await request(app).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 }))
    .body as SessionView;
  const url = `/api/sessions/${s.sessionId}`;
  if (finish) await request(app).post(`${url}/turns`).send({ text: "어쩔 수 없죠" }).expect(200);
  return { app, url };
}

describe("실전 대본 카드", () => {
  it("대화가 끝나기 전에는 만들지 않는다", async () => {
    const { app, url } = await setup({}, false);
    await request(app).post(`${url}/card`).expect(409);
  });

  it("개수 기준을 지키고(근거 최대 3개), 두 번 눌러도 AI는 한 번만 부른다", async () => {
    let calls = 0;
    const { app, url } = await setup({ writeCard: async () => (calls++, draft) });
    const card = (await request(app).post(`${url}/card`).expect(200)).body as ScriptCard;
    await request(app).post(`${url}/card`).expect(200);
    expect(calls).toBe(1);
    expect(card.points).toHaveLength(3);
    expect(card.rebuttals).toHaveLength(2);
    expect(card.opening).toBe("팀장님, 시간 내 주셔서 감사합니다.");
    expect(hasBlank(card)).toBe(true);
    const text = cardText(card);
    for (const t of ["첫마디", "핵심 근거", "이렇게 나오면, 이렇게", "물러서지 않을 선", "마무리 말"]) expect(text).toContain(`[${t}]`);
  });

  it("근거나 반박이 2개보다 적으면 다시 만들고, 또 모자라면 502. 그 뒤 다시 시도할 수 있다", async () => {
    let calls = 0;
    const { app, url } = await setup({
      writeCard: async () => (++calls <= 2 ? { ...draft, points: ["하나"] } : draft),
    });
    await request(app).post(`${url}/card`).expect(502);
    expect(calls).toBe(2);
    await request(app).post(`${url}/card`).expect(200);
  });

  it("되감으면 지난 시도의 카드는 버린다", async () => {
    let calls = 0;
    const { app, url } = await setup({ writeCard: async () => (calls++, draft) });
    await request(app).post(`${url}/card`).expect(200);
    await request(app).post(`${url}/rewind`).send({ turn: 1 }).expect(200);
    await request(app).post(`${url}/card`).expect(409);
    await request(app).post(`${url}/turns`).send({ text: "어쩔 수 없죠" }).expect(200);
    await request(app).post(`${url}/card`).expect(200);
    expect(calls).toBe(2);
  });

  it("이미지 줄바꿈: 너비를 넘지 않고 글자를 잃지 않는다", () => {
    const src = "아주긴낱말이하나있어요 그리고 짧은 말";
    const lines = wrapText(src, 5, (s) => s.length);
    expect(lines.every((l) => l.length <= 5)).toBe(true);
    expect(lines.join("").replace(/\s/g, "")).toBe(src.replace(/\s/g, ""));
  });
});

describe("역할 바꾸기", () => {
  it("대화가 끝나기 전이나 시작하지 않았을 때는 막는다", async () => {
    const a = await setup({}, false);
    await request(a.app).post(`${a.url}/swap`).expect(409);
    const b = await setup();
    await request(b.app).post(`${b.url}/swap/turns`).send({ text: "안녕" }).expect(404);
  });

  it("역할이 바뀌고, 5번 대답하면 끝나고, 없는 인용은 버린다", async () => {
    const { app, url } = await setup();
    const v = (await request(app).post(`${url}/swap`).expect(201)).body;
    expect(v).toMatchObject({ myRole: "팀장", aiRole: "직원", turn: 0, maxTurns: 5 });
    expect(v.history.map((l: { speaker: string }) => l.speaker)).toEqual(["user", "counterpart"]);
    await request(app).post(`${url}/swap/reflection`).expect(409);
    for (let i = 1; i <= 5; i++) {
      const r = await request(app).post(`${url}/swap/turns`).send({ text: "어렵네요" }).expect(200);
      expect(r.body.ended).toBe(i === 5);
    }
    await request(app).post(`${url}/swap/turns`).send({ text: "또" }).expect(409);
    const ref = await request(app).post(`${url}/swap/reflection`).expect(200);
    expect(ref.body.moved).toHaveLength(1);
  });

  it("위험 신호(낱말·AI 판정)가 보이면 멈추고 안내한다", async () => {
    const a = await setup();
    await request(a.app).post(`${a.url}/swap`).expect(201);
    const r = await request(a.app).post(`${a.url}/swap/turns`).send({ text: "죽고 싶어요" }).expect(200);
    expect(r.body.safety.category).toBe("self_harm");
    expect(r.body.history).toHaveLength(2);
    await request(a.app).post(`${a.url}/swap/turns`).send({ text: "네" }).expect(409);

    let n = 0;
    const b = await setup({ swapActor: async () => (n++ ? line({ risk: "stalking", reply: "" }) : line()) });
    await request(b.app).post(`${b.url}/swap`).expect(201);
    const r2 = await request(b.app).post(`${b.url}/swap/turns`).send({ text: "음" }).expect(200);
    expect(r2.body.safety.category).toBe("stalking");
  });

  it("AI가 실패하면 그 턴은 없던 일이 된다", async () => {
    let n = 0;
    const { app, url } = await setup({ swapActor: async () => (n++ === 0 || n > 3 ? line() : null) });
    await request(app).post(`${url}/swap`).expect(201);
    await request(app).post(`${url}/swap/turns`).send({ text: "음" }).expect(502);
    const r = await request(app).post(`${url}/swap/turns`).send({ text: "음" }).expect(200);
    expect(r.body.turn).toBe(1);
  });
});
