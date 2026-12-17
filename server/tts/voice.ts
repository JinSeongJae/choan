// 상대 목소리 고르기: 캐릭터의 성별·나이(겉모습)와 성격으로 Google Cloud TTS 한국어 목소리를 정한다.
// 말 속도는 그 대사를 할 때의 태도(엔진 지시)에 맞춘다. 실제 인물의 목소리를 흉내 내지 않는다.

import type { PersonalityId } from "../../shared/personalities";
import type { CounterpartProfile } from "../../shared/types";
import type { Stance } from "../engine/engine";

const V = (name: string) => `ko-KR-Chirp3-HD-${name}`;

// Chirp 3: HD 목소리 이름 (Google 문서의 설명: Charon 정보 전달형, Algenib 거친, Orus 단호한, Umbriel 느긋한,
// Schedar 고른, Achird 친근한 / Gacrux 원숙한, Sulafat 따뜻한, Kore 단호한, Achernar 부드러운, Vindemiatrix 온화한, Despina 매끄러운)
const MALE: Record<PersonalityId, string> = {
  rulebook: V("Charon"),
  rank: V("Algenib"),
  lecture: V("Orus"),
  avoid: V("Umbriel"),
  face: V("Schedar"),
  jeong: V("Achird"),
  nunchi: V("Iapetus"),
  compare: V("Alnilam"),
};

const FEMALE: Record<PersonalityId, string> = {
  rulebook: V("Kore"),
  rank: V("Gacrux"),
  lecture: V("Pulcherrima"),
  avoid: V("Despina"),
  face: V("Gacrux"),
  jeong: V("Sulafat"),
  nunchi: V("Achernar"),
  compare: V("Vindemiatrix"),
};

/**
 * 캐릭터에 맞는 목소리. 성별이 정해지지 않은 캐릭터(팀장·이웃)는 화면의 캐릭터 그림과 맞춰 남성 목소리로 한다.
 * 환경 변수 TTS_VOICE_MALE / TTS_VOICE_FEMALE로 한꺼번에 바꿀 수 있다 (목소리 이름이 바뀌었을 때 대비).
 */
export function voiceFor(profile: CounterpartProfile | null | undefined, personality: PersonalityId): string {
  const female = profile?.gender === "female";
  const override = female ? process.env.TTS_VOICE_FEMALE : process.env.TTS_VOICE_MALE;
  if (override) return override;
  return (female ? FEMALE : MALE)[personality];
}

/** 태도별 말 속도 (1 = 보통). 짜증 나면 빨라지고, 양보·마무리할 때는 조금 느려진다 */
const RATE: Record<Stance, number> = {
  firm: 1.0,
  softening: 0.95,
  conceding: 0.95,
  annoyed: 1.12,
  closing: 0.93,
};

export function speakingRate(stance: Stance | null): number {
  return stance ? RATE[stance] : 1.0;
}
