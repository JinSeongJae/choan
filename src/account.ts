// 비회원(Firebase 익명 로그인)·구글 로그인과 계정에 기록 저장.
// - 비회원은 이름·이메일 없이 임의의 번호(uid)만 받는다. 구글로 로그인하면 같은 번호에 연결된다
// - 서버(/api/config)에 Firebase 설정이 없으면 로그인 기능 자체가 꺼진다 (버튼이 안 나온다)
// - Firebase 코드는 설정이 있을 때만 불러온다 (첫 화면을 무겁게 하지 않게)
// - 기록은 언제나 브라우저에 먼저 쓴다. 로그인해 있으면 계정 기록(Firestore users/{uid})과 합쳐서 양쪽에 저장한다
// - 계정에 담는 것: 도전 단계, 속마음 도감 (대화 내용·사용자 발언은 담지 않는다)
// - 로그아웃하면 이 브라우저의 기록을 지운다 (공용 컴퓨터에서 다음 사람이 보지 않게). 기록은 계정에 남아 있다
// - 회원 탈퇴하면 서버가 계정 기록과 계정을 지운다

import { useSyncExternalStore } from "react";
import type { User } from "firebase/auth";
import type { ClientConfig } from "../shared/types";
import { isEmpty, isNewerRecords, mergeRecords, parseRecords, RECORDS_VERSION, type Records } from "../shared/records";
import { loadProgress, storeProgress } from "./progress";
import { clearNotes } from "./habits";
import { loadCollection, storeCollection } from "./collection";
import { clearScores } from "./scores";
import { logApiError, sendLog } from "./log";

export type AccountStatus = "off" | "loading" | "signedOut" | "signedIn";

export interface AccountState {
  status: AccountStatus;
  /** 비회원(익명) 계정인지 */
  guest: boolean;
  name: string | null;
  email: string | null;
  /** 관리자 화면을 보여 줄지 (실제 권한은 서버가 요청마다 확인한다) */
  admin: boolean;
  /** 저장 중 */
  busy: boolean;
  /** 구글 로그인 창이 떠 있는 중 (버튼을 두 번 누르지 못하게) */
  signingIn: boolean;
  /** 사용자에게 보여 줄 마지막 오류 */
  error: string | null;
  /** 결과를 계정에 저장하지 못한 이유 (결과 화면에 보여 준다). 다음에 저장되면 null */
  saveError: string | null;
  /** 기록이 계정과 합쳐질 때마다 늘어난다 (화면이 기록을 다시 읽게) */
  recordsVersion: number;
}

let state: AccountState = {
  status: "loading",
  guest: false,
  name: null,
  email: null,
  admin: false,
  busy: false,
  signingIn: false,
  error: null,
  saveError: null,
  recordsVersion: 0,
};
const listeners = new Set<() => void>();
function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// ── Firebase (설정이 있을 때만 불러온다) ─────────────────────

type AuthMod = typeof import("firebase/auth");
type StoreMod = typeof import("firebase/firestore");
let fb: {
  app: import("firebase/app").FirebaseApp;
  auth: ReturnType<AuthMod["getAuth"]>;
  A: AuthMod;
} | null = null;

/** Firestore는 크다(약 580KB). 로그인한 사람만 필요할 때 불러온다 */
let store: Promise<{ db: ReturnType<StoreMod["getFirestore"]>; F: StoreMod }> | null = null;
function getStore() {
  store ??= import("firebase/firestore").then((F) => ({ F, db: F.getFirestore(fb!.app) }));
  return store;
}

function localRecords(): Records {
  return { progress: loadProgress(), collection: loadCollection() };
}

function storeLocal(r: Records) {
  storeProgress(r.progress);
  storeCollection(r.collection);
}

function clearLocal() {
  storeLocal({ progress: {}, collection: {} });
  clearNotes();
  clearScores();
  set({ recordsVersion: state.recordsVersion + 1, saveError: null });
}

function message(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "로그인을 취소했어요.";
  if (code === "auth/popup-blocked") return "브라우저가 로그인 창을 막았어요. 팝업을 허용하고 다시 눌러 주세요.";
  if (code === "auth/unauthorized-domain") return "이 주소에서는 아직 로그인을 쓸 수 없어요. (관리자: Firebase 승인된 도메인에 추가 필요)";
  if (code === "auth/network-request-failed" || code === "unavailable") return "인터넷 연결을 확인해 주세요.";
  if (code === "records/newer") return "앱이 새로 바뀌었어요. 새로고침한 뒤 다시 해 주세요.";
  if (code === "auth/user-token-expired") return "로그인이 끝났어요. 다시 로그인해 주세요.";
  if (code === "permission-denied") return "계정 기록에 접근하지 못했어요. 다시 로그인해 주세요.";
  return "문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.";
}

