// 세션 저장소 (서버 메모리만. 로그인·영구 저장 없음).
// 숨은 조건과 엔진 상태는 여기에만 있고, 브라우저로는 views.ts가 고른 공개 정보만 나간다.

import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { AttemptSummary, ChatLine, FeedbackReport } from "../../shared/types";
import type { SafetyCategory } from "../../shared/safety";
import type { PersonalityId } from "../../shared/personalities";
import type { EngineState, TurnEvents, ActingDirective } from "../engine/engine";
import type { EngineRules } from "../engine/rules";
import type { Judgment } from "../engine/judgment";
import type { Scenario } from "../scenarios/schema";
import type { SwapState } from "../swap/swap";
import { emptyUsage, type Usage } from "../llm/usage";

/** 한 턴의 기록. 피드백(밀린 순간)과 되감기의 근거 */
export interface TurnLog {
  turn: number;
  userText: string;
  reply: string;
  judgment: Judgment;
  judgeFallback: boolean;
  events: TurnEvents;
  directive: ActingDirective;
  replySource: "llm" | "retry" | "fallback";
  /** 이 턴을 하기 직전 상태 (되감기용 스냅샷) */
  before: EngineState;
  after: EngineState;
}

export interface Session {
  id: string;
  /** 대화를 시작한 브라우저만 아는 열쇠. id만 알아서는 대화를 보거나 이어 갈 수 없다 */
  key: string;
  scenario: Scenario;
  personality: PersonalityId;
  goalIndex: number;
  rules: EngineRules;
  state: EngineState;
  history: ChatLine[];
  log: TurnLog[];
  /** 위험 신호로 연습을 멈췄으면 그 범주 (멈춘 뒤에는 대화·피드백·되감기 모두 막는다) */
  safetyStop: SafetyCategory | null;
  /** 몇 번째 시도인지 (1부터) */
  attempt: number;
  /** 이번 시도가 몇 턴 직전으로 되감아 시작했는지 (첫 시도는 null) */
  rewoundFrom: number | null;
  /** 앞서 끝난 시도들의 요약 */
  pastAttempts: AttemptSummary[];
  /** 피드백 보고서 (대화가 끝난 뒤 한 번만 만든다) */
  feedback?: Promise<FeedbackReport>;
  /** 역할 바꾸기 대화 */
  swap?: SwapState;
  /** 이 세션(되감기 포함)에서 쓴 AI 토큰 (비용 측정용, 대화 내용은 없음) */
  usage: Usage;
  /** 최근 만든 상대 대사 음성 몇 개 (다시 듣기용) */
  speech: Map<string, Buffer>;
  /** 음성 통화를 쓴 것으로 이미 셌는가 */
  callCounted?: boolean;
  /** 턴 처리 중이면 true (같은 세션에 동시 요청 막기) */
  busy: boolean;
  createdAt: number;
}

const MAX_SESSIONS = 500;
const TTL_MS = 6 * 60 * 60 * 1000;

export class SessionStore {
  private sessions = new Map<string, Session>();

  create(
    data: Omit<
      Session,
      "id" | "key" | "busy" | "createdAt" | "log" | "attempt" | "rewoundFrom" | "pastAttempts" | "safetyStop" | "usage" | "speech"
    >,
  ): Session {
    this.sweep();
    const s: Session = {
      ...data,
      id: randomUUID(),
      key: randomBytes(32).toString("base64url"),
      busy: false,
      createdAt: Date.now(),
      log: [],
      attempt: 1,
      rewoundFrom: null,
      pastAttempts: [],
      safetyStop: null,
      usage: emptyUsage(),
      speech: new Map(),
    };
    this.sessions.set(s.id, s);
    return s;
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  /** id와 열쇠가 모두 맞을 때만 세션을 돌려준다. 열쇠가 틀려도 "없음"과 똑같이 답한다 */
  open(id: string, key: string | undefined): Session | undefined {
    const s = this.sessions.get(id);
    if (!s || !key) return undefined;
    const a = Buffer.from(key);
    const b = Buffer.from(s.key);
    return a.length === b.length && timingSafeEqual(a, b) ? s : undefined;
  }

  private sweep() {
    const now = Date.now();
    for (const [id, s] of this.sessions) {
      if (now - s.createdAt > TTL_MS) this.sessions.delete(id);
    }
    while (this.sessions.size >= MAX_SESSIONS) {
      const oldest = this.sessions.keys().next().value;
      if (oldest === undefined) break;
      this.sessions.delete(oldest);
    }
  }
}
