// 관리자 API: 가입자 목록 · 기록 보기 · 삭제. 모든 주소가 관리자 확인을 먼저 거친다.

import { Router, type Request } from "express";
import { parseRecords } from "../../shared/records";
import type { AdminUserDetail, AdminUserList } from "../../shared/admin";
import type { AdminDeps } from "./firebase";

type Fail = (status: number, message: string) => Error;
/** 삭제하려면 이 시간 안에 구글 로그인을 다시 했어야 한다 (열어 둔 화면이나 훔친 토큰으로 지우지 못하게) */
const FRESH_SEC = 5 * 60;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

export function adminRouter(admin: AdminDeps | null, fail: Fail): Router {
  const r = Router();
  if (!admin) return r;
  const { backend, email } = admin;

  r.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const token = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw fail(401, "로그인이 필요해요");
    let who;
    try {
      who = await backend.verify(token);
    } catch {
      throw fail(401, "다시 로그인해 주세요");
    }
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

  r.get("/me", (_req, res) => {
    res.json({ admin: true });
  });

  r.get("/users", async (req, res) => {
    const page = typeof req.query.page === "string" && req.query.page ? req.query.page : undefined;
    const body: AdminUserList = await backend.listUsers(page);
    res.json(body);
  });

  r.get("/users/:uid", async (req, res) => {
    const uid = uidOf(req);
    const [user, raw] = await Promise.all([backend.getUser(uid), backend.getRecord(uid)]);
    if (!user) throw fail(404, "없는 사용자입니다");
    const body: AdminUserDetail = { user, records: parseRecords(raw), hasRecord: raw !== null };
    res.json(body);
  });

  r.delete("/users/:uid", async (req, res) => {
    const uid = uidOf(req);
    if (!(Date.now() / 1000 - res.locals.authTime <= FRESH_SEC)) throw fail(401, "삭제하려면 구글 로그인을 다시 해 주세요");
    const user = await backend.getUser(uid);
    if (!user) throw fail(404, "없는 사용자입니다");
    if (uid === res.locals.adminUid || user.email?.toLowerCase() === email) {
      throw fail(409, "관리자 계정은 여기서 지울 수 없어요");
    }
    await backend.deleteUser(uid);
    // 누가 누구를 지웠는지 번호로만 남긴다 (이름·이메일은 남기지 않음)
    console.log(`[admin] 사용자 삭제: ${uid} (관리자 ${res.locals.adminUid})`);
    res.json({ ok: true });
  });

  return r;
}
