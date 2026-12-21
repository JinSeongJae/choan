import type { Records } from "./records";

export interface AdminUser {
  uid: string;
  name: string | null;
  email: string | null;
  createdAt: string | null;
  /** 마지막으로 접속한 때 (로그인 상태로 다시 연 것 포함) */
  lastActiveAt: string | null;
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
