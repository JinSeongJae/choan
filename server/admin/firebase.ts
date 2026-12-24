// 관리자 기능의 Firebase 연결. 서비스 계정 키는 모든 기록을 읽고 지울 수 있으므로 서버 환경 변수에만 둔다.
// FIREBASE_SERVICE_ACCOUNT(키 JSON 전체)와 ADMIN_EMAIL(딱 한 명)이 모두 있어야 켜진다.
// 구글로 로그인했고, 구글이 확인한 이메일이 ADMIN_EMAIL과 같은 계정만 관리자다.

import type { ServiceLog } from "../../shared/serviceLog";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import type { Counts } from "../../shared/adminStats";
import { isExpiredGuest, type AccessLog, type AdminUser } from "../../shared/admin";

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
  /** 대시보드용: 회원과 기록을 한도까지 모두 읽는다 */
  allUsers(): Promise<{ users: AdminUser[]; partial: boolean }>;
  allRecords(): Promise<{ uid: string; data: unknown }[]>;
  /** 날짜별 익명 횟수를 더한다 / 읽는다 (없는 날은 null) */
  addCounts(day: string, delta: Counts): Promise<void>;
  getCounts(days: string[]): Promise<unknown[]>;
  /** 관리자 접속기록을 남긴다 / 최근 것부터 읽는다 */
  addLog(log: AccessLog): Promise<void>;
  getLogs(): Promise<AccessLog[]>;
  /** 이용 로그 묶음을 저장한다 / 최근 묶음부터 읽는다 / 30일 지난 것을 지운다 */
  addServiceLogs(logs: ServiceLog[]): Promise<void>;
  getServiceLogs(): Promise<ServiceLog[][]>;
  purgeServiceLogs(): Promise<void>;
  /** 기록과 계정을 지운다 (관리자 삭제·회원 탈퇴 공용). 순서는 eraseUser 참고 */
  deleteUser(uid: string): Promise<void>;
}

/**
 * 계정 잠금 → 기록 삭제 → 계정 삭제.
 * 먼저 잠가야 그 사이 다른 기기가 새 토큰을 받아 기록을 다시 만들지 못한다.
 * 중간에 실패하면 잠금을 풀어 사용자가 다시 탈퇴할 수 있게 한다.
 */
export async function eraseUser(s: {
  setDisabled(disabled: boolean): Promise<unknown>;
  deleteRecord(): Promise<unknown>;
  deleteAuth(): Promise<unknown>;
}): Promise<void> {
  try {
    await s.setDisabled(true);
    await s.deleteRecord();
    await s.deleteAuth();
  } catch (e) {
    await s.setDisabled(false).catch(() => console.error("[account] 삭제 실패 뒤 계정 잠금을 풀지 못했습니다"));
    throw e;
  }
  // 잠그기 직전에 시작된 저장이 늦게 도착했을 수 있어 한 번 더 지운다
  await s.deleteRecord().catch(() => console.error("[account] 마지막 기록 확인 삭제에 실패했습니다"));
}

/** 한 번에 지우는 비회원 계정 수 한도 */
const PURGE_MAX = 200;

/**
 * 90일 동안 쓰지 않은 비회원 계정과 기록을 지운다. 회원은 건드리지 않는다.
 * 목록을 읽은 뒤 돌아왔거나 구글을 연결했을 수 있어서, 지우기 직전에 다시 확인한다.
 */
export async function purgeGuests(b: Pick<AdminBackend, "listUsers" | "getUser" | "deleteUser">, now = Date.now()): Promise<number> {
  let deleted = 0;
  let page: string | undefined;
  const expired: string[] = [];
  do {
    const r = await b.listUsers(page);
    expired.push(...r.users.filter((u) => isExpiredGuest(u, now)).map((u) => u.uid));
    page = r.next ?? undefined;
  } while (page && expired.length < PURGE_MAX);
  for (const uid of expired.slice(0, PURGE_MAX)) {
    const fresh = await b.getUser(uid);
    if (!fresh || !isExpiredGuest(fresh, now)) continue;
    await b.deleteUser(uid);
    deleted++;
  }
  return deleted;
}

export interface AdminDeps {
  backend: AdminBackend;
  /** 관리자 이메일 (소문자) */
  email: string;
}

