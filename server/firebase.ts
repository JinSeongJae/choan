// 로그인(Firebase) 설정. 브라우저용 Firebase 설정값은 비밀이 아니다 (화면 코드에 그대로 들어가는 값).
// 그래도 저장소에는 넣지 않고 서버 환경 변수로 받아서 /api/config로 내려준다 → Render에서 값만 바꾸면 다시 빌드하지 않아도 된다.
// 값이 하나라도 없으면 로그인 기능을 끈다 (화면에 로그인 버튼이 나오지 않는다).
// 기록을 지키는 것은 이 값이 아니라 Firestore 보안 규칙(firestore.rules)이다.

import type { FirebaseWebConfig } from "../shared/types";

export function firebaseConfigFromEnv(env: NodeJS.ProcessEnv = process.env): FirebaseWebConfig | null {
  const apiKey = env.FIREBASE_API_KEY?.trim();
  const authDomain = env.FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  const appId = env.FIREBASE_APP_ID?.trim();
  if (!apiKey || !authDomain || !projectId || !appId) return null;
  return { apiKey, authDomain, projectId, appId };
}
