import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/app";
import { adminFromEnv, eraseUser, parseAdminEmail, purgeGuests, type AdminBackend } from "../server/admin/firebase";
import type { ServiceLog } from "../shared/serviceLog";
import { Stats } from "../server/admin/stats";
import { dayKey, lastDays, memberSummary, stageSummary, type Counts } from "../shared/adminStats";
import { neutralJudgment } from "../server/engine/judgment";
import { recordUsage } from "../server/llm/usage";
import { isExpiredGuest, type AccessLog, type AdminUser } from "../shared/admin";

const user = (uid: string, email: string): AdminUser => ({ uid, guest: false, email, name: uid, createdAt: null, lastActiveAt: null });

const now = () => Date.now() / 1000;

const guest = (uid: string, lastActiveAt: string | null = null): AdminUser => ({ uid, guest: true, email: null, name: null, createdAt: null, lastActiveAt });

function setup(authTime = now(), more: AdminUser[] = [], serviceLog = false) {
  const users = [user("boss", "boss@example.com"), user("u1", "u1@example.com"), ...more];
  const calls: string[] = [];
  const saved: [string, Counts][] = [];
  const logs: AccessLog[] = [];
  const state = { logDown: false };
  const bundles: ServiceLog[][] = [];
  const backend: AdminBackend = {
    verify: async (t) => {
      if (t === "unverified") return { uid: "x", email: null, authTime };
      const u = users.find((x) => x.uid === t);
      if (!u) throw new Error("bad token");
      return { uid: u.uid, email: u.email?.toLowerCase() ?? null, authTime };
    },
    listUsers: async (p) => (calls.push(`list:${p ?? ""}`), { users, next: p ? null : "p2" }),
    getUser: async (uid) => users.find((x) => x.uid === uid) ?? null,
    getRecord: async (uid) => (uid === "u1" ? { progress: { salary: 2 }, collection: {}, secret: "x" } : null),
    allUsers: async () => (calls.push("all"), { users, partial: false }),
    allRecords: async () => [
      { uid: "u1", data: { progress: { salary: 2 } } },
      { uid: "boss", data: null },
      // 회원이 없는 문서는 세지 않아야 한다
      { uid: "D05-001", data: { progress: { salary: 1 } } },
    ],
    addCounts: async (day, d) => void saved.push([day, d]),
    getCounts: async (days) => days.map((d) => { const m = saved.filter((x) => x[0] === d); return m.length ? m.at(-1)![1] : null; }),
    addLog: async (l) => {
      if (state.logDown) throw new Error("down");
      logs.push(l);
    },
    getLogs: async () => [...logs].reverse(),
    addServiceLogs: async (l) => {
      if (state.logDown) throw new Error("down");
      bundles.push(l);
    },
    getServiceLogs: async () => [...bundles].reverse(),
    purgeServiceLogs: async () => {},
    deleteUser: async (uid) => void calls.push(`delete:${uid}`),
  };
  const app = createApp({
    judge: async () => ({ judgment: { ...neutralJudgment(), retreated: true }, fallback: false, cached: false }),
    act: async () => {
      recordUsage("actor", { inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0 });
      return { text: "네.", source: "llm", violations: [] };
    },
    serviceLog,
    admin: { backend, email: "boss@example.com" } });
  const as = (token: string | null, method: "get" | "delete", path: string) => {
    const r = request(app)[method](`/api/admin${path}`);
    return token ? r.set("Authorization", `Bearer ${token}`) : r;
  };
  return { as, calls, saved, app, logs, state, bundles };
}

describe("관리자 권한", () => {
  it("관리자는 이메일 하나만 받는다", () => {
    expect(parseAdminEmail(" Boss@Example.com ")).toBe("boss@example.com");
    for (const bad of [undefined, "", "a@example.com,b@example.com", "a@example.com b@example.com", "boss"]) {
      expect(parseAdminEmail(bad)).toBeNull();
    }
  });

  it("로그인한 지 5분이 지났으면 볼 수는 있어도 지울 수는 없다", async () => {
    const { as, calls } = setup(now() - 301);
    await as("boss", "get", "/users/u1").expect(200);
    await as("boss", "delete", "/users/u1").expect(401);
    expect(calls).toEqual([]);
  });

  it("설정이 없거나 키가 틀리면 기능이 꺼진다", async () => {
    expect(adminFromEnv({})).toBeNull();
    expect(adminFromEnv({ ADMIN_EMAIL: "a@example.com" })).toBeNull();
    expect(adminFromEnv({ FIREBASE_SERVICE_ACCOUNT: "{}" })).toBeNull();
    expect(adminFromEnv({ ADMIN_EMAIL: "a@example.com", FIREBASE_SERVICE_ACCOUNT: "{깨짐" })).toBeNull();
    await request(createApp({ admin: null })).get("/api/admin/users").set("Authorization", "Bearer boss").expect(404);
  });

  it("모든 주소를 비로그인 401, 일반 사용자·구글 로그인이 아닌 계정 403으로 막고 아무 일도 하지 않는다", async () => {
    const { as, calls } = setup();
    for (const [m, p] of [["get", "/me"], ["get", "/users"], ["get", "/overview"], ["get", "/logs"], ["get", "/service-logs"], ["get", "/users/u1"], ["delete", "/users/u1"]] as const) {
      await as(null, m, p).expect(401);
      await as("forged", m, p).expect(401);
      await as("u1", m, p).expect(403);
      await as("unverified", m, p).expect(403);
    }
    expect(calls).toEqual([]);
  });
});