async function userDoc(uid: string) {
  const { F, db } = await getStore();
  return F.doc(db, "users", uid);
}

/**
 * 계정 기록을 읽어 브라우저 기록과 합치고, 합친 기록을 양쪽에 저장한다.
 * 읽기와 쓰기를 트랜잭션으로 묶는다: 그 사이 다른 기기가 저장하면 다시 읽고 합쳐서, 서로의 기록을 덮어쓰지 않는다.
 * 오프라인이면 실패하고 브라우저 기록은 그대로 남아, 다음 동기화 때 합쳐진다.
 */
async function syncWith(user: User) {
  const { F, db } = await getStore();
  const ref = await userDoc(user.uid);
  const merged = await F.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists() && isNewerRecords(snap.data())) throw Object.assign(new Error("새 저장 형식"), { code: "records/newer" });
    const remote = parseRecords(snap.exists() ? snap.data() : {});
    const next = mergeRecords(remote, localRecords());
    // 계정 기록에 더할 게 없으면 쓰지 않는다 (무료 한도: 하루 쓰기 2만 번)
    const changed = JSON.stringify(next) !== JSON.stringify(remote);
    if (!isEmpty(next) && (changed || !snap.exists())) {
      // 문서가 없으면 다른 기기에서 탈퇴했을 수 있다. 계정이 살아 있는지 확인한 뒤에만 새로 만든다
      if (!snap.exists()) await confirmAlive(user);
      tx.set(ref, {
        v: RECORDS_VERSION,
        progress: next.progress,
        collection: next.collection,
        updatedAt: F.serverTimestamp(),
      });
    }
    return next;
  });
  // 저장하는 동안 로그아웃했거나 계정이 바뀌었으면, 지운 기록을 이 브라우저에 되살리지 않는다
  if (fb?.auth.currentUser?.uid !== user.uid) return;
  // 저장하는 동안 브라우저에 새로 생긴 기록을 덮지 않도록 한 번 더 합친다
  storeLocal(mergeRecords(merged, localRecords()));
  set({ recordsVersion: state.recordsVersion + 1, saveError: null });
}

/** 지워졌거나 지우는 중(잠긴) 계정으로 새 토큰을 받으려 할 때 나오는 오류 */
const GONE = ["auth/user-token-expired", "auth/invalid-refresh-token", "auth/user-disabled"];

/** 새 토큰을 받아 계정이 남아 있는지 확인한다. 지워진 계정이면 로그아웃한 것처럼 이 브라우저의 기록도 지운다 */
async function confirmAlive(user: User) {
  try {
    await user.getIdToken(true);
  } catch (e) {
    const code = (e as { code?: string })?.code ?? "";
    const gone = GONE.includes(code);
    if (gone) {
      await fb?.A.signOut(fb.auth);
      clearLocal();
    }
    // 로그인 오류(FirebaseError)를 트랜잭션 안에서 그대로 던지면 Firestore가 멈춘다. 일반 오류로 바꿔 던진다
    throw Object.assign(new Error("계정 확인 실패"), { code: gone ? GONE[0] : code });
  }
}

