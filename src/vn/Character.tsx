// 상대 캐릭터: public/models에 맞는 VRM 모델이 있으면 그 모델,
// 없거나 3D를 그릴 수 없거나 불러오는 중·실패하면 일러스트(Portrait).

import { useEffect, useRef, useState } from "react";
import type { CounterpartProfile } from "../../shared/types";
import { Portrait, type Expression } from "./Portrait";
import { pickModel, type ModelEntry } from "./modelPick";

export type CharacterSource = { kind: "vrm"; url: string };

interface Handle {
  setExpression(e: Expression): void;
  dispose(): void;
}

let manifest: Promise<ModelEntry[]> | null = null;
function loadManifest(): Promise<ModelEntry[]> {
  manifest ??= fetch("/models/manifest.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((x: unknown) => (Array.isArray(x) ? (x as ModelEntry[]) : []))
    .catch(() => []);
  return manifest;
}

let webgl: boolean | null = null;
function canWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    webgl = false;
  }
  return webgl;
}

/** 이 프로필에 쓸 3D 모델. 맞는 모델이 없거나 3D를 못 그리면 null (일러스트로) */
export function useCharacterSource(profile: CounterpartProfile | null): CharacterSource | null {
  const [src, setSrc] = useState<CharacterSource | null>(null);
  const key = profile ? `${profile.ageBand}|${profile.gender}|${profile.archetype}` : "";
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (!canWebGL()) return;
    loadManifest().then((entries) => {
      if (!alive) return;
      const m = pickModel(entries, profile);
      setSrc(m ? { kind: "vrm", url: `/models/${encodeURIComponent(m.file)}` } : null);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return src;
}

/** 3D 캐릭터. 불러오는 동안·실패하면 그림을 보여 준다 */
export function Avatar3D({
  source,
  profile,
  expression,
}: {
  source: CharacterSource;
  profile: CounterpartProfile | null;
  expression: Expression;
}) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const exprRef = useRef(expression);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const srcKey = source.url;

  useEffect(() => {
    let alive = true;
    setState("loading");
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const mount: Promise<Handle> = import("./vrmScene").then(({ mountVrm }) =>
      mountVrm(box.current!, source.url, { reducedMotion }),
    );
    mount
      .then((h) => {
        if (!alive) return h.dispose();
        handle.current = h;
        h.setExpression(exprRef.current);
        setState("ready");
      })
      .catch((err) => {
        console.warn("3D 캐릭터를 그리지 못해 그림으로 보여 줍니다", err);
        if (alive) setState("failed");
      });
    return () => {
      alive = false;
      handle.current?.dispose();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey]);

  useEffect(() => {
    exprRef.current = expression;
    handle.current?.setExpression(expression);
  }, [expression]);

  return (
    <div className={`vrm-box ${state}`}>
      <div ref={box} className="vrm-mount" />
      {state !== "ready" && (
        <div className="stage-figure" key={expression}>
          <Portrait profile={profile} expression={expression} />
        </div>
      )}
    </div>
  );
}
