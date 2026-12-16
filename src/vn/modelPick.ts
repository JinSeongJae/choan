// 3D 캐릭터(VRM) 고르기: public/models/manifest.json에 적힌 모델 중 상대 프로필에 가장 잘 맞는 것.
// 브라우저·테스트 양쪽에서 쓰도록 DOM에 의존하지 않는다.

import type { CounterpartProfile, Mood } from "../../shared/types";

export interface ModelEntry {
  /** public/models/ 아래 파일 이름 (예: boss-40s.vrm) */
  file: string;
  /** 맞는 나이대 (비우면 아무 나이) */
  ageBands?: CounterpartProfile["ageBand"][];
  /** 맞는 성별 (비우면 아무 성별) */
  genders?: CounterpartProfile["gender"][];
  /** 역할에 이 낱말이 들어 있으면 가산점 (예: "팀장", "상사", "엄마") */
  keywords?: string[];
}

const AGE_ORDER: CounterpartProfile["ageBand"][] = ["20s", "30s", "40s", "50s", "60s", "70s+"];

/** 점수가 가장 높은 모델. 나이·성별이 분명히 어긋나면 고르지 않는다(그때는 그림으로). */
export function pickModel(entries: ModelEntry[], profile: CounterpartProfile | null): ModelEntry | null {
  if (!profile || entries.length === 0) return null;
  let best: { e: ModelEntry; score: number } | null = null;
  for (const e of entries) {
    let score = 0;
    if (e.genders?.length) {
      if (profile.gender !== "unspecified" && !e.genders.includes(profile.gender)) continue;
      if (e.genders.includes(profile.gender)) score += 2;
    }
    if (e.ageBands?.length) {
      const gap = Math.min(
        ...e.ageBands.map((a) => Math.abs(AGE_ORDER.indexOf(a) - AGE_ORDER.indexOf(profile.ageBand))),
      );
      if (gap > 1) continue;
      score += gap === 0 ? 3 : 1;
    }
    if (e.keywords?.some((k) => k && profile.archetype.includes(k))) score += 4;
    if (!best || score > best.score) best = { e, score };
  }
  return best?.e ?? null;
}

/** 앱의 표정 → VRM 기본 표정 가중치. 숫자는 화면에 나오지 않는다. */
export type VrmPreset = "happy" | "angry" | "sad" | "relaxed" | "surprised" | "neutral";

export function vrmExpression(mood: Mood | "inner"): Partial<Record<VrmPreset, number>> {
  switch (mood) {
    case "neutral":
      return { sad: 0.15, angry: 0.1 };
    case "warming":
      return { relaxed: 0.45, happy: 0.2 };
    case "yielding":
      return { relaxed: 0.5, sad: 0.25 };
    case "annoyed":
      return { angry: 0.85 };
    case "agreed":
      return { happy: 0.9 };
    case "broken":
      return { sad: 0.9 };
    case "tired":
      return { sad: 0.45, relaxed: 0.3 };
    case "inner":
      return { sad: 0.5 };
    case "walked_out":
      return { angry: 0.4 };
  }
}
