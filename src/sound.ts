// 상대 목소리 설정과 재생.
// 설정은 브라우저에만 저장한다. 브라우저는 사용자가 한 번 누르기 전에는 소리를 못 내므로, 재생이 막히면 조용히 넘어간다.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { sessionHeaders } from "./api";
import { logApiError } from "./log";

export interface SoundPrefs {
  /** 상대 대사를 목소리로 읽기 */
  voice: boolean;
}

const KEY = "ttr.sound.v1";
const DEFAULT: SoundPrefs = { voice: true };

function read(): SoundPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SoundPrefs>;
    return {
      voice: typeof raw.voice === "boolean" ? raw.voice : DEFAULT.voice,
    };
  } catch {
    return DEFAULT;
  }
}

let prefs: SoundPrefs = typeof localStorage === "undefined" ? DEFAULT : read();
const listeners = new Set<() => void>();

export function setSoundPrefs(patch: Partial<SoundPrefs>) {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // 저장하지 못해도 이번 방문 동안은 적용된다
  }
  listeners.forEach((l) => l());
}

export function useSoundPrefs(): SoundPrefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => prefs,
  );
}

/**
 * 상대 목소리 재생기. play(번호)는 그 번호의 상대 대사를 서버에서 받아 읽는다.
 * 새 대사를 읽기 시작하면 앞의 대사는 멈춘다. 같은 대사를 다시 들으면 받아 둔 소리를 쓴다.
 */
/** ended: 끝까지 읽음 · stopped: 도중에 멈춤 · failed: 소리를 내지 못함 */
export type PlayResult = "ended" | "stopped" | "failed";

export function useVoice(sessionId: string, enabled: boolean) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef(new Map<number, string>());
  const wanted = useRef<number | null>(null);
  /** 지금 읽는 대사의 결과를 기다리는 곳 (음성 통화가 "다 말했다"를 알아야 한다) */
  const settle = useRef<((r: PlayResult) => void) | null>(null);
  const finish = useCallback((r: PlayResult) => {
    const f = settle.current;
    settle.current = null;
    f?.(r);
  }, []);
  /** 목소리가 나오는 중 (상대 입을 움직이는 데 쓴다) */
  const [speaking, setSpeaking] = useState(false);

  const stop = useCallback(() => {
    wanted.current = null;
    audio.current?.pause();
    finish("stopped");
  }, [finish]);

  const play = useCallback(
    async (index: number): Promise<PlayResult> => {
      if (!enabled) return "failed";
      finish("stopped");
      wanted.current = index;
      audio.current?.pause();
      let url = cache.current.get(index);
      if (!url) {
        try {
          const res = await fetch(`/api/sessions/${sessionId}/speech/${index}`, { headers: sessionHeaders(sessionId) });
          if (!res.ok) {
            logApiError("speech", res.status);
            return wanted.current === index ? "failed" : "stopped"; // 목소리를 못 만들어도 글자로 계속 대화할 수 있다
          }
          url = URL.createObjectURL(await res.blob());
          cache.current.set(index, url);
        } catch {
          logApiError("speech", 0);
          return wanted.current === index ? "failed" : "stopped";
        }
      }
      // 받는 동안 다른 대사로 넘어갔거나 소리를 껐으면 읽지 않는다
      if (wanted.current !== index) return "stopped";
      let a = audio.current;
      if (!a) {
        a = audio.current = new Audio();
        a.addEventListener("playing", () => setSpeaking(true));
        for (const ev of ["pause", "ended", "error"]) a.addEventListener(ev, () => setSpeaking(false));
        a.addEventListener("ended", () => finish("ended"));
        a.addEventListener("error", () => finish("failed"));
      }
      const done = new Promise<PlayResult>((resolve) => (settle.current = resolve));
      a.src = url;
      a.play().catch((e: unknown) => {
        // 브라우저가 자동 재생을 막으면 넘어간다 (다시 듣기 버튼으로 들을 수 있다).
        // AbortError는 다른 대사로 넘어가며 끊긴 것이라 이미 정리됐다
        if ((e as DOMException)?.name !== "AbortError") finish("failed");
      });
      return done;
    },
    [enabled, sessionId, finish],
  );

  // 소리를 끄면 바로 멈추고, 화면을 떠나면 받아 둔 소리를 정리한다
  useEffect(() => {
    if (!enabled) stop();
  }, [enabled, stop]);
  useEffect(() => {
    const c = cache.current;
    return () => {
      wanted.current = null;
      audio.current?.pause();
      finish("stopped");
      c.forEach((u) => URL.revokeObjectURL(u));
      c.clear();
    };
  }, [finish]);

  return { play, stop, speaking };
}
