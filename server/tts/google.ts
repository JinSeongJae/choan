// Google Cloud Text-to-Speech (REST). 키는 서버 환경 변수 GOOGLE_TTS_API_KEY에만 둔다.
// 키가 없으면 음성 기능을 끈다 (화면에 소리 버튼이 나오지 않는다).
// 무료 범위: Chirp 3: HD 매달 100만 자. 넘으면 100만 자당 $30 (2026-12 가격표 기준, 다시 확인할 것):
// https://cloud.google.com/text-to-speech/pricing

export interface SpeechRequest {
  text: string;
  voice: string;
  speakingRate: number;
}

/** 음성 합성기. 테스트에서는 가짜로 바꿔 끼운다. 실패하면 예외 */
export type Synthesizer = (req: SpeechRequest) => Promise<Buffer>;

export function ttsEnabled(): boolean {
  return Boolean(process.env.GOOGLE_TTS_API_KEY);
}

const ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";
const TIMEOUT_MS = 15_000;

export const googleSynthesize: Synthesizer = async ({ text, voice, speakingRate }) => {
  const key = process.env.GOOGLE_TTS_API_KEY;
  if (!key) throw new Error("GOOGLE_TTS_API_KEY가 없습니다");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    // 키는 주소(쿼리)가 아니라 헤더로 보낸다 (주소는 로그에 남기 쉽다)
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: "ko-KR", name: voice },
      audioConfig: { audioEncoding: "MP3", speakingRate },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`TTS ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as { audioContent?: string };
  if (!json.audioContent) throw new Error("TTS 응답에 음성이 없습니다");
  return Buffer.from(json.audioContent, "base64");
};
