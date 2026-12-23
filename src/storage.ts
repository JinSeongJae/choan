// 브라우저 저장. 저장이 막혔거나 가득 차서 실패하면 기억해 두었다가 결과 화면에서 알려 준다.

/** 마지막 저장이 실패한 기록들 */
const failed = new Set<string>();

export function saveLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    failed.delete(key);
  } catch {
    failed.add(key);
  }
}

/** 이 브라우저에 남기지 못한 기록이 있는가 */
export const localSaveFailed = () => failed.size > 0;
