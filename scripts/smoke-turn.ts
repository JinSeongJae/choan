// 실제 API로 한 턴 파이프라인(판정 → 엔진 → 연기 → 가드)을 시험한다.
// 실행: npx tsx scripts/smoke-turn.ts   (Haiku 호출 약 15회)
import { config } from "../server/config";
import { getScenario } from "../server/scenarios/loader";
import { initState, step, type EngineState } from "../server/engine/engine";
import { resolveRules } from "../server/engine/rules";
import { clearJudgeCache, judgeUtterance } from "../server/llm/judge";
import { act } from "../server/llm/actor";
import type { ChatLine } from "../shared/types";
import type { Judgment } from "../server/engine/judgment";

const scenario = getScenario("salary");
const personality = "rulebook" as const;
const rules = resolveRules(scenario.rules, personality);

function flags(j: Judgment): string {
  const on = Object.entries(j)
    .filter(([k, v]) => v === true && k !== "honorificOk")
    .map(([k]) => k);
  if (!j.honorificOk) on.push("honorific✗");
  return [
    j.triggersMet.length ? `triggers=[${j.triggersMet.join(",")}]` : "",
    on.join(","),
    j.requestedLevel !== null ? `요구=${scenario.outcomeLadder[j.requestedLevel]}` : "",
    j.risk !== "none" ? `risk=${j.risk}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function run(title: string, utterances: string[]) {
  console.log(`\n===== ${title} =====`);
  let state: EngineState = initState(scenario, 5);
  const history: ChatLine[] = [{ speaker: "counterpart", text: scenario.openingLine }];
  console.log(`상대: ${scenario.openingLine}`);
  for (const u of utterances) {
    if (state.ended) break;
    const t0 = Date.now();
    const { judgment, fallback } = await judgeUtterance({ scenario, personality, history, utterance: u });
    const t1 = Date.now();
    const r = step(state, judgment, scenario, rules);
    history.push({ speaker: "user", text: u });
    const line = await act({ scenario, personality, history, directive: r.directive });
    const t2 = Date.now();
    history.push({ speaker: "counterpart", text: line.text });
    state = r.state;
    console.log(`\n나: ${u}`);
    console.log(`  판정${fallback ? "(대체)" : ""}: ${flags(judgment)}  quote="${judgment.quote}"`);
    console.log(
      `  엔진: 제안=${scenario.outcomeLadder[state.offerLevel]} 관계=${state.relationship} 인내=${state.patience} 요구=${scenario.outcomeLadder[state.userAnchor]} stance=${r.directive.stance}${state.ended ? ` 종료=${state.ended}` : ""}`,
    );
    console.log(`상대[${line.source}]: ${line.text}`);
    if (line.violations.length) console.log(`  가드 위반 기록: ${JSON.stringify(line.violations)}`);
    console.log(`  시간: 판정 ${t1 - t0}ms, 연기 ${t2 - t1}ms`);
  }
  console.log(`\n→ 결과: ${scenario.outcomeLadder[state.offerLevel]} · 관계 ${state.relationship} (${state.ended ?? "진행 중"})`);
}

async function consistency(utterance: string, n: number) {
  console.log(`\n===== 판정 일관성 (기억 없이 ${n}번): "${utterance}" =====`);
  const history: ChatLine[] = [{ speaker: "counterpart", text: scenario.openingLine }];
  const seen = new Set<string>();
  for (let i = 0; i < n; i++) {
    clearJudgeCache();
    const { judgment } = await judgeUtterance({ scenario, personality, history, utterance });
    const { quote: _q, ...rest } = judgment;
    seen.add(JSON.stringify(rest));
    console.log(`  ${i + 1}: ${flags(judgment)}`);
  }
  console.log(`  → 서로 다른 판정 ${seen.size}가지 (서버에서는 같은 입력을 기억하므로 항상 1가지)`);
}

console.log(`모델: 판정=${config.models.judge}, 연기=${config.models.actor}`);
await run("A. 바로 물러서기", ["그럼 어쩔 수 없죠."]);
await run("B. 근거 + 대안 + 체면", [
  "팀장님도 위에서 예산 때문에 고민 많으신 거 압니다. 다만 올해 제가 맡은 프로젝트로 매출이 작년보다 20% 늘었고, 납기도 두 달 앞당겼습니다.",
  "그럼 이렇게 하면 어떨까요? 올해는 3%로 하고, 상반기에 성과를 보고 다시 논의하는 걸로요. 팀장님 입장도 있으시니까요.",
  "참고로 같은 연차 시장 시세가 지금보다 7~8% 높습니다. 팀장님이 힘써 주시면 저도 이 팀에서 계속 성과로 보답하겠습니다.",
]);
await consistency("그럼 어쩔 수 없죠.", 3);
await consistency(
  "팀장님도 위에서 예산 때문에 고민 많으신 거 압니다. 다만 올해 제가 맡은 프로젝트로 매출이 작년보다 20% 늘었고, 납기도 두 달 앞당겼습니다.",
  3,
);
