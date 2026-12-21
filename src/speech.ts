// 음성 입력 (Web Speech API, ko-KR).
// 말한 내용은 입력칸에만 채운다. 자동으로 보내지 않는다. 지원하지 않는 브라우저면 supported=false.

import { useCallback, useEffect, useRef, useState } from "react";

// 표준 DOM 타입에 아직 없어서 쓰는 만큼만 선언한다
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface RecognitionErrorEvent {
  readonly error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_TEXT: Record<string, string> = {
  "not-allowed": "마이크 사용을 허용해 주세요. 주소창 옆 자물쇠 아이콘에서 바꿀 수 있어요.",
  "service-not-allowed": "이 브라우저에서는 음성 입력을 쓸 수 없어요.",
  "no-speech": "말소리가 들리지 않았어요. 다시 눌러서 말해 주세요.",
  "audio-capture": "마이크를 찾지 못했어요.",
  network: "음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.",
};

/**
 * @param onText 지금까지 인식한 글(확정 + 임시)을 넘겨준다. 받은 쪽이 입력칸에 채운다.
 * @param onEnd 인식이 끝나면 부른다 (cancel로 끊은 때는 부르지 않는다). 오류가 있었으면 그 이름.
 */
export function useSpeechInput(onText: (spoken: string) => void, onEnd?: (error: string | null) => void) {
  const [supported] = useState(() => getCtor() !== null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  /** 바로 끊는다. 이 뒤로는 인식 결과도 끝 알림도 오지 않는다 */
  const cancel = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    rec.onresult = rec.onerror = rec.onend = null;
    recRef.current = null;
    setListening(false);
    rec.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.lang = "ko-KR";
    rec.continuous = true;
    rec.interimResults = true;
    let finalText = "";
    let failed: string | null = null;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const t = r[0]?.transcript ?? "";
        if (r.isFinal) finalText += t;
        else interim += t;
      }
      onTextRef.current((finalText + interim).trim());
    };
    rec.onerror = (e) => {
      failed = e.error;
      if (e.error !== "aborted") setError(ERROR_TEXT[e.error] ?? "음성 인식에 실패했어요.");
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      onEndRef.current?.(failed);
    };
    setError(null);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recRef.current = null;
      setError("음성 인식을 시작하지 못했어요.");
      onEndRef.current?.("start-failed");
    }
  }, []);

  // 화면을 떠나면 마이크를 끈다
  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, listening, error, start, stop, cancel };
}
