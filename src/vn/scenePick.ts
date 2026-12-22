// 상대 장면 그림(public/scenes/<id>/) 고르기. 브라우저·테스트 양쪽에서 쓰도록 DOM에 의존하지 않는다.
// 기본 상황의 상대 6명은 역할 낱말이 맞을 때만 쓰고(배경이 그 상황의 장소라서),
// 그 밖에는 나이대 × 성별 공용 인물(수수한 실내 배경)을 쓴다. 프로필이 있으면 언제나 하나를 고른다.

import type { CounterpartProfile, Mood } from "../../shared/types";

type Age = CounterpartProfile["ageBand"];
type Gender = CounterpartProfile["gender"];

interface RoleScene {
  id: string;
  keywords: string[];
  ages: Age[];
  /** 이 성별과 분명히 다르면 쓰지 않는다 */
  gender?: Exclude<Gender, "unspecified">;
}

export const ROLE_SCENES: RoleScene[] = [
  { id: "boss", keywords: ["상사", "팀장", "부장", "과장", "사장", "임원", "직장"], ages: ["30s", "40s", "50s"], gender: "male" },
  { id: "mom", keywords: ["부모", "엄마", "어머니", "시어머니", "장모"], ages: ["50s", "60s", "70s+"], gender: "female" },
  { id: "neighbor", keywords: ["이웃"], ages: ["30s", "40s", "50s"], gender: "female" },
  { id: "landlord", keywords: ["집주인", "건물주"], ages: ["50s", "60s", "70s+"], gender: "male" },
  { id: "partner", keywords: ["연인", "애인", "배우자", "약혼", "여자친구"], ages: ["20s", "30s"], gender: "female" },
  { id: "friend", keywords: ["친구"], ages: ["20s", "30s", "40s"], gender: "male" },
];

const GENERIC_AGE: Record<Age, string> = {
  "20s": "20s",
  "30s": "30s",
  "40s": "40s",
  "50s": "50s",
  "60s": "60s",
  "70s+": "70s",
};

/** 같은 상대는 늘 같은 사람으로 (성별 미지정일 때 남녀 중 하나를 고정해서 고른다) */
function stableBit(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 2;
}

export function pickScene(profile: CounterpartProfile | null): string | null {
  if (!profile) return null;
  for (const r of ROLE_SCENES) {
    if (!r.keywords.some((k) => profile.archetype.includes(k))) continue;
    if (r.gender && profile.gender !== "unspecified" && profile.gender !== r.gender) continue;
    if (!r.ages.includes(profile.ageBand)) continue;
    return r.id;
  }
  const g =
    profile.gender === "female" ? "f" : profile.gender === "male" ? "m" : stableBit(`${profile.archetype}|${profile.ageBand}`) ? "f" : "m";
  return `g-${GENERIC_AGE[profile.ageBand]}-${g}`;
}

/** 표정마다 그림이 있는 기본 표정 */
export const SCENE_EXPRESSIONS = ["neutral", "warming", "yielding", "annoyed", "agreed", "broken", "tired"] as const;
export type SceneExpression = (typeof SCENE_EXPRESSIONS)[number];
/** 눈 감은 그림이 없는 표정 (웃는 눈) */
const NO_BLINK = new Set<string>(["agreed"]);

/** 앱의 표정 → 장면 그림의 기본 표정. 대화를 끊고 나가면 사람 없는 장면 */
export function sceneBase(expression: Mood | "inner"): SceneExpression | "empty" {
  if (expression === "walked_out") return "empty";
  if (expression === "inner") return "neutral";
  return expression;
}

/** 한 기본 표정의 그림 파일들 (기본, 말하는 입, 눈 감음) */
export function sceneFrames(base: SceneExpression | "empty"): string[] {
  if (base === "empty") return ["empty"];
  return NO_BLINK.has(base) ? [base, `${base}-talk`] : [base, `${base}-talk`, `${base}-blink`];
}

export function hasBlink(base: SceneExpression | "empty"): boolean {
  return base !== "empty" && !NO_BLINK.has(base);
}

/** 그림을 새로 만들면 올린다. 브라우저가 1시간 저장해 둔 예전 그림과 새 그림이 섞여 보이지 않게 한다 */
const SCENE_VERSION = "3d";

export function sceneUrl(id: string, frame: string): string {
  return `/scenes/${id}/${frame}.jpg?v=${SCENE_VERSION}`;
}
