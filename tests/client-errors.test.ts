import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("화면 쪽 요청", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("서버가 응답하지 않으면 시간 제한 뒤에 안내한다", async () => {
    vi.stubGlobal("fetch", (_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("abort")))));
    const { api, TIMEOUT_MS } = await import("../src/api");
    let message = "";
    const done = api.turn("s1", "안녕하세요", 1).catch((e: Error) => (message = e.message));
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS.ai - 1);
    expect(message).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(message).toContain("너무 오래 걸려요");
  });

  it("본문을 받다가 멈춰도 시간 제한이 걸리고, 빈 응답을 성공으로 넘기지 않는다", async () => {
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => ({
      ok: true,
      status: 200,
      json: () => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("abort")))),
    }));
    const { api, TIMEOUT_MS } = await import("../src/api");
    const done = expect(api.scenarios()).rejects.toMatchObject({ status: 0, message: expect.stringContaining("너무 오래") });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS.normal);
    await done;
  });

  it("연결 실패는 인터넷 안내, 성공하면 예약한 시간 제한을 치운다", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    const { api } = await import("../src/api");
    await expect(api.scenarios()).rejects.toMatchObject({ status: 0, message: expect.stringContaining("인터넷 연결") });
    vi.stubGlobal("fetch", async () => Response.json([]));
    await expect(api.scenarios()).resolves.toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("계정 저장 실패 안내", () => {
  async function account(runTransaction: () => Promise<unknown>, signInWithPopup?: () => Promise<unknown>) {
    const user = { uid: "u1", isAnonymous: !signInWithPopup, displayName: null, email: null, getIdToken: async () => "t" };
    const auth = { currentUser: user };
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("fetch", async () => Response.json({ firebase: { apiKey: "k" } }));
    vi.doMock("firebase/app", () => ({ initializeApp: () => ({}) }));
    vi.doMock("firebase/auth", () => ({ getAuth: () => auth, onAuthStateChanged: () => {}, signInWithPopup, GoogleAuthProvider: class { setCustomParameters() {} } }));
    vi.doMock("firebase/firestore", () => ({ getFirestore: () => ({}), doc: () => ({}), runTransaction }));
    // 화면 없이 상태만 읽는다
    vi.doMock("react", () => ({ useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));
    const m = await import("../src/account");
    await m.startGuest(); // 설정을 다 읽을 때까지 기다린다 (이미 로그인돼 있어 새로 만들지 않는다)
    return m;
  }

  it("실패하면 saveError를 남기고, 다시 저장하면 지운다", async () => {
    let fail = true;
    const m = await account(async () => {
      if (fail) throw { code: "unavailable" };
      return { progress: {}, collection: {} };
    });
    m.saveToAccount();
    await vi.waitFor(() => expect(m.useAccount()).toMatchObject({ busy: false, saveError: "인터넷 연결을 확인해 주세요." }));
    fail = false;
    m.saveToAccount();
    await vi.waitFor(() => expect(m.useAccount()).toMatchObject({ busy: false, saveError: null }));
  });

  it("저장이 끝나지 않으면 기다리다 알리고, 늦게 끝나면 안내를 지운다", async () => {
    let finish = (_: unknown) => {};
    const m = await account(() => new Promise((r) => (finish = r)));
    vi.useFakeTimers();
    m.saveToAccount();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(m.useAccount()).toMatchObject({ busy: false, saveError: "인터넷 연결을 확인해 주세요." });
    finish({ progress: {}, collection: {} });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.useAccount().saveError).toBeNull();
  });

  it("로그인 창이 떠 있는 동안 다시 눌러도 창을 또 띄우지 않고, 오래 걸리면 다시 누를 수 있다", async () => {
    const closes: ((e: unknown) => void)[] = [];
    const popup = vi.fn(() => new Promise((_, reject) => closes.push(reject)));
    const m = await account(async () => ({}), popup);
    vi.useFakeTimers();
    void m.signIn();
    void m.signIn();
    expect(popup).toHaveBeenCalledTimes(1);
    expect(m.useAccount().signingIn).toBe(true);
    await vi.advanceTimersByTimeAsync(15_000);
    void m.signIn();
    expect(popup).toHaveBeenCalledTimes(2);
    // 앞의 창이 취소된 것은 알리지 않고, 뒤의 창이 닫히면 알린다
    closes[0]!({ code: "auth/cancelled-popup-request" });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.useAccount()).toMatchObject({ signingIn: true, error: null });
    closes[1]!({ code: "auth/popup-closed-by-user" });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.useAccount()).toMatchObject({ signingIn: false, error: "로그인을 취소했어요." });
  });
});

describe("브라우저 저장 실패", () => {
  it("막히면 기억하고, 같은 기록이 다시 저장되면 지운다", async () => {
    let full = true;
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        if (full) throw new DOMException("full", "QuotaExceededError");
      },
    });
    const { localSaveFailed } = await import("../src/storage");
    const { storeProgress } = await import("../src/progress");
    expect(localSaveFailed()).toBe(false);
    storeProgress({ salary: 1 });
    expect(localSaveFailed()).toBe(true);
    full = false;
    storeProgress({ salary: 1 });
    expect(localSaveFailed()).toBe(false);
  });
});