describe("관리자 기능", () => {
  it("목록을 쪽으로 나눠 보고, 기록은 정해진 항목만 보여 준다", async () => {
    const { as, calls } = setup();
    const r = await as("boss", "get", "/users").expect(200);
    expect(r.body.users).toHaveLength(2);
    expect(r.headers["cache-control"]).toBe("no-store");
    await as("boss", "get", "/users?page=p2").expect(200);
    expect(calls).toEqual(["list:", "list:p2"]);
    const d = await as("boss", "get", "/users/u1").expect(200);
    expect(d.body).toMatchObject({ hasRecord: true, records: { progress: { salary: 2 }, collection: {} } });
    expect(JSON.stringify(d.body)).not.toContain("secret");
    await as("boss", "get", "/users/none").expect(404);
    await as("boss", "get", "/users/a.b").expect(400);
  });

  it("일반 사용자는 지우고, 관리자 계정은 지우지 않는다", async () => {
    const { as, calls } = setup();
    await as("boss", "delete", "/users/boss").expect(409);
    await as("boss", "delete", "/users/none").expect(404);
    expect(calls).toEqual([]);
    await as("boss", "delete", "/users/u1").expect(200);
    expect(calls).toEqual(["delete:u1"]);
  });
});

describe("접속기록", () => {
  it("회원 정보를 보거나 지우면 누가·언제·어디서·누구의·무엇을 남기고, 이름과 이메일은 남기지 않는다", async () => {
    const { as, logs } = setup();
    await as("boss", "get", "/overview").expect(200);
    await as("boss", "get", "/users/none").expect(404);
    await as("u1", "get", "/users").expect(403);
    expect(logs).toEqual([]);
    await as("boss", "get", "/users").expect(200);
    await as("boss", "get", "/users/u1").expect(200);
    await as("boss", "delete", "/users/u1").expect(200);
    expect(logs.map((l) => [l.admin, l.action, l.targets])).toEqual([
      ["boss", "list", ["boss", "u1"]],
      ["boss", "view", ["u1"]],
      ["boss", "delete", ["u1"]],
    ]);
    for (const l of logs) {
      expect(l.ip).toBeTruthy();
      expect(Date.parse(l.at)).toBeGreaterThan(0);
    }
    expect(JSON.stringify(logs)).not.toContain("@");
    expect((await as("boss", "get", "/logs").expect(200)).body[0].action).toBe("delete");
  });

  it("접속기록을 남기지 못하면 정보를 주지도, 지우지도 않는다", async () => {
    const { as, calls, state } = setup();
    state.logDown = true;
    const r = await as("boss", "get", "/users").expect(503);
    expect(JSON.stringify(r.body)).not.toContain("@");
    await as("boss", "get", "/users/u1").expect(503);
    await as("boss", "delete", "/users/u1").expect(503);
    expect(calls).toEqual(["list:"]);
  });
});