const PAGE = 200;
/** 접속기록 보관: 법정 기준(1년 이상)보다 조금 길게 두고 지운다 */
const LOG_KEEP_MS = 400 * 86_400_000;
const LOG_PAGE = 100;
/** 이용 로그 보관 기간 */
const SERVICE_LOG_KEEP_MS = 30 * 86_400_000;
/** 대시보드에서 한 번에 읽는 회원 수 한도 (Firestore 무료 읽기: 하루 5만) */
const MAX_ALL = 2000;

const toUser = (u: UserRecord): AdminUser => ({
  uid: u.uid,
  guest: u.providerData.length === 0 && !u.email && !u.phoneNumber,
  name: u.displayName ?? null,
  email: u.email ?? null,
  createdAt: u.metadata.creationTime ?? null,
  lastActiveAt: u.metadata.lastRefreshTime ?? u.metadata.lastSignInTime ?? null,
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
    const logs = () => getFirestore(app).collection("adminLogs");
    const serviceLogs = () => getFirestore(app).collection("serviceLogs");
    let purgedAt = 0;
    /** 보관 기간이 지난 접속기록을 하루에 한 번 지운다 */
    const purgeLogs = async () => {
      if (Date.now() - purgedAt < 86_400_000) return;
      purgedAt = Date.now();
      const old = await logs().where("at", "<", Timestamp.fromMillis(Date.now() - LOG_KEEP_MS)).limit(400).get();
      if (old.empty) return;
      const batch = getFirestore(app).batch();
      old.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    };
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
      async allUsers() {
        const users: AdminUser[] = [];
        let token: string | undefined;
        do {
          const r = await auth.listUsers(1000, token);
          users.push(...r.users.map(toUser));
          token = r.pageToken;
        } while (token && users.length < MAX_ALL);
        return { users, partial: token !== undefined };
      },
      async allRecords() {
        const s = await getFirestore(app).collection("users").select("progress").limit(MAX_ALL).get();
        return s.docs.map((d) => ({ uid: d.id, data: d.data() }));
      },
      async addCounts(day, delta) {
        const { scenarios, ...counts } = delta;
        const inc = (o: Record<string, number>) =>
          Object.fromEntries(Object.entries(o).map(([k, v]) => [k, FieldValue.increment(v)]));
        await getFirestore(app)
          .collection("stats")
          .doc(day)
          .set({ ...inc(counts), ...(scenarios ? { scenarios: inc(scenarios) } : {}) }, { merge: true });
      },
      async getCounts(days) {
        const db = getFirestore(app);
        const s = await db.getAll(...days.map((d) => db.collection("stats").doc(d)));
        return s.map((d) => (d.exists ? d.data() : null));
      },
      async addLog(log) {
        await logs().add({ ...log, at: Timestamp.fromDate(new Date(log.at)) });
        void purgeLogs().catch(() => console.error("[admin] 오래된 접속기록을 지우지 못했습니다"));
      },
      async getLogs() {
        const s = await logs().orderBy("at", "desc").limit(LOG_PAGE).get();
        return s.docs.map((d) => {
          const v = d.data();
          return { ...(v as AccessLog), at: (v.at as Timestamp).toDate().toISOString() };
        });
      },
      async addServiceLogs(list) {
        await serviceLogs().add({ at: FieldValue.serverTimestamp(), logs: list });
      },
      async getServiceLogs() {
        const s = await serviceLogs().orderBy("at", "desc").limit(LOG_PAGE).get();
        return s.docs.map((d) => d.data().logs as ServiceLog[]);
      },
      async purgeServiceLogs() {
        for (;;) {
          const old = await serviceLogs().where("at", "<", Timestamp.fromMillis(Date.now() - SERVICE_LOG_KEEP_MS)).limit(400).get();
          if (old.empty) return;
          const batch = getFirestore(app).batch();
          old.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      },
      deleteUser: (uid) =>
        eraseUser({
          setDisabled: (disabled) => auth.updateUser(uid, { disabled }),
          deleteRecord: () => doc(uid).delete(),
          deleteAuth: () => auth.deleteUser(uid),
        }),
    };
    return { backend, email };
  } catch {
    // 오류 내용에 키 일부가 섞일 수 있어서 그대로 남기지 않는다
    console.error("[admin] FIREBASE_SERVICE_ACCOUNT를 읽지 못해 관리자 기능을 끕니다");
    return null;
  }
}
