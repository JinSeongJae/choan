// 음성 통화 모드의 규칙 (화면과 떨어진 순수 함수라 테스트로 검사한다).
// 상대가 말함 → 내 말을 들음 → 말을 멈추면 보냄 → 상대가 생각함 → 상대가 말함 …

export type CallPhase = "speaking" | "listening" | "thinking" | "paused";

/** 이만큼 조용하면 말이 끝난 것으로 보고 보낸다 */
export const SILENCE_MS = 2000;
/** 아무 말도 안 들릴 때 다시 듣는 횟수. 넘으면 멈추고 버튼을 기다린다 */
export const MAX_EMPTY = 2;

/** 음성 인식이 끝났을 때 할 일 */
export function afterListening(heard: string, error: string | null, emptyCount: number): "send" | "relisten" | "pause" {
  if (heard.trim()) return "send";
  if (error !== null && error !== "no-speech" && error !== "aborted") return "pause";
  return emptyCount < MAX_EMPTY ? "relisten" : "pause";
}

export const PHASE_TEXT: Record<CallPhase, { icon: string; status: string; action: string | null }> = {
  speaking: { icon: "🔊", status: "상대가 말하는 중", action: "말 끊고 대답하기" },
  listening: { icon: "🎤", status: "듣고 있어요", action: "지금 보내기" },
  thinking: { icon: "💭", status: "상대가 생각하는 중", action: null },
  paused: { icon: "⏸", status: "잠시 멈췄어요", action: "다시 말하기" },
};
