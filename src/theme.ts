// 밝은 화면 / 어두운 화면. 고르기 전에는 기기 설정을 따르고, 한 번 고르면 이 브라우저에 기억한다.
// 첫 그림 전의 설정은 index.html의 짧은 스크립트가 한다.

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "ttr.theme.v1";
const BAR: Record<Theme, string> = { light: "#faf7f2", dark: "#171614" };

/** 고른 값이 있으면 그것, 없으면 기기 설정 */
export function pickTheme(saved: string | null, systemDark: boolean): Theme {
  return saved === "dark" || saved === "light" ? saved : systemDark ? "dark" : "light";
}

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function useTheme(): [Theme, () => void] {
  const [chosen, setChosen] = useState(saved);
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const theme = pickTheme(chosen, systemDark);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystemDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[theme]);
  }, [theme]);

  return [
    theme,
    () => {
      const next: Theme = theme === "dark" ? "light" : "dark";
      setChosen(next);
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // 저장하지 못해도 이번 방문 동안은 적용된다
      }
    },
  ];
}
