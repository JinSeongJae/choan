// 실제 AI로 "내 상황 직접 넣기" 결과 품질을 본다. 실행: npx tsx scripts/smoke-custom.ts
import { llmGenerateScenario, toScenario, type CustomInput } from "../server/custom/generate";

const cases: CustomInput[] = [
  {
    counterpart: "팀장",
    relationship: "입사 2년 차 직원과 팀장",
    situation: "혼자 프로젝트 세 개를 맡고 있어서 매일 야근해요. 다음 주 면담 때 업무를 나눠 달라고 말하고 싶어요.",
    want: "프로젝트 하나를 다른 사람에게 넘기기",
  },
  {
    counterpart: "아버지",
    relationship: "아버지와 대학 졸업반 자녀",
    situation: "아버지는 공무원 시험을 보라고 하시는데, 저는 디자인 회사에 취업하고 싶어요. 주말에 말씀드리려고 해요.",
    want: "디자인 회사 취업을 허락받기",
  },
  {
    counterpart: "집주인",
    relationship: "2년째 사는 세입자와 집주인",
    situation: "보일러가 고장 났는데 집주인이 세입자가 고치라고 해요. 계약 기간 중이고 제가 망가뜨린 건 아니에요.",
    want: "집주인이 수리비 전액 부담",
  },
  {
    counterpart: "친구",
    relationship: "10년 된 고등학교 친구",
    situation: "친구가 작년에 빌려 간 200만 원을 아직 안 갚았어요. 사이가 나빠질까 봐 말을 못 꺼냈어요.",
    want: "언제까지 갚을지 날짜 약속받기",
  },
];

for (const c of cases) {
  const t0 = Date.now();
  const g = await llmGenerateScenario(c);
  const ms = Date.now() - t0;
  console.log(`\n===== [${c.counterpart}] ${(ms / 1000).toFixed(1)}초 =====`);
  if (!g) {
    console.log("결과 없음 (null)");
    continue;
  }
  const s = toScenario(g);
  console.log(`risk=${g.risk} unusable=${g.unusable} 검증=${s ? "통과" : "실패"}`);
  if (!s) {
    console.log(JSON.stringify(g, null, 1).slice(0, 1500));
    continue;
  }
  console.log(`제목: ${s.title} (${s.category}) | 나: ${s.userRole} / 상대: ${s.counterpartRole}`);
  console.log(`상황: ${s.situation}`);
  console.log(`첫 대사: ${s.openingLine}`);
  console.log(`단계: ${s.outcomeLadder.map((l, i) => `${i}.${l}`).join(" → ")}`);
  console.log(`목표: ${s.goalOptions.map((x) => `${x.label}(${x.target})`).join(", ")} | 숨은 상한: ${s.hidden.ceiling} (AI 원래 값 ${g.ceiling})`);
  console.log(`방법: ${s.hidden.triggers.map((x) => x.description).join(" / ")}`);
  console.log(`속마음: ${s.hidden.fears.join(" / ")} | 가드 낱말: ${s.hidden.guardKeywords.join(", ")}`);
  console.log(`성격: ${s.personalityOptions.join(", ")} | 외형: ${JSON.stringify(s.counterpartProfile)}`);
  console.log(`기본 대사(양보): ${s.fallbackLines.conceding}`);
}
