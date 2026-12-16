// 상대 캐릭터: 맞는 3D 모델(VRM)이 있으면 3D로, 없거나 그릴 수 없으면 기존 그림(Portrait)으로.

import { useEffect, useRef, useState } from "react";
import type { CounterpartProfile } from "../../shared/types";
import { Portrait, type Expression } from "./Portrait";
import { pickModel, type ModelEntry } from "./modelPick";
import type { VrmHandle } from "./vrmScene";

let manifest: Promise<ModelEntry[]> | null = null;
function loadManifest(): Promise<ModelEntry[]> {
  manifest ??= fetch("/models/manifest.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((x: unknown) => (Array.isArray(x) ? (x as ModelEntry[]) : []))
    .catch(() => []);
  return manifest;
}

function canWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** 이 프로필에 쓸 3D 모델 주소. 확인 중이거나 없으면 null */
export function useModelUrl(profile: CounterpartProfile | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = profile ? `${profile.ageBand}|${profile.gender}|${profile.archetype}` : "";
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (!canWebGL()) return;
    loadManifest().then((entries) => {
      const m = pickModel(entries, profile);
      if (alive) setUrl(m ? `/models/${encodeURIComponent(m.file)}` : null);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return url;
}

/** 3D 캐릭터. 불러오는 동안·실패하면 그림을 보여 준다 */
export function Avatar3D({
  url,
  profile,
  expression,
}: {
  url: string;
  profile: CounterpartProfile | null;
  expression: Expression;
}) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<VrmHandle | null>(null);
  const exprRef = useRef(expression);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let alive = true;
    setState("loading");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    import("./vrmScene")
      .then(({ mountVrm }) => mountVrm(box.current!, url, { reducedMotion: reduced }))
      .then((h) => {
        if (!alive) return h.dispose();
        handle.current = h;
        h.setExpression(exprRef.current);
        setState("ready");
      })
      .catch((err) => {
        console.warn("3D 캐릭터를 불러오지 못해 그림으로 보여 줍니다", err);
        if (alive) setState("failed");
      });
    return () => {
      alive = false;
      handle.current?.dispose();
      handle.current = null;
    };
  }, [url]);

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
