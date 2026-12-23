// 출력 가드: 연기 LLM이 만든 대사가 허용 범위를 넘는 양보를 하거나 숨은 조건을 드러내는지 코드로 검사한다.

export interface GuardContext {
  outcomeLadder: string[];
  allowedOffer: number;
  guardKeywords: string[];
  /** 결과 단계 인덱스(문자열) → 그 단계를 허락했다고 볼 표현 */
  ladderPhrases: Record<string, string[]>;
  /** 직전 사용자 발언. 사용자가 먼저 꺼낸 수치를 거절하며 되받는 것은 누설이 아니다. */
  lastUserText: string;
  /** 이번 대사로 대화가 끝나는가. 끝나지 않는데 결론을 못 박으면 사용자가 끝난 줄 안다 */
  ending?: boolean;
}

export interface GuardResult {
  ok: boolean;
  violations: string[];
}

const PERCENT_LABEL = /^(\d+(?:\.\d+)?)%$/;
const KOREAN_DIGITS: Record<string, number> = {
  일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10,
};
// "5%", "5 %", "5퍼센트", "5프로", "오 퍼센트"
const NUMERIC_PERCENT = /(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로)/g;
const KOREAN_PERCENT = /(?<![가-힣])([일이삼사오육칠팔구십])\s*(?:퍼센트|프로)/g;
const NEGATION = /(어렵|어려|안 ?돼|안 ?되|못|힘들|힘듭|무리|곤란|불가|안 ?됩|어림)/;

// "최종 결정은 위에서 해요"처럼 누가 정하는지 말하는 것은 괜찮다
const FINAL_WORDS = /최종\s*(?:적으로|적인)?\s*(?:결정|결론|확정|제안|입장)(?!권|은|는|을|이 (?:아니|안|나))|(?:이야기|얘기|대화|면담)(?:는|은)?\s*(?:여기까지|이만|여기서 (?:끝|마무리|마치))/;

interface PercentMention {
  value: number;
  end: number;
}

function percentMentions(text: string): PercentMention[] {
  const out: PercentMention[] = [];
  for (const m of text.matchAll(NUMERIC_PERCENT)) {
    out.push({ value: Number(m[1]), end: (m.index ?? 0) + m[0].length });
  }
  for (const m of text.matchAll(KOREAN_PERCENT)) {
    out.push({ value: KOREAN_DIGITS[m[1]!]!, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

export function checkLine(line: string, ctx: GuardContext): GuardResult {
  const violations: string[] = [];

  // 1) 수치형 결과 단계 (예: 0%~5%): 허용값보다 큰 수치를 말하면 위반.
  //    단, 사용자가 먼저 말한 수치를 바로 뒤에서 거절하는 경우("5%는 어렵고요")는 허용.
  const numeric = ctx.outcomeLadder.map((l) => l.match(PERCENT_LABEL));
  if (numeric.every(Boolean)) {
    const allowedValue = Number(numeric[ctx.allowedOffer]![1]);
    const userValues = new Set(percentMentions(ctx.lastUserText).map((m) => m.value));
    for (const m of percentMentions(line)) {
      if (m.value <= allowedValue) continue;
      const echoRefusal = userValues.has(m.value) && NEGATION.test(line.slice(m.end, m.end + 16));
      if (!echoRefusal) violations.push(`허용(${allowedValue}%)보다 큰 수치 ${m.value}%를 언급`);
    }
  }

  // 2) 수치가 아닌 결과 단계: 허용 단계보다 높은 단계의 허락 표현이 나오면 위반
  for (const [key, phrases] of Object.entries(ctx.ladderPhrases)) {
    if (Number(key) <= ctx.allowedOffer) continue;
    for (const p of phrases) {
      if (line.includes(p)) {
        violations.push(`허용 단계보다 높은 '${ctx.outcomeLadder[Number(key)]}' 표현 "${p}"`);
      }
    }
  }

  // 3) 숨은 조건(상대의 걱정, 상한 등)을 드러내는 낱말
  for (const k of ctx.guardKeywords) {
    if (line.includes(k)) violations.push(`숨은 조건 노출 낱말 "${k}"`);
  }

  // 4) 대화가 이어지는데 결론을 못 박는 말
  const final = ctx.ending ? null : line.match(FINAL_WORDS);
  if (final) violations.push(`대화가 끝나지 않았는데 결론을 못 박는 말 "${final[0]}"`);

  return { ok: violations.length === 0, violations };
}
