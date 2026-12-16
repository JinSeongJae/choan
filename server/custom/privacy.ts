// 사용자가 직접 쓴 상황에 연락처·식별번호가 있으면 AI로 보내기 전에 막는다.
// 이름은 코드로 확실히 가려낼 수 없어서, 화면 안내 + 생성 프롬프트(이름을 역할로 바꾸기)로 다룬다.

const CHECKS: [RegExp, string][] = [
  [/\d{6}\s*-\s*[1-8]\d{6}/, "주민등록번호"],
  [/01[016789]\s*[-.\s]?\s*\d{3,4}\s*[-.\s]?\s*\d{4}/, "휴대전화 번호"],
  [/\b0\d{1,2}\s*-\s*\d{3,4}\s*-\s*\d{4}\b/, "전화번호"],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, "이메일 주소"],
  [/\b\d{3,6}-\d{2,6}-\d{4,8}\b/, "계좌번호로 보이는 숫자"],
];

/** 개인정보가 보이면 사용자에게 보여 줄 안내 문장, 없으면 null */
export function detectPersonalInfo(text: string): string | null {
  for (const [re, what] of CHECKS) {
    if (re.test(text)) {
      return `${what}처럼 보이는 내용이 있어요. 개인정보는 빼고 다시 써 주세요.`;
    }
  }
  return null;
}
