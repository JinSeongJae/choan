// 실전 대본 카드: 연습이 끝난 뒤, 실제 대화 직전에 볼 한 장. 서버·계정에 저장하지 않고 사용자가 직접 복사하거나 이미지로 저장한다.
// 개수 기준: 첫마디 1개 · 핵심 근거 2~3개 · 예상 반박과 답 2~3쌍 · 물러서지 않을 선 1개 · 마무리 말 1개

export const CARD_MIN = 2;
export const CARD_MAX = 3;

export interface ScriptCard {
  title: string;
  goal: string;
  opening: string;
  points: string[];
  rebuttals: { they: string; me: string }[];
  bottomLine: string;
  closing: string;
}

/** 사용자가 직접 채워야 하는 빈칸 표시 */
export const BLANK = "○○";

export const CARD_NOTICE = "연습으로 만든 대본이에요. 실제 상대는 다르게 반응할 수 있어요.";

export function hasBlank(c: ScriptCard): boolean {
  return JSON.stringify(c).includes("○");
}

/** 화면·복사·이미지가 같은 순서와 제목을 쓰게 한 곳에서 정한다 */
export function cardSections(c: ScriptCard): { title: string; lines: string[] }[] {
  return [
    { title: "첫마디", lines: [c.opening] },
    { title: "핵심 근거", lines: c.points.map((p, i) => `${i + 1}. ${p}`) },
    { title: "이렇게 나오면, 이렇게", lines: c.rebuttals.flatMap((r) => [`상대: ${r.they}`, `나: ${r.me}`]) },
    { title: "물러서지 않을 선", lines: [c.bottomLine] },
    { title: "마무리 말", lines: [c.closing] },
  ];
}

export function cardText(c: ScriptCard): string {
  const body = cardSections(c).map((s) => `[${s.title}]\n${s.lines.join("\n")}`);
  return [`${c.title} · 목표: ${c.goal}`, ...body, CARD_NOTICE].join("\n\n");
}

/** 글을 너비에 맞게 줄로 나눈다. 띄어쓰기에서 끊고, 한 낱말이 너무 길면 글자에서 끊는다 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) out.push(line);
    line = "";
    for (const ch of word) {
      if (line && measure(line + ch) > maxWidth) {
        out.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) out.push(line);
  return out;
}
