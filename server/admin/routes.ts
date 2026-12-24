// 관리자 API: 가입자 목록 · 기록 보기 · 삭제. 모든 주소가 관리자 확인을 먼저 거친다.
// 회원 탈퇴 API(accountRouter)도 같은 서비스 계정을 쓰므로 여기에 둔다.

import { Router, type Request, type Response } from "express";
import { parseRecords } from "../../shared/records";
import type { AccessLog, AdminUserDetail, AdminUserList } from "../../shared/admin";
import { lastDays, memberSummary, stageSummary, toDayStats, type AdminOverview } from "../../shared/adminStats";
import { costUsd } from "../llm/usage";
import type { Stats } from "./stats";
import type { AdminBackend, AdminDeps } from "./firebase";
import type { ServiceLogList } from "../../shared/serviceLog";
import type { ServiceLogs } from "./serviceLogs";

type Fail = (status: number, message: string) => Error;
/** 삭제하려면 이 시간 안에 구글 로그인을 다시 했어야 한다 (열어 둔 화면이나 훔친 토큰으로 지우지 못하게) */
const FRESH_SEC = 5 * 60;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const isFresh = (authTime: number) => Date.now() / 1000 - authTime <= FRESH_SEC;

/** 로그인 토큰의 주인을 확인한다 */
async function whoIs(req: Request, backend: AdminBackend, fail: Fail) {
  const token = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "")?.[1];
  if (!token) throw fail(401, "로그인이 필요해요");
  try {
    return await backend.verify(token);
  } catch {
    throw fail(401, "다시 로그인해 주세요");
  }
}

/** 회원 탈퇴. 지울 계정은 요청 내용이 아니라 토큰에서만 정하므로 자기 계정만 지울 수 있다 */
export function accountRouter(admin: AdminDeps | null, fail: Fail): Router {
  const r = Router();
  r.delete("/", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!admin) throw fail(503, "지금은 탈퇴를 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요");
    const who = await whoIs(req, admin.backend, fail);
    // 비회원은 다시 로그인할 수단이 없다. 토큰이 아니라 지금 계정 상태로 확인한다 (구글을 연결했으면 다시 로그인해야 한다)
    if (!isFresh(who.authTime) && !(await admin.backend.getUser(who.uid))?.guest) throw fail(401, "탈퇴하려면 구글 로그인을 다시 해 주세요");
    await admin.backend.deleteUser(who.uid);
    res.json({ ok: true });
  });
  return r;
}

export function adminRouter(
  admin: AdminDeps | null,
  fail: Fail,
  stats: Stats,
  limit: () => AdminOverview["limit"],
  serviceLogs: ServiceLogs,
): Router {
  const r = Router();
  if (!admin) return r;
  const { backend, email } = admin;

  r.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const who = await whoIs(req, backend, fail);
    if (who.email !== email) throw fail(403, "관리자만 볼 수 있어요");
    res.locals.adminUid = who.uid;
    res.locals.authTime = who.authTime;
    next();
  });

  const uidOf = (req: Request) => {
    const uid = String(req.params.uid);
    if (!UID.test(uid)) throw fail(400, "사용자 번호가 올바르지 않습니다");
    return uid;
  };

  /** 회원 정보를 내보내거나 지우기 전에 접속기록을 남긴다. 남기지 못하면 진행하지 않는다 */
  const record = async (req: Request, res: Response, action: AccessLog["action"], targets: string[]) => {
    try {
      await backend.addLog({
        at: new Date().toISOString(),
        admin: res.locals.adminUid,
        ip: req.ip ?? "unknown",
        action,
        targets,
      });
    } catch {
      throw fail(503, "접속기록을 남기지 못해 멈췄어요. 잠시 뒤 다시 시도해 주세요");
    }
  };

  r.get("/logs", async (_req, res) => {
    res.json(await backend.getLogs());
  });

  // 이용 로그에는 회원 정보가 없어서 접속기록을 남기지 않는다
  r.get("/service-logs", async (req, res) => {
    const body: ServiceLogList = { enabled: serviceLogs.enabled, logs: await serviceLogs.recent(req.query.errors === "1") };
    res.json(body);
  });

  r.get("/me", (_req, res) => {
    res.json({ admin: true });
  });

  // 회원·기록 전체 읽기는 5분 동안 기억한다 (새로 고침을 눌러도 Firestore 읽기가 늘지 않게)
  let cached: { at: number; members: AdminOverview["members"]; stages: AdminOverview["stages"] } | null = null;
  r.get("/overview", async (_req, res) => {
    const now = Date.now();
    await stats.flush();
    if (!cached || now - cached.at > 5 * 60_000) {
      const [all, records] = await Promise.all([backend.allUsers(), backend.allRecords()]);
      // 회원이 없는 문서(테스트로 직접 만든 것 등)는 단계 통계에서 뺀다
      const uids = new Set(all.users.map((u) => u.uid));
      cached = {
        at: now,
        members: memberSummary(all.users, all.partial, now),
        stages: stageSummary(records.filter((r) => uids.has(r.uid)).map((r) => parseRecords(r.data))),
      };
    }
    const days = lastDays(now);
    const raw = await backend.getCounts(days);
    const cost = (inputTokens: number, outputTokens: number) =>
      costUsd({ calls: 0, inputTokens, outputTokens, thinkingTokens: 0 });
    const body: AdminOverview = {
      members: cached.members,
      stages: cached.stages,
      days: days.map((d, i) => toDayStats(d, raw[i], cost)),
      limit: limit(),
    };
    res.json(body);
  });

  r.get("/users", async (req, res) => {
    const page = typeof req.query.page === "string" && req.query.page ? req.query.page : undefined;
    const body: AdminUserList = await backend.listUsers(page);
    await record(req, res, "list", body.users.map((u) => u.uid));
    res.json(body);
  });

  r.get("/users/:uid", async (req, res) => {
    const uid = uidOf(req);
    const [user, raw] = await Promise.all([backend.getUser(uid), backend.getRecord(uid)]);
    if (!user) throw fail(404, "없는 사용자입니다");
    await record(req, res, "view", [uid]);
    const body: AdminUserDetail = { user, records: parseRecords(raw), hasRecord: raw !== null };
    res.json(body);
  });

  r.delete("/users/:uid", async (req, res) => {
    const uid = uidOf(req);
    if (!isFresh(res.locals.authTime)) throw fail(401, "삭제하려면 구글 로그인을 다시 해 주세요");
    const user = await backend.getUser(uid);
    if (!user) throw fail(404, "없는 사용자입니다");
    if (uid === res.locals.adminUid || user.email?.toLowerCase() === email) {
      throw fail(409, "관리자 계정은 여기서 지울 수 없어요");
    }
    await record(req, res, "delete", [uid]);
    await backend.deleteUser(uid);
    cached = null;
    res.json({ ok: true });
  });

  return r;
}
