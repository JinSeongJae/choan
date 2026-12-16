/**
 * LLM이 인용한 문장이 사용자 원문의 부분 문자열인지 코드로 확인한다.
 * 앞뒤 공백과 감싼 따옴표만 걷어 낸다. 원문에 그대로 없으면 빈 문자열을 돌려준다.
 */
export function verifyQuote(quote: string, source: string): string {
  const q = quote.trim().replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, "").trim();
  if (!q) return "";
  return source.includes(q) ? q : "";
}
