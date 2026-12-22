// 대화 API는 시작할 때 받은 열쇠(X-Session-Key)가 있어야 열린다.
// 시험마다 열쇠를 일일이 붙이지 않도록, supertest 요청에 자동으로 붙인다.
// - POST /api/sessions 응답(201)에서 sessionId → sessionKey를 기억한다
// - /api/sessions/:id 요청에 열쇠 헤더가 없으면 기억한 열쇠를 붙인다
// 열쇠 없이 보내는 시험은 헤더를 직접 넣는다 (빈 값이나 틀린 값도 "직접 넣은 것"으로 보고 건드리지 않는다).
import Test from "supertest/lib/test.js";
import { SESSION_KEY_HEADER } from "../../shared/types";

const keys = new Map<string, string>();

type Res = { status: number; body?: { sessionId?: unknown; sessionKey?: unknown } };
type Req = {
  url: string;
  method: string;
  get(name: string): string | undefined;
  set(name: string, value: string): unknown;
};

const proto = (Test as unknown as { prototype: { end(fn?: (err: unknown, res: Res) => void): unknown } }).prototype;
const end = proto.end;
proto.end = function (this: Req, fn?: (err: unknown, res: Res) => void) {
  const path = new URL(this.url, "http://x").pathname;
  const id = /^\/api\/sessions\/([^/]+)/.exec(path)?.[1];
  const key = id ? keys.get(id) : undefined;
  if (key && this.get(SESSION_KEY_HEADER) === undefined) this.set(SESSION_KEY_HEADER, key);
  const isStart = this.method === "POST" && path === "/api/sessions";
  return end.call(this, (err, res) => {
    const b = res?.body;
    if (isStart && res?.status === 201 && typeof b?.sessionId === "string" && typeof b.sessionKey === "string") {
      keys.set(b.sessionId, b.sessionKey);
    }
    fn?.(err, res);
  });
};