describe("비회원(익명) 계정", () => {
  const DAY = 86_400_000;
  const ago = (days: number, at = Date.now()) => new Date(at - days * DAY).toISOString();

  it("관리자 기능은 모두 403이고 아무 일도 하지 않는다", async () => {
    const { as, calls, logs } = setup(now(), [guest("g1")]);
    for (const [m, p] of [["get", "/me"], ["get", "/overview"], ["get", "/logs"], ["get", "/users"], ["get", "/users/u1"], ["delete", "/users/u1"]] as const)
      await as("g1", m, p).expect(403);
    expect([calls, logs]).toEqual([[], []]);
  });

  it("오래전에 만든 계정도 자기 것은 바로 지운다. 구글을 연결했거나 회원이면 다시 로그인해야 한다", async () => {
    const { app, calls } = setup(now() - 3600, [guest("g1")]);
    await request(app).delete("/api/account").set("Authorization", "Bearer g1").send({ uid: "u1" }).expect(200);
    await request(app).delete("/api/account").set("Authorization", "Bearer u1").expect(401);
    expect(calls).toEqual(["delete:g1"]);
  });

  it("90일 넘게 쓰지 않은 비회원만 지운다. 회원과 이용 시각을 모르는 계정은 남긴다", async () => {
    const t = Date.now();
    const list = [
      guest("old", ago(91, t)),
      guest("recent", ago(89, t)),
      guest("unknown"),
      guest("back", ago(91, t)),
      { ...user("member", "m@example.com"), lastActiveAt: ago(900, t) },
    ];
    const gone: string[] = [];
    const n = await purgeGuests(
      {
        listUsers: async (p) => (p ? { users: list.slice(3), next: null } : { users: list.slice(0, 3), next: "p2" }),
        // 목록을 읽은 뒤 돌아온 사람
        getUser: async (uid) => (uid === "back" ? guest("back", ago(0, t)) : list.find((u) => u.uid === uid) ?? null),
        deleteUser: async (uid) => void gone.push(uid),
      },
      t,
    );
    expect([n, gone]).toEqual([1, ["old"]]);
    expect(isExpiredGuest({ ...guest("x", ago(200, t)), email: "x@example.com" }, t)).toBe(false);
  });

  it("대시보드에서 회원과 비회원을 따로 센다", () => {
    expect(memberSummary([user("a", "a@example.com"), guest("g")], false, Date.now())).toMatchObject({ total: 1, guests: 1 });
  });
});

describe("회원 탈퇴", () => {
  const withdraw = (app: ReturnType<typeof setup>["app"], token?: string) => {
    const r = request(app).delete("/api/account");
    return token ? r.set("Authorization", `Bearer ${token}`) : r;
  };

  it("토큰 주인의 계정만 지운다 (요청에 다른 번호를 넣어도 무시)", async () => {
    const { app, calls } = setup();
    await withdraw(app, "u1").query({ uid: "boss" }).send({ uid: "boss" }).expect(200);
    expect(calls).toEqual(["delete:u1"]);
  });

  it("비로그인·가짜 토큰·오래된 로그인은 막고, 서비스 계정이 없으면 503", async () => {
    const { app, calls } = setup();
    await withdraw(app).expect(401);
    await withdraw(app, "forged").expect(401);
    const old = setup(now() - 301);
    await withdraw(old.app, "u1").expect(401);
    expect([...calls, ...old.calls]).toEqual([]);
    await withdraw(createApp({ admin: null }), "u1").expect(503);
  });

  it("잠금 → 기록 → 계정 순서로 지우고, 실패하면 잠금을 푼다", async () => {
    const run = async (failAt?: string) => {
      const log: string[] = [];
      const step = (n: string) => async () => {
        log.push(n);
        if (n === failAt) throw new Error("down");
      };
      const p = eraseUser({ setDisabled: (d) => step(d ? "lock" : "unlock")(), deleteRecord: step("record"), deleteAuth: step("auth") });
      if (failAt) await expect(p).rejects.toThrow("down");
      else await p;
      return log;
    };
    expect(await run()).toEqual(["lock", "record", "auth", "record"]);
    expect(await run("record")).toEqual(["lock", "record", "unlock"]);
    expect(await run("auth")).toEqual(["lock", "record", "auth", "unlock"]);
  });
});

