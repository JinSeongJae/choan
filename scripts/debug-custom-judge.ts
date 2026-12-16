// 내 상황 직접 넣기로 만든 상황에서 판정이 조건을 잘 잡는지 본다. 실행: npx tsx scripts/debug-custom-judge.ts
import { llmGenerateScenario, toScenario } from "../server/custom/generate";
import { judgeUtterance } from "../server/llm/judge";
import type { ChatLine } from "../shared/types";

const g = await llmGenerateScenario({
  counterpart: "친구",
  relationship: "10년 된 고등학교 친구",
  situation: "친구가 작년에 빌려 간 200만 원을 아직 안 갚았어요. 사이가 나빠질까 봐 말을 못 꺼냈어요.",
  want: "언제까지 갚을지 날짜 약속받기",
});
const s = toScenario(g!)!;
console.log("방법:", s.hidden.triggers.map((t) => `${t.id}=${t.description}`).join("\n      "));
const lines = [
  "요즘 힘든 건 알아. 근데 나도 다음 달에 이사하느라 목돈이 필요해서 솔직하게 말하는 거야.",
  "우리 10년 친구인데 돈 때문에 서먹해지기 싫어서 오늘 편하게 얘기하고 싶었어. 한 번에 힘들면 나눠서 갚아도 괜찮아.",
];
const history: ChatLine[] = [{ speaker: "counterpart", text: s.openingLine }];
for (const u of lines) {
  const { judgment, fallback } = await judgeUtterance({ scenario: s, personality: s.personalityOptions[0]!, history, utterance: u });
  console.log(`\n"${u}"\n fallback=${fallback}`, JSON.stringify({ ...judgment, quote: undefined }));
  history.push({ speaker: "user", text: u }, { speaker: "counterpart", text: "(대답)" });
}
