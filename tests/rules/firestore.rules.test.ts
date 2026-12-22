// Firestore 보안 규칙 테스트: 에뮬레이터에서만 돈다 (npm run test:rules)
// 다른 계정으로 남의 기록을 읽거나 쓰거나 지울 수 없는지 확인한다.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
const record = () => ({ v: 1, progress: {}, collection: {}, updatedAt: serverTimestamp() });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8085 },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  // 사용자 B의 기록을 미리 넣어 둔다 (규칙을 건너뛰고)
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users/userB"), { v: 1, progress: { holiday: 2 }, collection: {}, updatedAt: new Date() });
  });
});

describe("Firestore 규칙: 남의 데이터", () => {
  it("내 문서는 읽고 쓸 수 있다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertSucceeds(setDoc(doc(db, "users/userA"), record()));
    await assertSucceeds(getDoc(doc(db, "users/userA")));
  });

  it("다른 계정(A)은 B의 문서를 읽을 수 없다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertFails(getDoc(doc(db, "users/userB")));
  });

  it("다른 계정은 B의 문서를 덮어쓰거나 지울 수 없다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertFails(setDoc(doc(db, "users/userB"), record()));
    await assertFails(deleteDoc(doc(db, "users/userB")));
  });

  it("비회원(익명) 계정도 남의 문서를 읽을 수 없다", async () => {
    const db = env.authenticatedContext("guest1", { firebase: { sign_in_provider: "anonymous" } }).firestore();
    await assertFails(getDoc(doc(db, "users/userB")));
  });

  it("로그인하지 않으면 아무 문서도 읽을 수 없다", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "users/userB")));
  });

  it("사용자 목록 전체를 조회할 수 없다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertFails(getDocs(collection(db, "users")));
  });

  it("관리 기록(adminLogs, stats)은 아무도 읽을 수 없다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertFails(getDocs(collection(db, "adminLogs")));
    await assertFails(getDocs(collection(db, "stats")));
  });

  it("내 문서에도 정해진 항목 밖의 값은 넣을 수 없다", async () => {
    const db = env.authenticatedContext("userA").firestore();
    await assertFails(setDoc(doc(db, "users/userA"), { ...record(), admin: true }));
  });
});
