import type { Records } from "./records";

export interface AdminUser {
  uid: string;
  /** 비회원(익명) 계정: 로그인 수단이 하나도 없다 */
  guest: boolean;
  name: string | null;
  email: string | null;
  createdAt: string | null;
  /** 마지막으로 접속한 때 (로그인 상태로 다시 연 것 포함) */
  lastActiveAt: string | null;
}
/** 비회원 계정 보관: 마지막으로 이용한 뒤 90일 */
export const GUEST_KEEP_MS = 90 * 86_400_000;

/** 지워도 되는 비회원 계정인지. 회원이거나 마지막 이용 시각을 모르면 절대 지우지 않는다 */
export function isExpiredGuest(u: AdminUser, now: number): boolean {
  if (!u.guest || u.email || u.name) return false;
  const last = Date.parse(u.lastActiveAt ?? u.createdAt ?? "");
  return Number.isFinite(last) && now - last > GUEST_KEEP_MS;
}

/** 관리자가 개인정보를 본 기록. 이름·이메일은 담지 않고 번호만 남긴다 */
export interface AccessLog {
  /** 시각 (ISO) */
  at: string;
  /** 관리자 번호 */
  admin: string;
  ip: string;
  action: "list" | "view" | "delete";
  /** 정보를 본 회원 번호들 */
  targets: string[];
}
export interface AdminUserList {
  users: AdminUser[];
  /** 다음 쪽 번호표 (없으면 끝) */
  next: string | null;
}
export interface AdminUserDetail {
  user: AdminUser;
  records: Records;
  hasRecord: boolean;
}
