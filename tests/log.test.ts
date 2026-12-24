import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientHash, handleLog, parseLog, type Env } from "../supabase/functions/service-log/handler";

const NOW = Date.parse("2026-12-24T03:00:00.000Z");
const ok = { event: "page_view", level: "info", page: "intro", occurredAt: "2026-12-24T02:59:59.000Z" };

describe("받는 쪽: 입력값 검증", () => {
  it("정해 둔 값은 통과한다", () => {
    expect(parseLog(ok, NOW)).toMatchObject(ok);
    expect(parseLog({ ...ok, event: "api_error", level: "error", code: "turn:502", durationMs: 1200 }, NOW)).not.toBeNull();
    expect(parseLog({ ...ok, event: "program_error", level: "error", code: "TypeError" }, NOW)).not.toBeNull();
  });

  it.each([
    ["없는 이벤트", { ...ok, event: "drop_table" }],
    ["없는 레벨", { ...ok, level: "debug" }],
    ["없는 화면", { ...ok, page: "/secret?token=1" }],
    ["모르는 칸", { ...ok, message: "연봉 올려 주세요" }],
    ["code에 넣은 글", { ...ok, event: "program_error", code: "홍길동 010-1234-5678" }],
    ["code가 필요 없는 이벤트", { ...ok, code: "turn:502" }],
    ["없는 요청 이름", { ...ok, event: "api_error", code: "password:500" }],
    ["음수 시간", { ...ok, durationMs: -1 }],
    ["너무 긴 시간", { ...ok, durationMs: 600_001 }],
    ["글자로 된 시간", { ...ok, durationMs: "5" }],
    ["엉뚱한 시각", { ...ok, occurredAt: "어제" }],
    ["배열", [ok]],
    ["null", null],
  ])("거절: %s", (_name, body) => expect(parseLog(body, NOW)).toBeNull());

  it("시계가 크게 어긋난 브라우저는 서버 시각으로 바꾼다", () => {
    expect(parseLog({ ...ok, occurredAt: "2020-01-01T00:00:00.000Z" }, NOW)?.occurredAt).toBe("2026-12-24T03:00:00.000Z");
  });
});

