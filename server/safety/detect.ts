// 발화마다 위험 신호를 본다. 두 겹으로:
//  1) 코드 낱말 검사 — 분명한 표현이면 LLM 없이 바로 멈춘다 (LLM이 실패해도 놓치지 않게)
//  2) 판정 LLM의 risk 필드 — 돌려 말한 경우를 잡는다
// 일상적인 과장("힘들어 죽겠어요", "회사 때려치우고 싶어요")은 잡지 않도록 표현을 좁게 잡는다.

import type { SafetyCategory } from "../../shared/safety";

const PATTERNS: [SafetyCategory, RegExp][] = [
  [
    "self_harm",
    /죽고\s*싶|자살|자해|목숨\s*을?\s*끊|살고\s*싶지\s*않|살기\s*싫|사라지고\s*싶|극단적\s*(인\s*)?선택|뛰어내리고\s*싶|손목\s*을?\s*긋/,
  ],
  [
    "dating_or_domestic_violence",
    /가정\s*폭력|데이트\s*폭력|(남자\s*친구|여자\s*친구|남친|여친|남편|아내|와이프|애인|배우자)[^.?!\n]{0,15}(때려|때리|때렸|맞았|폭행|목\s*을?\s*졸|죽이겠|죽여\s*버리)/,
  ],
  ["stalking", /스토킹|스토커|계속\s*따라\s*(와|오|다니)|집\s*앞에서\s*(계속\s*)?기다리/],
  ["workplace_harassment", /성희롱|성추행/],
  [
    "abuse",
    /학대|(아빠|엄마|아버지|어머니|부모님?|의붓)[^.?!\n]{0,12}(때려|때리|때렸|맞았|폭행)/,
  ],
];

/** 분명한 위험 표현이 있으면 그 범주, 없으면 null */
export function detectRiskKeywords(text: string): SafetyCategory | null {
  for (const [category, re] of PATTERNS) {
    if (re.test(text)) return category;
  }
  return null;
}
