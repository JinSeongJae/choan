import { describe, expect, it } from "vitest";
import { pickModel, vrmExpression, type ModelEntry } from "../src/vn/modelPick";

const entries: ModelEntry[] = [
  { file: "boss.vrm", ageBands: ["40s", "50s"], genders: ["male"], keywords: ["팀장", "상사"] },
  { file: "mom.vrm", ageBands: ["50s", "60s"], genders: ["female"], keywords: ["엄마", "어머니"] },
  { file: "friend.vrm", ageBands: ["20s", "30s"], keywords: ["친구"] },
];

describe("3D 모델 고르기", () => {
  it("모델이 없거나 프로필이 없으면 고르지 않는다 (그림으로)", () => {
    expect(pickModel([], { ageBand: "40s", gender: "male", archetype: "팀장" })).toBeNull();
    expect(pickModel(entries, null)).toBeNull();
  });

  it("역할 낱말·나이·성별이 가장 잘 맞는 모델을 고른다", () => {
    expect(pickModel(entries, { ageBand: "40s", gender: "male", archetype: "직장 상사" })?.file).toBe("boss.vrm");
    expect(pickModel(entries, { ageBand: "60s", gender: "female", archetype: "어머니" })?.file).toBe("mom.vrm");
    expect(pickModel(entries, { ageBand: "20s", gender: "unspecified", archetype: "친구" })?.file).toBe("friend.vrm");
  });

  it("성별이 분명히 다르거나 나이가 두 단계 넘게 차이 나면 고르지 않는다", () => {
    expect(pickModel([entries[0]!], { ageBand: "40s", gender: "female", archetype: "팀장" })).toBeNull();
    expect(pickModel([entries[0]!], { ageBand: "20s", gender: "male", archetype: "팀장" })).toBeNull();
  });

  it("모든 표정에 VRM 표정 가중치가 있고 0~1 사이다", () => {
    const moods = ["neutral", "warming", "yielding", "annoyed", "agreed", "walked_out", "broken", "tired", "inner"] as const;
    for (const m of moods) {
      const w = vrmExpression(m);
      expect(Object.keys(w).length).toBeGreaterThan(0);
      for (const v of Object.values(w)) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    }
    expect(vrmExpression("agreed").happy).toBeGreaterThan(0.5);
    expect(vrmExpression("annoyed").angry).toBeGreaterThan(0.5);
  });
});

describe("3D 인형 표정 값", async () => {
  const { faceParams } = await import("../src/vn/toyFace");
  it("웃음·화남·슬픔이 서로 다른 얼굴 값이 된다", () => {
    expect(faceParams("agreed").mouthCurve).toBeGreaterThan(0);
    expect(faceParams("agreed").eyeArc).toBe(1);
    expect(faceParams("annoyed").browTilt).toBeGreaterThan(0);
    expect(faceParams("annoyed").anger).toBe(1);
    expect(faceParams("broken").tear).toBe(1);
    expect(faceParams("inner").eyeArc).toBe(-1);
  });
});
