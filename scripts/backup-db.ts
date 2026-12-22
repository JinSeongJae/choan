// Firestore 전체와 Firebase 로그인 계정 목록을 내 컴퓨터에 JSON으로 백업한다.
//
// 실행 예:
//   npx tsx scripts/backup-db.ts --key C:/경로/서비스계정키.json
//   npx tsx scripts/backup-db.ts --key 키.json --out D:/백업 --keep 5
//
// --key  : Firebase 서비스 계정 키(JSON) 파일. 없으면 환경 변수 FIREBASE_SERVICE_ACCOUNT(JSON 문자열)를 쓴다
// --out  : 백업을 둘 폴더 (기본: 저장소 바깥의 ../tough-talk-rehearsal-backups). 저장소는 공개이므로 안에 두지 않는다
// --keep : 남길 백업 개수 (기본 5). 이 스크립트가 만든 오래된 백업 폴더부터 지운다.
//          백업에는 탈퇴한 회원의 정보도 남으므로 오래 쌓아 두지 않는다
//
// 백업에는 이름·이메일 같은 개인정보가 들어 있다. 다른 곳에 올리거나 보내지 않는다.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import {
  DocumentReference,
  GeoPoint,
  getFirestore,
  Timestamp,
  type CollectionReference,
} from "firebase-admin/firestore";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const repoRoot = resolve(import.meta.dirname, "..");
const outRoot = resolve(arg("out") ?? join(repoRoot, "..", "tough-talk-rehearsal-backups"));
const keep = Math.max(1, Number(arg("keep") ?? 5) || 5);
if (outRoot === repoRoot || outRoot.startsWith(repoRoot + "\\") || outRoot.startsWith(repoRoot + "/")) {
  throw new Error("백업 폴더가 저장소 안에 있습니다. 저장소는 공개이므로 바깥 폴더를 고르세요");
}

const keyPath = arg("key");
const raw = keyPath ? readFileSync(keyPath, "utf8") : process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw?.trim()) {
  throw new Error("서비스 계정 키가 없습니다. --key 키파일.json 을 주거나 FIREBASE_SERVICE_ACCOUNT를 설정하세요");
}
const app = initializeApp({ credential: cert(JSON.parse(raw)) }, "backup");
const db = getFirestore(app);

/** Firestore 값을 JSON으로 바꾼다. 타임스탬프 같은 특수 값은 종류를 표시해 되살릴 수 있게 한다 */
function plain(v: unknown): unknown {
  if (v instanceof Timestamp) return { __type: "timestamp", value: v.toDate().toISOString() };
  if (v instanceof GeoPoint) return { __type: "geopoint", latitude: v.latitude, longitude: v.longitude };
  if (v instanceof DocumentReference) return { __type: "ref", path: v.path };
  if (Buffer.isBuffer(v)) return { __type: "bytes", base64: v.toString("base64") };
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

interface DumpedDoc {
  id: string;
  data: unknown;
  subcollections?: Record<string, DumpedDoc[]>;
}

async function dumpCollection(col: CollectionReference): Promise<DumpedDoc[]> {
  const out: DumpedDoc[] = [];
  for (const ref of await col.listDocuments()) {
    const snap = await ref.get();
    const doc: DumpedDoc = { id: ref.id, data: snap.exists ? plain(snap.data()) : null };
    const subs = await ref.listCollections();
    if (subs.length > 0) {
      doc.subcollections = {};
      for (const sub of subs) doc.subcollections[sub.id] = await dumpCollection(sub);
    }
    out.push(doc);
  }
  return out;
}

async function dumpAuthUsers() {
  const users: unknown[] = [];
  let pageToken: string | undefined;
  do {
    const page = await getAuth(app).listUsers(1000, pageToken);
    for (const u of page.users) {
      users.push({
        uid: u.uid,
        email: u.email ?? null,
        displayName: u.displayName ?? null,
        disabled: u.disabled,
        providers: u.providerData.map((p) => p.providerId),
        createdAt: u.metadata.creationTime,
        lastSignInAt: u.metadata.lastSignInTime,
        lastActiveAt: u.metadata.lastRefreshTime ?? null,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13); // 20261222-0145
const dir = join(outRoot, `backup-${stamp}`);
mkdirSync(dir, { recursive: true });

const summary: Record<string, number> = {};
for (const col of await db.listCollections()) {
  const docs = await dumpCollection(col);
  writeFileSync(join(dir, `firestore-${col.id}.json`), JSON.stringify(docs, null, 2));
  summary[`Firestore ${col.id}`] = docs.length;
}
const authUsers = await dumpAuthUsers();
writeFileSync(join(dir, "auth-users.json"), JSON.stringify(authUsers, null, 2));
summary["로그인 계정"] = authUsers.length;
writeFileSync(
  join(dir, "README.txt"),
  [
    "어려운 대화 리허설 DB 백업",
    `만든 시각: ${new Date().toISOString()}`,
    "개인정보(이름, 이메일)가 들어 있습니다. 다른 곳에 올리거나 보내지 마세요.",
    "firestore-<컬렉션>.json: 문서 id, 내용(data), 하위 컬렉션. 타임스탬프는 {__type:'timestamp'}로 표시",
    "auth-users.json: Firebase 로그인 계정 목록 (비밀번호는 없음, 구글이 관리)",
  ].join("\n"),
);

// 오래된 백업 정리: 이 스크립트가 만든 폴더(backup-날짜)만 지운다
const old = existsSync(outRoot)
  ? readdirSync(outRoot)
      .filter((n) => /^backup-\d{8}-\d{4}$/.test(n))
      .sort()
      .reverse()
      .slice(keep)
  : [];
for (const n of old) rmSync(join(outRoot, n), { recursive: true, force: true });

console.log(`백업 완료: ${dir}`);
for (const [k, n] of Object.entries(summary)) console.log(`  ${k}: ${n}개`);
if (old.length > 0) console.log(`오래된 백업 ${old.length}개를 지웠어요: ${old.join(", ")}`);
