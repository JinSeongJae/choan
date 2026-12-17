// Google Cloud TTS 연결 확인. 실행: npx tsx scripts/check-tts.ts [저장할 폴더]
// 1) 한국어 목소리 목록을 받아 앱이 쓰는 목소리가 모두 있는지 본다 (목록 조회는 무료)
// 2) 저장할 폴더를 주면 캐릭터마다 첫 대사를 mp3로 만들어 들어 볼 수 있게 한다 (글자 수만큼 무료 범위에서 차감)
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PERSONALITY_IDS } from "../shared/personalities";
import { loadScenarios } from "../server/scenarios/loader";
import { googleSynthesize } from "../server/tts/google";
import { voiceFor } from "../server/tts/voice";

const key = process.env.GOOGLE_TTS_API_KEY;
if (!key) {
  console.error("GOOGLE_TTS_API_KEY가 .env에 없습니다.");
  process.exit(1);
}

const res = await fetch("https://texttospeech.googleapis.com/v1/voices?languageCode=ko-KR", {
  headers: { "X-Goog-Api-Key": key },
});
if (!res.ok) {
  console.error(`목록 조회 실패 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const { voices = [] } = (await res.json()) as { voices?: { name: string; ssmlGender: string }[] };
const available = new Set(voices.map((v) => v.name));
console.log(`한국어 목소리 ${voices.length}개 (Chirp 3: HD ${voices.filter((v) => v.name.includes("Chirp3-HD")).length}개)`);

const used = new Set<string>();
for (const g of ["male", "female"] as const) {
  for (const p of PERSONALITY_IDS) used.add(voiceFor({ ageBand: "40s", gender: g, archetype: "" }, p));
}
const missing = [...used].filter((v) => !available.has(v));
console.log(missing.length ? `없는 목소리: ${missing.join(", ")}` : "앱이 쓰는 목소리가 모두 있습니다.");

const outDir = process.argv[2];
if (outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const s of loadScenarios().values()) {
    for (const p of s.personalityOptions) {
      const voice = voiceFor(s.counterpartProfile, p);
      const t0 = Date.now();
      const mp3 = await googleSynthesize({ text: s.openingLine, voice, speakingRate: 1 });
      const file = path.join(outDir, `${s.id}-${p}.mp3`);
      fs.writeFileSync(file, mp3);
      console.log(`${file}  ${voice}  ${Date.now() - t0}ms`);
    }
  }
}