describe("받는 쪽: 요청 처리", () => {
  const SITE = "https://site.example";
  const env: Env = {
    LOG_ALLOWED_ORIGINS: SITE,
    LOG_IP_SALT: "salt",
    SUPABASE_URL: "https://db.example",
    SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}',
  };
  const req = (body: unknown = ok, origin = SITE, method = "POST") =>
    new Request("https://fn.example", {
      method,
      headers: { Origin: origin, "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
      body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    });
  const db = (result: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(result, { status }));

  it("저장하면 204. IP 원문은 데이터베이스로 보내지 않고, 새 키는 apikey로만 보낸다", async () => {
    const f = db(true);
    const res = await handleLog(req(), env, f, NOW);
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    const init = f.mock.calls[0]![1]!;
    expect(String(init.body)).not.toContain("203.0.113.9");
    expect(init.headers).toMatchObject({ apikey: "sb_secret_x" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });

  it("다른 사이트, 다른 방식, 틀린 값, 큰 본문은 데이터베이스까지 가지 않는다", async () => {
    const f = db(true);
    expect((await handleLog(req(ok, "https://evil.example"), env, f, NOW)).status).toBe(403);
    expect((await handleLog(req(ok, SITE, "GET"), env, f, NOW)).status).toBe(405);
    expect((await handleLog(req("{"), env, f, NOW)).status).toBe(400);
    expect((await handleLog(req({ ...ok, text: "내 말" }), env, f, NOW)).status).toBe(400);
    expect((await handleLog(req("x".repeat(600)), env, f, NOW)).status).toBe(413);
    expect((await handleLog(req(ok, SITE, "OPTIONS"), env, f, NOW)).status).toBe(204);
    expect(f).not.toHaveBeenCalled();
  });

  it("한도를 넘으면 429, 저장 실패나 빠진 설정은 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handleLog(req(), env, db(false), NOW)).status).toBe(429);
    expect((await handleLog(req(), env, db({}, 500), NOW)).status).toBe(503);
    expect((await handleLog(req(), { ...env, LOG_IP_SALT: undefined }, db(true), NOW)).status).toBe(503);
    vi.restoreAllMocks();
  });

  it("IP 해시는 날마다 달라진다", async () => {
    const a = await clientHash("1.2.3.4", "salt", NOW);
    expect(await clientHash("1.2.3.4", "salt", NOW + 1000)).toBe(a);
    expect(await clientHash("1.2.3.4", "salt", NOW + 86_400_000)).not.toBe(a);
    expect(await clientHash("1.2.3.5", "salt", NOW)).not.toBe(a);
  });
});

describe("보내는 쪽: sendLog", () => {
  const URL_ = "https://fn.example/service-log";
  let logs: Record<string, unknown>[];
  /** /api 요청은 api가, 로그 요청은 log가 답한다 */
  function stub(log: () => Promise<Response>, api: () => Promise<Response> = async () => Response.json([])) {
    logs = [];
    vi.stubGlobal("fetch", (u: string, init: RequestInit) => {
      if (u !== URL_) return api();
      logs.push(JSON.parse(String(init.body)));
      return log();
    });
  }
  const saved = async () => new Response(null, { status: 204 });

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_LOG_URL", URL_);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("보내는 내용은 모두 받는 쪽 검증을 통과한다", async () => {
    stub(saved);
    const { logPage, logApiError, logProgramError, sendLog } = await import("../src/log");
    logPage("chat");
    sendLog("turn_completed", { durationMs: 12.7 });
    logApiError("turn", 502, 900);
    logApiError("speech", 0);
    logProgramError(new TypeError("비밀"));
    logProgramError("글자로 던진 오류");
    expect(logs).toHaveLength(6);
    for (const l of logs) expect(parseLog(l, Date.now()), JSON.stringify(l)).not.toBeNull();
    expect(JSON.stringify(logs)).not.toMatch(/비밀|글자로/);
  });

  it("주소가 없으면 보내지 않는다", async () => {
    vi.stubEnv("VITE_LOG_URL", "");
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    (await import("../src/log")).sendLog("page_view");
    expect(f).not.toHaveBeenCalled();
  });

  it("요청의 성공과 실패를 남기되, 대화 번호와 내가 한 말은 남기지 않는다", async () => {
    stub(saved, async () => Response.json({ error: "서버 문구" }, { status: 502 }));
    const { api } = await import("../src/api");
    await expect(api.turn("sess-1234", "연봉 올려 주세요", 1)).rejects.toThrow("서버 문구");
    expect(logs).toEqual([expect.objectContaining({ event: "api_error", level: "error", code: "turn:502" })]);
    stub(saved, async () => Response.json({ reply: "네" }));
    await api.turn("sess-1234", "연봉 올려 주세요", 1);
    expect(logs).toEqual([expect.objectContaining({ event: "turn_completed", level: "info" })]);
    expect(JSON.stringify(logs)).not.toMatch(/sess-1234|연봉|네/);
  });

  it("로그가 실패하거나 fetch가 바로 던져도 기능은 그대로이고, 한동안 쉰다", async () => {
    stub(async () => Promise.reject(new Error("down")), async () => Response.json([]));
    const { api } = await import("../src/api");
    const { sendLog } = await import("../src/log");
    sendLog("page_view");
    await new Promise((r) => setTimeout(r));
    sendLog("page_view");
    expect(logs).toHaveLength(1);
    await expect(api.scenarios()).resolves.toEqual([]);
    vi.resetModules();
    vi.stubGlobal("fetch", () => {
      throw new Error("막힘");
    });
    const again = await import("../src/log");
    expect(() => again.sendLog("page_view")).not.toThrow();
  });

  it("같은 오류가 되풀이되면 한 번만 보낸다", async () => {
    stub(saved);
    const { logProgramError } = await import("../src/log");
    for (let i = 0; i < 50; i++) logProgramError(new TypeError());
    expect(logs).toHaveLength(1);
  });
});
