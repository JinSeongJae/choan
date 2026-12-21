import type { Records } from "./records";

export interface AdminUser {
  uid: string;
  name: string | null;
  email: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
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