describe("대시보드", () => {
  it("대화 횟수·완료·비용을 세고, 발언은 담지 않는다. 회원 전체 읽기는 5분 동안 한 번만", async () => {
    const { as, calls, saved, app } = setup();
    await request(app).post("/api/visit").expect(200);
    const start = () => request(app).post("/api/sessions").send({ scenarioId: "salary", personality: "rulebook", goalIndex: 0 }).expect(201);
    const url = `/api/sessions/${(await start()).body.sessionId}`;
    await start();
    await request(app).post(`${url}/call`).expect(200);
    await request(app).post(`${url}/call`).expect(200);
    await request(app).post(`${url}/turns`).send({ text: "비밀 발언 어쩔 수 없죠" }).expect(200);
    await request(app).post(`${url}/end`).expect(200);
    await request(app).post(`${url}/rewind`).send({ turn: 1 }).expect(200);
    await request(app).post(`${url}/turns`).send({ text: "비밀 발언 어쩔 수 없죠" }).expect(200);
    await request(app).post(`${url}/end`).expect(200);
    const r = (await as("boss", "get", "/overview").expect(200)).body;
    const today = r.days.at(-1);
    expect(r.days).toHaveLength(7);
    // 되감은 시도는 완료로 다시 세지 않고, 통화는 대화마다 한 번
    expect(today.counts).toMatchObject({ visits: 1, starts: 2, finishes: 1, rewinds: 1, calls: 1, aiCalls: 2, aiInput: 2_000_000 });
    expect(today.scenarios).toEqual({ salary: 2 });
    expect(today.costUsd).toBeCloseTo(3);
    expect(r.members.total).toBe(2);
    expect(r.stages).toEqual([{ scenarioId: "salary", reached: [1, 1, 0] }]);
    expect(JSON.stringify([saved, r])).not.toContain("비밀");
    await as("boss", "get", "/overview").expect(200);
    expect(calls.filter((c) => c === "all")).toHaveLength(1);
  });

  it("저장에 실패하면 잃지 않고 다음에 다시 저장한다. 직접 만든 상황은 custom으로만 센다", async () => {
    const saved: Counts[] = [];
    let fail = true;
    const s = new Stats(async (_d, c) => {
      if (fail) throw new Error("down");
      saved.push(c);
    });
    s.start("custom-abc");
    await s.flush();
    s.start("custom-def");
    fail = false;
    await s.flush();
    await s.flush();
    expect(saved).toEqual([{ starts: 2, scenarios: { custom: 2 } }]);
  });

  it("날짜는 한국 시간, 7일 안의 가입·접속, 단계는 아래 단계도 함께 센다", () => {
    const now = Date.parse("2026-12-21T15:30:00Z");
    expect(dayKey(now)).toBe("2026-12-22");
    expect(lastDays(now, 2)).toEqual(["2026-12-21", "2026-12-22"]);
    const u = { ...user("a", "a@example.com"), createdAt: "2026-12-01T00:00:00Z", lastActiveAt: "2026-12-20T00:00:00Z" };
    expect(memberSummary([u], true, now)).toEqual({ total: 1, guests: 0, newWeek: 0, activeWeek: 1, partial: true });
    expect(stageSummary([{ progress: { a: 3 }, collection: {} }, { progress: { a: 1 }, collection: {} }])).toEqual([
      { scenarioId: "a", reached: [2, 1, 1] },
    ]);
  });
});

describe("이용 로그", () => {
  const log = (event: string, level: string, code?: string) => ({ event, level, page: "chat", occurredAt: new Date().toISOString(), durationMs: 5, code });

  it("꺼져 있으면 받지 않고, 관리자에게 꺼졌다고 알린다", async () => {
    const { as, app, bundles } = setup();
    await request(app).post("/api/logs").send(log("page_view", "info")).expect(404);
    expect((await as("boss", "get", "/service-logs").expect(200)).body).toEqual({ enabled: false, logs: [] });
    expect(bundles).toEqual([]);
  });

  it("받은 로그를 묶어서 한 번에 저장하고, 최근 것부터 보여 준다. 오류만 고를 수 있다", async () => {
    const { as, app, bundles } = setup(now(), [], true);
    await request(app).post("/api/logs").send(log("page_view", "info")).expect(204);
    await request(app).post("/api/logs").send(log("api_error", "error", "turn:502")).expect(204);
    expect(bundles).toHaveLength(0);
    const all = (await as("boss", "get", "/service-logs").expect(200)).body;
    expect(all.enabled).toBe(true);
    expect(all.logs.map((l: ServiceLog) => l.event)).toEqual(["api_error", "page_view"]);
    expect(bundles).toHaveLength(1);
    // 정해 둔 항목만 저장한다 (IP, 계정 번호 없음)
    expect(Object.keys(bundles[0]![0]!).sort()).toEqual(["at", "code", "durationMs", "event", "level", "page"]);
    expect((await as("boss", "get", "/service-logs?errors=1").expect(200)).body.logs).toEqual([expect.objectContaining({ code: "turn:502" })]);
    await as("u1", "get", "/service-logs").expect(403);
  });

  it("틀린 값과 다른 사이트의 요청은 저장하지 않는다", async () => {
    const { as, app } = setup(now(), [], true);
    await request(app).post("/api/logs").send({ ...log("page_view", "info"), text: "내가 한 말" }).expect(400);
    await request(app).post("/api/logs").type("text/plain").send(JSON.stringify(log("page_view", "info"))).expect(400);
    await request(app).post("/api/logs").set("Sec-Fetch-Site", "cross-site").send(log("page_view", "info")).expect(403);
    expect((await as("boss", "get", "/service-logs").expect(200)).body.logs).toEqual([]);
  });

  it("저장에 실패해도 잃지 않고, 다음에 다시 저장한다", async () => {
    const { as, app, bundles, state } = setup(now(), [], true);
    await request(app).post("/api/logs").send(log("page_view", "info")).expect(204);
    state.logDown = true;
    await as("boss", "get", "/service-logs").expect(200);
    expect(bundles).toEqual([]);
    state.logDown = false;
    expect((await as("boss", "get", "/service-logs").expect(200)).body.logs).toHaveLength(1);
  });
});
