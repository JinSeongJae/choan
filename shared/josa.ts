// 받침에 맞는 조사 붙이기. 한글이 아닌 끝 글자(%, 숫자 등)는 받침 없음으로 본다 (예: 5% → "퍼센트").

function jongseong(word: string): number {
  // 끝의 괄호 설명은 빼고 본다 (예: "조건부 허락(다음 명절 방문 약속)" → "허락")
  const bare = word.trim().replace(/\s*\([^()]*\)$/, "");
  const code = (bare.at(-1) ?? "").charCodeAt(0) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return 0;
  return code % 28;
}

/** 로/으로 (ㄹ 받침은 '로') */
export const ro = (w: string) => {
  const j = jongseong(w);
  return `${w}${j === 0 || j === 8 ? "로" : "으로"}`;
};
/** 은/는 */
export const eun = (w: string) => `${w}${jongseong(w) ? "은" : "는"}`;
/** 을/를 */
export const eul = (w: string) => `${w}${jongseong(w) ? "을" : "를"}`;
/** 이/가 */
export const ga = (w: string) => `${w}${jongseong(w) ? "이" : "가"}`;
/** 와/과 */
export const wa = (w: string) => `${w}${jongseong(w) ? "과" : "와"}`;
