import type { Mood } from "../shared/types";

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
