import { expect, it } from "vitest";
import { pickTheme } from "../src/theme";

it("화면 테마: 고른 값이 먼저, 없거나 틀리면 기기 설정", () => {
  expect(pickTheme("light", true)).toBe("light");
  expect(pickTheme("dark", false)).toBe("dark");
  expect(pickTheme(null, true)).toBe("dark");
  expect(pickTheme("이상한 값", false)).toBe("light");
});
