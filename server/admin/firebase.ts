// 관리자 기능의 Firebase 연결. 서비스 계정 키는 모든 기록을 읽고 지울 수 있으므로 서버 환경 변수에만 둔다.
// FIREBASE_SERVICE_ACCOUNT(키 JSON 전체)와 ADMIN_EMAIL(딱 한 명)이 모두 있어야 켜진다.
// 구글로 로그인했고, 구글이 확인한 이메일이 ADMIN_EMAIL과 같은 계정만 관리자다.

import { cert, initializeApp } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import type { AdminUser } from "../../shared/admin";

export interface AdminBackend {
  /**
   * 로그인 토큰을 확인한다. 틀리거나 만료됐거나 취소됐으면 예외.
   * email은 구글 로그인이고 확인된 이메일일 때만 준다. authTime은 마지막으로 직접 로그인한 시각(초)
   */
  verify(token: string): Promise<{ uid: string; email: string | null; authTime: number }>;
  listUsers(pageToken?: string): Promise<{ users: AdminUser[]; next: string | null }>;
  /** 없는 계정이면 null */
  getUser(uid: string): Promise<AdminUser | null>;
  /** 저장된 기록 문서 (없으면 null) */
  getRecord(uid: string): Promise<unknown>;
  /** 기록을 지운 뒤 계정을 지운다 */
  deleteUser(uid: string): Promise<void>;
}

export interface AdminDeps {
  backend: AdminBackend;
  /** 관리자 이메일 (소문자) */
  email: string;
}

const PAGE = 200;

const toUser = (u: UserRecord): AdminUser => ({
  uid: u.uid,
  name: u.displayName ?? null,
  email: u.email ?? null,
  createdAt: u.metadata.creationTime ?? null,
  lastSignInAt: u.metadata.lastSignInTime ?? null,
});

/** 이메일 하나만 받는다. 여러 개이거나 이메일 모양이 아니면 null (기능이 꺼진다) */
export function parseAdminEmail(raw: string | undefined): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@,;]+@[^\s@,;]+$/.test(e) ? e : null;
}

export function adminFromEnv(env: NodeJS.ProcessEnv = process.env): AdminDeps | null {
  const email = parseAdminEmail(env.ADMIN_EMAIL);
  const raw = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw || !email) return null;
  try {
    const app = initializeApp({ credential: cert(JSON.parse(raw)) }, "admin");
    const auth = getAuth(app);
    const doc = (uid: string) => getFirestore(app).collection("users").doc(uid);
    const backend: AdminBackend = {
      async verify(token) {
        const t = await auth.verifyIdToken(token, true);
        const google = t.firebase.sign_in_provider === "google.com" && t.email_verified === true;
        return { uid: t.uid, email: google && t.email ? t.email.toLowerCase() : null, authTime: t.auth_time };
      },
      async listUsers(pageToken) {
        const r = await auth.listUsers(PAGE, pageToken);
        return { users: r.users.map(toUser), next: r.pageToken ?? null };
      },
      async getUser(uid) {
        const r = await auth.getUsers([{ uid }]);
        return r.users[0] ? toUser(r.users[0]) : null;
      },
      async getRecord(uid) {
        const s = await doc(uid).get();
        return s.exists ? s.data() : null;
      },
      async deleteUser(uid) {
        await doc(uid).delete();
        await auth.deleteUser(uid);
      },
    };
    return { backend, email };
  } catch {
    // 오류 내용에 키 일부가 섞일 수 있어서 그대로 남기지 않는다
    console.error("[admin] FIREBASE_SERVICE_ACCOUNT를 읽지 못해 관리자 기능을 끕니다");
    return null;
  }
}
