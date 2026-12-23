// 브라우저와 서버가 함께 쓰는 공개 타입.
// ⚠ 여기 있는 타입만 대화 중에 브라우저로 나간다. 숨은 조건(상한·양보 조건·속마음·인내심·관계 수치)은 넣지 않는다.

import type { SafetyNotice } from "./safety";

export type Speaker = "user" | "counterpart";

export interface ChatLine {
  speaker: Speaker;
  text: string;
}

/** 상대 표정. 숫자 대신 이 값만 보낸다 */
export type Mood =
  | "neutral" // 곤란·단호
  | "warming" // 누그러짐
  | "yielding" // 양보
  | "annoyed" // 짜증
  | "agreed" // 합의
  | "walked_out" // 대화를 끊음
  | "broken" // 마음이 닫힘
  | "tired"; // 시간 초과

/** no_deal: 얻은 것 없이 사용자가 끝냄 */
export type PublicEnd = "agreed" | "no_deal" | "broken" | "walked_out" | "turn_limit";

export interface PublicPersonality {
  id: string;
  label: string;
  example: string;
}

/** 상대의 겉모습 (캐릭터 그림을 고르는 데만 쓴다. 숨은 조건 아님) */
export interface CounterpartProfile {
  ageBand: "20s" | "30s" | "40s" | "50s" | "60s" | "70s+";
  gender: "female" | "male" | "unspecified";
  archetype: string;
}

/** 목표 하나. 도전 단계면 stage가 있고, 잠금 여부는 브라우저가 기록을 보고 판단한다 */
export interface PublicGoal {
  index: number;
  label: string;
  /** 도전 단계 번호 (1부터). 연습 모드 목표는 null */
  stage: number | null;
  /** 이 목표가 열리려면 먼저 달성해야 하는 목표의 index. 처음부터 열려 있으면 null */
  requires: number | null;
}

export interface PublicScenario {
  id: string;
  title: string;
  category: string;
  userRole: string;
  counterpartRole: string;
  relationship: string;
  situation: string;
  goals: PublicGoal[];
  personalities: PublicPersonality[];
  profile: CounterpartProfile | null;
  /** 사용자가 직접 넣은 상황을 AI가 만든 것이면 true */
  custom: boolean;
}

/** 내 상황 직접 넣기: 짧은 칸 4개 */
export interface CustomScenarioRequest {
  counterpart: string;
  relationship: string;
  situation: string;
  want: string;
}

/** 만든 상황의 미리보기 (공개 정보만). 위험 신호가 보이면 safety만 온다. */
export type CustomScenarioResponse =
  | { scenario: PublicScenario; openingLine: string; safety: null }
  | { scenario: null; openingLine: null; safety: SafetyNotice };

export interface StartSessionRequest {
  scenarioId: string;
  personality: string;
  goalIndex: number;
}

/** 대화 API에 붙이는 열쇠 헤더. 대화를 시작할 때 받은 sessionKey를 넣는다 */
export const SESSION_KEY_HEADER = "X-Session-Key";

export interface SessionView {
  sessionId: string;
  /** 몇 번째 시도인지 (되감을 때마다 1씩 늘어남) */
  attempt: number;
  /** 이번 시도가 몇 턴 직전으로 되감아 시작했는지 */
  rewoundFrom: number | null;
  scenario: PublicScenario;
  personality: PublicPersonality;
  goalIndex: number;
  goalLabel: string;
  /** 도전 단계 번호. 연습 모드면 null */
  stage: number | null;
  history: ChatLine[];
  turn: number;
  maxTurns: number;
  mood: Mood;
  ended: PublicEnd | null;
  /** 끝났을 때 보여 줄 말. 끝나지 않았으면 null */
  endText: string | null;
  /** 위험 신호로 연습을 멈췄으면 안내, 아니면 null */
  safety: SafetyNotice | null;
  /** 상대 대사를 음성으로 들을 수 있는가 (서버에 음성 키가 있을 때) */
  voice: boolean;
}

export interface TurnRequest {
  text: string;
}

export interface TurnResponse {
  /** 상대 대사. 안전 안내로 멈췄으면 null */
  reply: string | null;
  turn: number;
  maxTurns: number;
  mood: Mood;
  ended: PublicEnd | null;
  /** 끝났을 때 보여 줄 말. 끝나지 않았으면 null */
  endText: string | null;
  /** 위험 신호로 연습을 멈췄으면 안내, 아니면 null */
  safety: SafetyNotice | null;
  /** 물러섰거나 낮춘 요구가 채워졌다: "여기서 마칠까요?"를 묻는다 */
  askClose: boolean;
  /** 이미 처리한 턴을 다시 보냈을 때만: 그 턴에 실제로 전달된 내 말 (새 턴은 쓰지 않았다) */
  replayOf?: string;
}

// ---------------------------------------------------------------- 피드백 (대화가 끝난 뒤에만 나간다)

export type MomentKind =
  | "took_back" // 앞에서 한 자기 말을 뒤집음
  | "retreat" // 스스로 물러섬
  | "swayed" // 압박에 밀림
  | "aggressive" // 공격적
  | "emotional_only" // 감정 호소만
  | "too_indirect" // 너무 돌려 말함
  | "honorific" // 말투 어긋남
  | "settled_early" // 목표에 못 미친 채 먼저 받아들임
  | "missed"; // 근거·대안을 댈 기회를 놓침

