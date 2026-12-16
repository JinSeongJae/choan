import type { Mood, PublicEnd } from "../shared/types";

/** 상대 표정: 아이콘 + 짧은 말 (숫자 없음, 색에만 기대지 않음) */
export const MOOD: Record<Mood, { icon: string; text: string }> = {
  neutral: { icon: "😐", text: "곤란해하는 중" },
  warming: { icon: "🙂", text: "조금 누그러짐" },
  yielding: { icon: "😌", text: "한발 물러섬" },
  annoyed: { icon: "😠", text: "언짢아함" },
  agreed: { icon: "🤝", text: "이야기를 정리함" },
  walked_out: { icon: "🚪", text: "자리를 떠남" },
  broken: { icon: "💔", text: "마음을 닫음" },
  tired: { icon: "⏳", text: "지쳐서 마무리함" },
};

export const END_TEXT: Record<PublicEnd, string> = {
  agreed: "대화가 합의로 끝났어요.",
  walked_out: "상대가 대화를 끊었어요.",
  broken: "관계가 크게 상해서 대화가 끝났어요.",
  turn_limit: "정해진 턴을 다 써서 대화가 끝났어요.",
};
