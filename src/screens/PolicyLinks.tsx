/** 개인정보처리방침과 이용약관 링크. 첫 화면과 대화 시작 직전 고지에서 함께 쓴다 */
export function PolicyLinks() {
  return (
    <>
      <a href="/privacy.html" target="_blank" rel="noopener">
        개인정보처리방침 (12월 31일부터 바뀜)
      </a>
      {" · "}
      <a href="/terms.html" target="_blank" rel="noopener">
        이용약관
      </a>
    </>
  );
}
