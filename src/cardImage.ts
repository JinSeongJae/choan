// 대본 카드를 이미지(PNG)로 만든다. 서버로 보내지 않고 브라우저에서 그린다.
import { CARD_NOTICE, cardSections, wrapText, type ScriptCard } from "../shared/card";

const W = 1080;
const PAD = 72;
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

interface Row {
  text: string;
  font: string;
  color: string;
  height: number;
}

export async function cardImage(card: ScriptCard): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지를 만들지 못했어요");
  const rows: Row[] = [];
  const gap = (height: number) => rows.push({ text: "", font: "", color: "", height });
  const add = (text: string, size: number, weight: number, color: string) => {
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    for (const line of wrapText(text, W - PAD * 2, (s) => ctx.measureText(s).width)) {
      rows.push({ text: line, font, color, height: Math.round(size * 1.5) });
    }
  };
  add(card.title, 56, 800, "#191f28");
  add(`목표: ${card.goal}`, 36, 600, "#4e5968");
  for (const s of cardSections(card)) {
    gap(40);
    add(s.title, 34, 800, "#5236e0");
    s.lines.forEach((l) => {
      add(l, 40, l.startsWith("상대:") ? 400 : 600, l.startsWith("상대:") ? "#4e5968" : "#191f28");
      gap(10);
    });
  }
  gap(36);
  add(`${CARD_NOTICE} · 어려운 대화 리허설`, 26, 400, "#6b7684");

  canvas.width = W;
  canvas.height = rows.reduce((n, r) => n + r.height, PAD * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, canvas.height);
  ctx.fillStyle = "#6b4eff";
  ctx.fillRect(0, 0, W, 16);
  ctx.textBaseline = "middle";
  let y = PAD;
  for (const r of rows) {
    if (r.text) {
      ctx.font = r.font;
      ctx.fillStyle = r.color;
      ctx.fillText(r.text, PAD, y + r.height / 2);
    }
    y += r.height;
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지를 만들지 못했어요"))), "image/png"),
  );
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