export interface Moment {
  /** 몇 번째 턴의 발언인지 (1부터). 되감기 때 이 턴 직전으로 돌아간다 */
  turn: number;
  kind: MomentKind;
  kindLabel: string;
  /** 사용자 발언에서 그대로 가져온 인용 (원문 부분 문자열임을 코드로 확인) */
  quote: string;
  /** 왜 밀렸는지 (엔진 기록에서 코드로 만든 설명) */
  why: string;
  /** 이렇게 말해 볼 수 있었다 (1~2개) */
  alternatives: string[];
  /** 그 순간 상대의 속마음 */
  innerFeeling: string;
}

/** 시도 한 번의 결과 (되감기 비교용, 세션 메모리에만) */
export interface AttemptSummary {
  /** 1부터 */
  attempt: number;
  /** 몇 턴 직전으로 되감아 시작했는지 (첫 시도는 null) */
  fromTurn: number | null;
  outcomeLabel: string;
  /** 합의한 결과 단계 (합의 없이 끝났으면 null) — 시도끼리 비교할 때 쓴다 */
  outcomeLevel: number | null;
  agreed: boolean;
  goalMet: boolean;
  relationship: number;
  turns: number;
  /** 채점표 총점 (0~100) */
  score: number;
}

/** 채점표의 한 항목. 같은 대화 기록이면 언제나 같은 점수 (규칙 엔진 기록으로만 계산) */
export interface ScoreReason {
  turn: number;
  /** 사용자 원문 그대로 (길면 뒤를 줄임) */
  quote: string;
  text: string;
  /** 이 말로 더하거나 뺀 점수. 점수로 딱 나눌 수 없으면 null */
  points: number | null;
}

export interface ScoreItem {
  key: "outcome" | "relationship" | "clarity" | "confidence";
  label: string;
  points: number;
  max: number;
  detail: string;
  /** 이 점수가 나온 까닭: 사용자가 실제로 한 말과 그 영향 (관계·자신감만) */
  reasons: ScoreReason[];
}

/** 턴마다 무슨 일이 있었는지 (채점표의 턴 줄) */
export interface TurnMark {
  turn: number;
  mark: "moved" | "warmed" | "flat" | "pushed";
  label: string;
}

/** 총점에서 빼는 감점 (예: 되감기) */
export interface ScorePenalty {
  label: string;
  /** 음수 */
  points: number;
  detail: string;
}

export interface Scorecard {
  /** 항목 합계에서 감점을 뺀 점수 (0~100) */
  total: number;
  items: ScoreItem[];
  penalties: ScorePenalty[];
  turns: TurnMark[];
}

export interface RewindRequest {
  turn: number;
}

export type Quadrant ="win_keep" | "win_lose" | "lose_keep" | "lose_lose";

export interface FeedbackReport {
  outcome: {
    /** 합의한 결과 (합의 없이 끝났으면 null) */
    agreedLabel: string | null;
    goalLabel: string;
    goalMet: boolean;
    ended: PublicEnd;
    endText: string;
  };
  relationship: {
    start: number;
    end: number;
    /** -3 ~ +3 */
    min: -3;
    max: 3;
  };
  /**
   * 도전 단계 결과. 단계 목표가 아니면 null.
   * cleared: 이번에 이 단계를 달성했는가 → 브라우저가 기록에 남기고 다음 단계를 연다.
   * next: 다음 단계 목표 (마지막 단계면 null)
   */
  stage: {
    stage: number;
    cleared: boolean;
    next: { index: number; label: string; stage: number } | null;
  } | null;
  quadrant: Quadrant;
  quadrantText: string;
  /** 결과 화면 맨 위 한 줄 (지난 시도와 비교하거나, 얻어 낸 것을 먼저 말함) */
  headline: string;
  headlineTone: "better" | "worse" | "same" | "partial" | Quadrant;
  reveal: {
    /** 예: "5%" */
    ceilingLabel: string;
    triggers: { description: string; met: boolean }[];
    fears: string[];
  };
  moments: Moment[];
  /** 채점표 */
  score: Scorecard;
  /** 지금까지의 시도 (마지막이 이번 시도) */
  attempts: AttemptSummary[];
  summary: string;
  /** 대안·속마음을 LLM 대신 기본 문구로 채웠는가 */
  coachFallback: boolean;
}

export interface ApiErrorBody {
  error: string;
}

/** 브라우저용 Firebase 설정값 (비밀 아님). 서버에 값이 없으면 로그인 기능이 꺼진다 */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

/** GET /api/config: 화면이 켜질 때 한 번 받는 설정 */
export interface ClientConfig {
  firebase: FirebaseWebConfig | null;
}

// ---------------------------------------------------------------- 역할 바꾸기 (결과를 본 뒤에만)

export interface SwapView {
  /** 사용자가 맡은 역 (원래 상대) */
  myRole: string;
  /** AI가 맡은 역 (원래 사용자) */
  aiRole: string;
  /** user = 상대 역을 맡은 나, counterpart = 내 역을 맡은 AI */
  history: ChatLine[];
  turn: number;
  maxTurns: number;
  ended: boolean;
  safety: SafetyNotice | null;
}

export interface SwapReflection {
  summary: string;
  /** 내 마음을 움직인 말 (AI 대사에서 그대로 가져온 인용) */
  moved: { quote: string; why: string }[];
  tryNext: string;
}
