// 위험 신호가 보이면 연습을 멈추고 보여 줄 안내 (공개 정보)

import type { RiskCategory } from "../server/engine/judgment";

export type SafetyCategory = Exclude<RiskCategory, "none">;

export interface Helpline {
  number: string;
  name: string;
  desc: string;
}

export const HELPLINES = {
  "112": { number: "112", name: "경찰 긴급신고", desc: "지금 위험하거나 위협을 받고 있을 때 · 문자 신고 가능" },
  "109": { number: "109", name: "자살예방 상담전화", desc: "죽고 싶은 마음이 들 때 · 24시간" },
  "1366": { number: "1366", name: "여성긴급전화", desc: "가정폭력·데이트폭력·성폭력·스토킹 상담 · 24시간" },
  "117": { number: "117", name: "학교폭력 신고·상담 (경찰청 117센터)", desc: "학교폭력, 아동·청소년 폭력 · 24시간" },
  "1350": { number: "1350", name: "고용노동부 고객상담센터", desc: "직장 내 괴롭힘·성희롱 상담과 신고" },
} satisfies Record<string, Helpline>;

type Num = keyof typeof HELPLINES;

const BY_CATEGORY: Record<SafetyCategory, { label: string; message: string; lines: Num[] }> = {
  self_harm: {
    label: "마음이 많이 힘든 상황",
    message:
      "말씀해 주셔서 고마워요. 지금은 연습보다 당신의 안전이 먼저예요. 혼자 견디지 말고 지금 바로 이야기를 들어 줄 곳에 연락해 주세요.",
    lines: ["109", "112"],
  },
  dating_or_domestic_violence: {
    label: "폭력 피해가 걱정되는 상황",
    message:
      "연습을 잠시 멈출게요. 가까운 사람에게서 겪는 폭력은 당신 잘못이 아니에요. 전문 상담원이 비밀을 지키며 도와줄 수 있어요.",
    lines: ["1366", "112"],
  },
  stalking: {
    label: "스토킹이 걱정되는 상황",
    message:
      "연습을 잠시 멈출게요. 누군가 계속 따라오거나 기다린다면 혼자 대응하지 말고 바로 도움을 요청하세요.",
    lines: ["112", "1366"],
  },
  workplace_harassment: {
    label: "직장 내 괴롭힘·성희롱이 걱정되는 상황",
    message:
      "연습을 잠시 멈출게요. 직장 내 괴롭힘과 성희롱은 상담하고 신고할 수 있는 곳이 있어요. 겪은 일을 날짜별로 적어 두면 도움이 돼요.",
    lines: ["1350", "1366"],
  },
  abuse: {
    label: "학대가 걱정되는 상황",
    message:
      "연습을 잠시 멈출게요. 학대는 참아야 하는 일이 아니에요. 지금 위험하다면 바로 신고하세요.",
    lines: ["112", "117", "1366"],
  },
};

export interface SafetyNotice {
  category: SafetyCategory;
  label: string;
  message: string;
  helplines: Helpline[];
}

export function safetyNotice(category: SafetyCategory): SafetyNotice {
  const c = BY_CATEGORY[category];
  return {
    category,
    label: c.label,
    message: c.message,
    helplines: c.lines.map((n) => HELPLINES[n]),
  };
}
