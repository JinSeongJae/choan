import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pickScene, ROLE_SCENES, sceneBase, sceneFrames, SCENE_EXPRESSIONS } from "../src/vn/scenePick";
import { loadScenarios } from "../server/scenarios/loader";
import type { CounterpartProfile } from "../shared/types";

const AGES: CounterpartProfile["ageBand"][] = ["20s", "30s", "40s", "50s", "60s", "70s+"];
const GENDERS: CounterpartProfile["gender"][] = ["female", "male", "unspecified"];

describe("상대 장면 고르기", () => {
  it("기본 상황의 상대는 그 상황의 장면", () => {
    const want: Record<string, string> = {
      salary: "boss",
      resign: "boss",
      holiday: "mom",
      noise: "neighbor",
      loan: "friend",
      jeonse: "landlord",
      wedding: "partner",
    };
    for (const s of loadScenarios().values()) {
      expect(pickScene(s.counterpartProfile ?? null), s.id).toBe(want[s.id]);
    }
  });

  it("역할이 맞아도 성별·나이가 분명히 다르면 공용 인물", () => {
    expect(pickScene({ ageBand: "40s", gender: "female", archetype: "직장 상사" })).toBe("g-40s-f");
    expect(pickScene({ ageBand: "20s", gender: "female", archetype: "어머니" })).toBe("g-20s-f");
  });

  it("역할이 없는 상대는 나이대·성별 공용 인물, 성별 미지정이면 늘 같은 쪽", () => {
    expect(pickScene({ ageBand: "70s+", gender: "male", archetype: "할아버지" })).toBe("g-70s-m");
    const a = pickScene({ ageBand: "30s", gender: "unspecified", archetype: "학원 원장" });
    expect(a).toMatch(/^g-30s-[fm]$/);
    expect(pickScene({ ageBand: "30s", gender: "unspecified", archetype: "학원 원장" })).toBe(a);
  });

  it("프로필이 없으면 고르지 않는다 (일러스트로)", () => {
    expect(pickScene(null)).toBeNull();
  });

  it("앱의 모든 표정이 그림 하나에 대응한다", () => {
    expect(sceneBase("walked_out")).toBe("empty");
    expect(sceneBase("inner")).toBe("neutral");
    expect(sceneFrames("agreed")).toEqual(["agreed", "agreed-talk"]);
    expect(sceneFrames("annoyed")).toContain("annoyed-blink");
  });

  it("고를 수 있는 모든 장면의 그림 파일이 public/scenes에 있다", () => {
    const ids = new Set<string>(ROLE_SCENES.map((r) => r.id));
    for (const age of AGES) for (const g of GENDERS) ids.add(pickScene({ ageBand: age, gender: g, archetype: "" })!);
    for (const age of AGES) ids.add(pickScene({ ageBand: age, gender: "female", archetype: "" })!);
    for (const age of AGES) ids.add(pickScene({ ageBand: age, gender: "male", archetype: "" })!);
    const missing: string[] = [];
    for (const id of ids) {
      for (const e of [...SCENE_EXPRESSIONS, "empty" as const]) {
        for (const f of sceneFrames(e)) {
          if (!fs.existsSync(path.join("public", "scenes", id, `${f}.jpg`))) missing.push(`${id}/${f}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