/** 관리자인지 서버에 물어본다. 아니거나 실패하면 관리자 버튼을 보여 주지 않는다 */
async function checkAdmin(user: User) {
  try {
    const res = await fetch("/api/admin/me", { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
    if (res.ok && fb?.auth.currentUser?.uid === user.uid) set({ admin: true });
  } catch {
    // 일반 화면에는 영향이 없다
  }
}

/** 관리자 API에 보낼 로그인 토큰 */
export async function idToken(): Promise<string> {
  const user = fb?.auth.currentUser;
  if (!user) throw new Error("다시 로그인해 주세요");
  return user.getIdToken();
}

/** 구글 로그인을 한 번 더 받고 새 토큰을 준다 (삭제·탈퇴용). 누른 자리에서 바로 불러야 팝업이 막히지 않는다 */
export async function freshIdToken(): Promise<string> {
  const user = fb?.auth.currentUser;
  if (!fb || !user) throw new Error("다시 로그인해 주세요");
  try {
    const provider = new fb.A.GoogleAuthProvider();
    // 로그인 상태여도 구글에서 다시 확인하게 한다
    provider.setCustomParameters({ prompt: "login", ...(user.email ? { login_hint: user.email } : {}) });
    await fb.A.reauthenticateWithPopup(user, provider);
    return await user.getIdToken(true);
  } catch (e) {
    throw new Error(message(e));
  }
}

async function init() {
  let config: ClientConfig;
  try {
    const res = await fetch("/api/config");
    config = (await res.json()) as ClientConfig;
  } catch {
    set({ status: "off" });
    return;
  }
  if (!config.firebase) {
    set({ status: "off" });
    return;
  }
  try {
    const [{ initializeApp }, A] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const app = initializeApp(config.firebase);
    fb = { app, auth: A.getAuth(app), A };
  } catch {
    set({ status: "off" });
    return;
  }
  fb.A.onAuthStateChanged(fb.auth, (user) => {
    if (!user) {
      set({ status: "signedOut", guest: false, name: null, email: null, admin: false });
      return;
    }
    set({ status: "signedIn", guest: user.isAnonymous, name: user.displayName, email: user.email, admin: false, busy: true, error: null });
    if (!user.isAnonymous) void checkAdmin(user);
    syncWith(user)
      .catch((e: unknown) => set({ error: message(e) }))
      .finally(() => set({ busy: false }));
  });
}

const ready = typeof window !== "undefined" ? init() : Promise.resolve();

// ── 화면에서 부르는 것 ──────────────────────────────────────

/** 이 브라우저에서 비회원 계정을 막 만든 시각 (다른 탭이 겹쳐 만들지 않게) */
const GUEST_KEY = "ttr.guest";
const GUEST_WAIT_MS = 5000;
let starting: Promise<void> | null = null;

/**
 * 비회원으로 시작하기. 이미 로그인돼 있으면(비회원·구글) 그 계정을 그대로 쓰고, 없을 때만 새로 만든다.
 * 만들지 못해도(콘솔에서 꺼짐·오프라인·한도 초과) 연습은 할 수 있고, 기록은 브라우저에만 남는다.
 */
export function startGuest(): Promise<void> {
  starting ??= ready
    .then(() => (navigator.locks ? navigator.locks.request(GUEST_KEY, makeGuest) : makeGuest()))
    .catch(() => {})
    .finally(() => {
      starting = null;
    });
  return starting;
}

async function makeGuest() {
  if (!fb) return;
  const { auth, A } = fb;
  await auth.authStateReady();
  // 방금 다른 탭이 만들었으면 그 계정이 이 탭에도 전해질 때까지 기다린다
  const madeAt = () => {
    try {
      return Number(localStorage.getItem(GUEST_KEY)) || 0;
    } catch {
      return 0;
    }
  };
  while (!auth.currentUser && Math.abs(Date.now() - madeAt()) < GUEST_WAIT_MS) await new Promise((r) => setTimeout(r, 200));
  if (auth.currentUser) return;
  await A.signInAnonymously(auth);
  try {
    localStorage.setItem(GUEST_KEY, String(Date.now()));
  } catch {
    // 저장소를 못 쓰면 탭 사이 확인만 빠진다
  }
}

function forgetGuest() {
  try {
    localStorage.removeItem(GUEST_KEY);
  } catch {
    // 지울 것이 없다
  }
}

/** 비회원 계정에 구글을 연결한다. 이미 가입한 구글 계정이면 그 계정으로 바꾸고 기록을 합친 뒤 비회원 계정을 지운다 */
async function upgradeGuest(guest: User, provider: InstanceType<AuthMod["GoogleAuthProvider"]>) {
  const { auth, A } = fb!;
  try {
    const { user } = await A.linkWithPopup(guest, provider);
    // 번호(uid)가 그대로라 로그인 알림이 오지 않는다. 화면을 직접 바꾼다
    const google = user.providerData.find((p) => p.providerId === "google.com");
    await user.getIdToken(true);
    set({ guest: false, name: user.displayName ?? google?.displayName ?? null, email: user.email ?? google?.email ?? null });
    void checkAdmin(user);
  } catch (e) {
    const code = (e as { code?: string })?.code;
    const credential = A.GoogleAuthProvider.credentialFromError(e as import("firebase/app").FirebaseError);
    if ((code !== "auth/credential-already-in-use" && code !== "auth/email-already-in-use") || !credential) throw e;
    const oldToken = await guest.getIdToken();
    const { user } = await A.signInWithCredential(auth, credential);
    // 기록이 구글 계정에 저장된 것을 확인한 뒤에만 비회원 계정을 지운다. 실패하면 남고, 보관 기간이 지나면 서버가 지운다
    await syncWith(user);
    await fetch("/api/account", { method: "DELETE", headers: { Authorization: `Bearer ${oldToken}` } }).catch(() => {});
  }
  forgetGuest();
}

/** 로그인 창이 가려지거나 닫힌 것을 알아채지 못해도, 이 시간이 지나면 버튼을 다시 누를 수 있다 */
const POPUP_LOCK_MS = 15_000;
let signInNo = 0;

/** 구글 로그인 (버튼을 누를 때 바로 불러야 팝업이 막히지 않는다) */
export async function signIn() {
  if (!fb || state.signingIn) return;
  const mine = ++signInNo;
  set({ error: null, signingIn: true });
  const timer = setTimeout(() => mine === signInNo && set({ signingIn: false }), POPUP_LOCK_MS);
  try {
    const provider = new fb.A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const now = fb.auth.currentUser;
    if (now?.isAnonymous) await upgradeGuest(now, provider);
    else await fb.A.signInWithPopup(fb.auth, provider);
    // 이후는 onAuthStateChanged가 기록을 합친다
  } catch (e) {
    // 창을 새로 띄우면서 취소된 앞의 로그인은 알리지 않는다
    if (mine === signInNo) set({ error: message(e) });
  } finally {
    clearTimeout(timer);
    if (mine === signInNo) set({ signingIn: false });
  }
}

/** 계정에 저장되기를 기다리는 시간 */
const SAVE_WAIT_MS = 12_000;

/**
 * 로그아웃하면 브라우저 기록이 지워지므로, 먼저 계정에 저장한다.
 * 저장하지 못하면 로그아웃하지 않고 false를 준다. 그래도 로그아웃하려면 force로 다시 부른다.
 */
export async function signOut(force = false): Promise<boolean> {
  if (!fb) return false;
  const user = fb.auth.currentUser;
  set({ busy: true, error: null });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (user && !force && !isEmpty(localRecords())) {
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject({ code: "unavailable" }), SAVE_WAIT_MS);
      });
      await Promise.race([syncWith(user), late]);
    }
    await fb.A.signOut(fb.auth);
    clearLocal();
    return true;
  } catch (e) {
    set({ error: message(e) });
    return false;
  } finally {
    clearTimeout(timer);
    set({ busy: false });
  }
}

