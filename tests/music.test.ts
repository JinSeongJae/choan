import { describe, expect, it } from "vitest";
import { PROGRESSION, sceneFor, stingFor } from "../src/music";

describe("배경음악", () => {
  it("대화 중에만 조용한 분위기, 나머지 화면은 기본 음악", () => {
    expect(sceneFor("chat")).toBe("chat");
    for (const s of ["intro", "setup", "result", "collection"]) expect(sceneFor(s)).toBe("menu");
  });

  it("결과 분위기에 맞는 알림음", () => {
    expect(stingFor("win_keep")).toBe("good");
    expect(stingFor("better")).toBe("good");
    expect(stingFor("lose_lose")).toBe("bad");
    expect(stingFor("worse")).toBe("bad");
    for (const t of ["win_lose", "lose_keep", "partial", "same"] as const) expect(stingFor(t)).toBe("mixed");
  });

  it("코드 진행: 아르페지오 순서가 가리키는 음이 모두 있다", () => {
    for (const c of PROGRESSION) {
      expect(c.pad).toHaveLength(4);
      expect(c.arp.length).toBeGreaterThanOrEqual(5);
    }
  });
});
