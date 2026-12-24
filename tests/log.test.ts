import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PER_DAY, ServiceLogs } from "../server/admin/serviceLogs";
import { DEFAULT_LIMITS, RateLimiter } from "../server/ratelimit";
import { parseLog } from "../shared/serviceLog";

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

describe("받는 쪽: 한도", () => {
  it("하루 한도를 넘거나, 저장이 계속 실패해 쌓이면 더 받지 않는다", async () => {
    const b = parseLog(ok, NOW)!;
    let t = NOW;
    const saved: number[] = [];
    const s = new ServiceLogs({ addServiceLogs: async (l) => void saved.push(l.length), getServiceLogs: async () => [] }, () => t);
    let n = 0;
    while (s.add(b)) if (++n % 500 === 0) await s.flush();
    expect(n).toBe(MAX_PER_DAY);
    expect(Math.max(...saved)).toBeLessThanOrEqual(200);
    t += 86_400_000;
    expect(s.add(b)).toBe(true);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = new ServiceLogs({ addServiceLogs: async () => Promise.reject(new Error("down")), getServiceLogs: async () => [] });
    n = 0;
    while (down.add(b)) if (++n % 100 === 0) await down.flush();
    expect(n).toBe(1000);
    vi.restoreAllMocks();
  });

  it("IP마다 횟수를 제한한다", () => {
    const l = new RateLimiter({ ...DEFAULT_LIMITS, enabled: true });
    for (let i = 0; i < DEFAULT_LIMITS.perIp.log; i++) expect(l.check("log", "a")).toBeNull();
    expect(l.check("log", "a")).not.toBeNull();
    expect(l.check("log", "b")).toBeNull();
  });
});

describe("보내는 쪽: sendLog", () => {
  const URL_ = "/api/logs";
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
    vi.stubEnv("VITE_SERVICE_LOG", "1");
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

  it("꺼 두면 보내지 않는다", async () => {
    vi.stubEnv("VITE_SERVICE_LOG", "");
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
