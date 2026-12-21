import { describe, expect, it } from "vitest";
import request from "supertest";
import type { CollectionCard } from "../shared/collection";
import { isNewerRecords, mergeCard, mergeRecords, parseRecords, RECORDS_VERSION } from "../shared/records";
import { createApp } from "../server/app";
import { firebaseConfigFromEnv } from "../server/firebase";

function card(p: Partial<CollectionCard> = {}): CollectionCard {
  return {
    scenarioId: "salary",
    personalityId: "rulebook",
    fears: [],
    conditions: [],
    ceilingLabel: "5%",
    ceilingStage: 1,
    bestLabel: null,
    bestLevel: null,
    clearedStage: 0,
    plays: 1,
    innerLines: [],
    updatedAt: 0,
    ...p,
  };
}

describe("저장 형식 버전", () => {
  it("이 앱보다 새로운 형식만 골라낸다", () => {
    expect(isNewerRecords({ v: RECORDS_VERSION + 1 })).toBe(true);
    for (const raw of [{ v: RECORDS_VERSION }, {}, { v: "9" }, null, undefined]) expect(isNewerRecords(raw)).toBe(false);
  });
});

describe("브라우저 기록 + 계정 기록 합치기", () => {
  it("도전 단계는 더 높은 쪽", () => {
    const r = mergeRecords(
      { progress: { salary: 1, holiday: 2 }, collection: {} },
      { progress: { salary: 3, noise: 1 }, collection: {} },
    );
    expect(r.progress).toEqual({ salary: 3, holiday: 2, noise: 1 });
  });

  it("카드는 알게 된 것을 하나도 잃지 않는다", () => {
    const a = card({
      fears: ["예산"],
      conditions: [{ description: "성과 자료", met: false }],
      ceilingLabel: "7%",
      ceilingStage: 2,
      bestLabel: "4%",
      bestLevel: 4,
      clearedStage: 1,
      plays: 3,
      innerLines: ["옛날 말", "a"],
      updatedAt: 100,
    });
    const b = card({
      fears: ["예산", "형평성"],
      conditions: [
        { description: "성과 자료", met: true },
        { description: "시장 시세", met: false },
      ],
      ceilingLabel: "5%",
      ceilingStage: 1,
      bestLabel: "6%",
      bestLevel: 6,
      clearedStage: 2,
      plays: 2,
      innerLines: ["최근 말", "b", "c"],
      updatedAt: 200,
    });
    const m = mergeCard(a, b);
    expect(m.fears.sort()).toEqual(["예산", "형평성"]);
    expect(m.conditions).toEqual([
      { description: "성과 자료", met: true },
      { description: "시장 시세", met: false },
    ]);
    expect([m.ceilingLabel, m.ceilingStage]).toEqual(["7%", 2]);
    expect([m.bestLabel, m.bestLevel]).toEqual(["6%", 6]);
    expect(m.clearedStage).toBe(2);
    expect(m.plays).toBe(3);
    // 최근 것부터 3개
    expect(m.innerLines).toEqual(["최근 말", "b", "c"]);
    expect(m.updatedAt).toBe(200);
    // 순서를 바꿔 합쳐도 같다
    expect(mergeCard(b, a)).toEqual(m);
  });

  it("최고 결과가 한쪽에만 있으면 그쪽", () => {
    const m = mergeCard(card({ updatedAt: 5 }), card({ bestLabel: "3%", bestLevel: 3, updatedAt: 1 }));
    expect([m.bestLabel, m.bestLevel]).toEqual(["3%", 3]);
  });

  it("같은 기록을 다시 합치면 그대로 (계정에 다시 쓰지 않는 근거)", () => {
    const r = { progress: { salary: 2 }, collection: { "salary:rulebook": card({ fears: ["x"] }) } };
    expect(JSON.stringify(mergeRecords(r, r))).toBe(JSON.stringify(r));
  });

  it("계정 문서 모양이 틀리면 버린다", () => {
    expect(parseRecords({ progress: { a: -1, b: 2, c: "x" }, collection: { bad: 1 }, extra: true })).toEqual({
      progress: { b: 2 },
      collection: {},
    });
    expect(parseRecords(null)).toEqual({ progress: {}, collection: {} });
  });
});

describe("로그인 설정 (/api/config)", () => {
  const full = {
    FIREBASE_API_KEY: "k",
    FIREBASE_AUTH_DOMAIN: "x.firebaseapp.com",
    FIREBASE_PROJECT_ID: "x",
    FIREBASE_APP_ID: "1:2:web:3",
  };

  it("넷 다 있어야 켜진다", () => {
    expect(firebaseConfigFromEnv(full)).toEqual({
      apiKey: "k",
      authDomain: "x.firebaseapp.com",
      projectId: "x",
      appId: "1:2:web:3",
    });
    expect(firebaseConfigFromEnv({ ...full, FIREBASE_APP_ID: " " })).toBeNull();
    expect(firebaseConfigFromEnv({})).toBeNull();
  });

  it("설정이 없으면 firebase: null", async () => {
    const res = await request(createApp({ firebase: null })).get("/api/config");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ firebase: null });
  });

  it("설정이 있으면 그대로 내려준다", async () => {
    const cfg = firebaseConfigFromEnv(full);
    const res = await request(createApp({ firebase: cfg })).get("/api/config");
    expect(res.body.firebase).toEqual(cfg);
  });
});
