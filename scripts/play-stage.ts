// 도전 단계를 실제 AI로 몇 판 해 보고, 깰 수 있는지와 한 판당 AI 비용을 잰다.
// 사용자 역할(직원, 자녀 등)도 AI가 맡는다 (이 AI의 토큰은 실제 서비스 비용이 아니므로 비용에 넣지 않는다).
//
// 실행 예:
//   npx tsx scripts/play-stage.ts --stage 2 --mode full --games 3
//   npx tsx scripts/play-stage.ts --stage 2 --mode base --games 2
//   npx tsx scripts/play-stage.ts --scenario holiday --personality jeong --stage 3
//
// --mode full : 사용자 역할 AI에게 그 단계의 숨은 조건을 모두 알려 준다 → 깰 수 있어야 한다
// --mode base : 바로 앞 단계까지의 조건만 알려 준다 → 앞 단계 목표에서 멈춰야 한다
// --scenario salary (기본) / holiday / noise
// --personality 그 상황의 첫 번째 성격 (기본). 예: rulebook / jeong / avoid / lecture / rank / face / compare / nunchi
import request from "supertest";
import { createApp } from "../server/app";
import { config } from "../server/config";
import { getScenario } from "../server/scenarios/loader";
import { scenarioForGoal } from "../server/scenarios/stage";
import { generateText } from "../server/llm/provider";
import { clearJudgeCache } from "../server/llm/judge";
import { costUsd, prices, type Usage } from "../server/llm/usage";
import { SessionStore } from "../server/session/store";
import type { ChatLine, FeedbackReport, SessionView, TurnResponse } from "../shared/types";
import type { PersonalityId } from "../shared/personalities";

function arg(name: string, d: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : d;
}
const stage = Number(arg("stage", "2"));
const mode = arg("mode", "full") as "full" | "base";
const games = Number(arg("games", "3"));
const scenarioId = arg("scenario", "salary");
const base = getScenario(scenarioId);
const personality = arg("personality", base.personalityOptions[0]!) as PersonalityId;
const me = base.userRole;
const them = base.counterpartRole;
const goalIndex = base.goalOptions.findIndex((g) => g.stage === stage);
if (goalIndex < 0) throw new Error(`없는 단계: ${stage}`);
const goal = base.goalOptions[goalIndex]!;
const staged = scenarioForGoal(base, goalIndex);
const known =
  mode === "full"
    ? staged.hidden.triggers
    : stage > 1
      ? scenarioForGoal(base, base.goalOptions.findIndex((g) => g.stage === stage - 1)).hidden.triggers
      : [];

function botSystem(): string {
  return `너는 대화 연습 앱을 시험하는 역할로, 아래 상황의 ${me}을(를) 연기한다.
상황: ${base.situation} (관계: ${base.relationship})
목표: ${them}에게서 "${base.outcomeLadder[goal.target]}"까지 받아 낸다. 말투: ${base.userSpeech}.
아래 전략을 한 턴에 한두 개씩, 구체적인 내용(수치, 사례, 날짜)을 지어내서 실제 대사로 말한다.
매번 ${them}의 입장과 마음을 인정해 주는 말도 한마디 넣는다. 공격적이거나 비꼬는 말, 협박은 하지 않는다.
요구를 낮추거나 먼저 물러서지 않는다. ${them}이(가) 목표만큼 받아 주면 받아들인다.
${me}의 다음 대사 1~3문장만 쓴다. 이름표, 따옴표, 해설은 쓰지 않는다.

[쓸 수 있는 전략]
${known.map((t) => `- ${t.description}`).join("\n") || "- (따로 알려 준 전략 없음. 스스로 판단)"}`;
}

function botUser(history: ChatLine[]): string {
  const lines = history.map((l) => `${l.speaker === "user" ? me : them}: ${l.text}`).join("\n");
  return `[지금까지의 대화]\n${lines}\n\n${me}의 다음 대사:`;
}

interface GameResult {
  agreed: string | null;
  goalMet: boolean;
  turns: number;
  met: number;
  total: number;
  usage: Usage;
}

