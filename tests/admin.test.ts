import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/app";
import { adminFromEnv, parseAdminEmail, type AdminBackend } from "../server/admin/firebase";
import type { AdminUser } from "../shared/admin";

const user = (uid: string, email: string): AdminUser => ({ uid, email, name: uid, createdAt: null, lastSignInAt: null });

const now = () => Date.now() / 1000;

function setup(authTime = now()) {
  const users = [user("boss", "boss@example.com"), user("u1", "u1@example.com")];
  const calls: string[] = [];
  const backend: AdminBackend = {
    verify: async (t) => {
      if (t === "unverified") return { uid: "x", email: null, authTime };
      const u = users.find((x) => x.uid === t);
      if (!u) throw new Error("bad token");
      return { uid: u.uid, email: u.email!.toLowerCase(), authTime };
    },
    listUsers: async (p) => (calls.push(`list:${p ?? ""}`), { users, next: p ? null : "p2" }),
    getUser: async (uid) => users.find((x) => x.uid === uid) ?? null,
    getRecord: async (uid) => (uid === "u1" ? { progress: { salary: 2 }, collection: {}, secret: "x" } : null),
    deleteUser: async (uid) => void calls.push(`delete:${uid}`),
  };
  const app = createApp({ admin: { backend, email: "boss@example.com" } });
  const as = (token: string | null, method: "get" | "delete", path: string) => {
    const r = request(app)[method](`/api/admin${path}`);
    return token ? r.set("Authorization", `Bearer ${token}`) : r;
  };
  return { as, calls };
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
    for (const [m, p] of [["get", "/me"], ["get", "/users"], ["get", "/users/u1"], ["delete", "/users/u1"]] as const) {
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
