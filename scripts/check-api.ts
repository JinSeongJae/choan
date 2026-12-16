// LLM 연결 확인. 실행: npx tsx scripts/check-api.ts
// Gemini: 모델 목록 조회(무료)로 키를 확인하고, 설정한 모델이 있는지 본다.
import { GoogleGenAI } from "@google/genai";
import { config } from "../server/config";

console.log(`공급자: ${config.provider}`);
console.log(`모델: 판정=${config.models.judge}, 연기=${config.models.actor}, 피드백=${config.models.feedback}`);

if (config.provider !== "gemini") {
  console.log("Gemini가 아니라서 건너뜁니다.");
  process.exit(0);
}
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("GEMINI_API_KEY가 .env에 없습니다.");
  process.exit(1);
}

try {
  const ai = new GoogleGenAI({ apiKey });
  const names: string[] = [];
  for await (const m of await ai.models.list({ config: { pageSize: 100 } })) {
    if (m.supportedActions?.includes("generateContent") && m.name) {
      names.push(m.name.replace(/^models\//, ""));
    }
  }
  console.log(`\n키 OK. generateContent 지원 모델 ${names.length}개:`);
  console.log(names.filter((n) => /^gemini-/.test(n)).join("\n"));
  for (const want of new Set(Object.values(config.models))) {
    console.log(`${names.includes(want) ? "있음" : "없음"}: ${want}`);
  }
} catch (e) {
  console.error("연결 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
}