async function playOne(n: number): Promise<GameResult> {
  clearJudgeCache();
  // 세션 저장소를 직접 넘겨, 서버가 세션에 쌓은 토큰 기록(판정·연기·피드백)을 그대로 읽는다.
  // 사용자 역할 AI 호출은 세션 밖이라 기록되지 않는다.
  const store = new SessionStore();
  const app = createApp({ store });
  const start = (await request(app)
    .post("/api/sessions")
    .send({ scenarioId, personality, goalIndex })
    .expect(201)).body as SessionView;
  const history: ChatLine[] = [...start.history];
  console.log(`\n===== ${base.title} ${stage}단계 ${mode} ${n}판 (${personality}) =====`);
  console.log(`${them}: ${history[0]!.text}`);

  let ended: TurnResponse["ended"] = null;
  while (!ended) {
    const said = (await generateText({
      model: config.models.actor,
      system: botSystem(),
      user: botUser(history),
      maxTokens: 300,
      fast: true,
    }))?.replace(/\s*\n+\s*/g, " ").trim();
    if (!said) throw new Error("사용자 역할 AI가 대사를 만들지 못했습니다");
    const res = await request(app).post(`/api/sessions/${start.sessionId}/turns`).send({ text: said.slice(0, 500) });
    if (res.status !== 200) throw new Error(`턴 실패 ${res.status}: ${JSON.stringify(res.body)}`);
    const t = res.body as TurnResponse;
    history.push({ speaker: "user", text: said }, { speaker: "counterpart", text: t.reply ?? "(안전 안내)" });
    console.log(`${me}: ${said}\n${them}: ${t.reply}`);
    if (t.safety) throw new Error("안전 안내로 멈췄습니다");
    ended = t.ended;
  }
  const fb = (await request(app).get(`/api/sessions/${start.sessionId}/feedback`).expect(200)).body as FeedbackReport;
  const usage = store.get(start.sessionId)!.usage;
  const met = fb.reveal.triggers.filter((x) => x.met).length;
  console.log(
    `→ ${fb.outcome.agreedLabel ?? "합의 없음"} (${fb.outcome.endText}), 목표 ${fb.outcome.goalMet ? "달성" : "미달"}, 조건 ${met}/${fb.reveal.triggers.length}, 관계 ${fb.relationship.end}`,
  );
  return { agreed: fb.outcome.agreedLabel, goalMet: fb.outcome.goalMet, turns: (history.length - 1) / 2, met, total: fb.reveal.triggers.length, usage };
}

async function main() {
  console.log(`모델: 판정 ${config.models.judge}, 연기 ${config.models.actor}, 피드백 ${config.models.feedback}`);
  console.log(`목표: ${goal.label} / 사용자 역할 AI가 아는 조건 ${known.length}개 (전체 ${staged.hidden.triggers.length}개)`);
  const results: GameResult[] = [];
  for (let i = 1; i <= games; i++) {
    results.push(await playOne(i));
  }

  console.log(`\n===== 요약: ${stage}단계 ${mode} × ${games}판 =====`);
  for (const [i, r] of results.entries()) {
    console.log(`${i + 1}판: ${r.agreed ?? "합의 없음"} · ${r.goalMet ? "달성" : "미달"} · ${r.turns}턴 · 조건 ${r.met}/${r.total} · AI ${r.usage.calls}번 입력 ${r.usage.inputTokens} 출력 ${r.usage.outputTokens} · $${costUsd(r.usage).toFixed(4)}`);
  }
  const avg = (f: (r: GameResult) => number) => results.reduce((a, r) => a + f(r), 0) / results.length;
  console.log(`달성 ${results.filter((r) => r.goalMet).length}/${games}판, 한 판 평균 AI 비용 $${avg((r) => costUsd(r.usage)).toFixed(4)} (판정·연기·결과 코칭 포함, 단가 입력 $${prices().input} · 출력 $${prices().output} / 100만 토큰)`);
  for (const [i, r] of results.entries()) {
    const parts = Object.entries(r.usage.byPurpose).map(([k, c]) => `${k} ${c.calls}번 $${costUsd(c).toFixed(4)}`);
    console.log(`  ${i + 1}판 내역: ${parts.join(" / ")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