/** 결과를 기록한 뒤 부른다. 로그인해 있지 않으면 아무것도 하지 않는다 */
export function saveToAccount() {
  const user = fb?.auth.currentUser;
  if (!user) return;
  set({ busy: true, error: null });
  const from = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject({ code: "unavailable" }), SAVE_WAIT_MS);
  });
  // 늦게라도 저장되면 syncWith가 saveError를 지운다
  Promise.race([syncWith(user), late])
    .then(() => sendLog("account_saved", { durationMs: performance.now() - from }))
    .catch((e: unknown) => {
      sendLog("account_save_failed", { durationMs: performance.now() - from });
      // 그 사이 로그아웃했거나 계정이 바뀌었으면 알리지 않는다
      if (fb?.auth.currentUser?.uid === user.uid) set({ error: message(e), saveError: message(e) });
    })
    .finally(() => {
      clearTimeout(timer);
      set({ busy: false });
    });
}

/**
 * 회원 탈퇴 (비회원은 기록 모두 지우기. 다시 확인할 로그인 수단이 없어 바로 지운다). 구글 확인을 한 번 더 받고(버튼을 누를 때 바로 띄워야 팝업이 안 막힌다), 서버가 기록과 계정을 지운다.
 * 브라우저에서 직접 지우면 기록 삭제와 계정 삭제 사이에 다른 기기가 기록을 다시 만들 수 있어서 서버에 맡긴다.
 * 성공하면 이 브라우저의 기록도 지우고 true
 */
export async function deleteAccount(): Promise<boolean> {
  const user = fb?.auth.currentUser;
  if (!fb || !user) return false;
  set({ busy: true, error: null });
  try {
    const token = user.isAnonymous ? await user.getIdToken() : await freshIdToken();
    const res = await fetch("/api/account", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => {
      logApiError("account_delete", 0);
      throw new Error("인터넷 연결을 확인해 주세요.");
    });
    if (!res.ok) {
      logApiError("account_delete", res.status);
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? "탈퇴하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    }
    clearLocal();
    forgetGuest();
    await fb.A.signOut(fb.auth);
    return true;
  } catch (e) {
    set({ error: (e as Error).message });
    return false;
  } finally {
    set({ busy: false });
  }
}
