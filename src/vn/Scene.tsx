// 상대 장면: 미리 그린 그림을 갈아 끼워 움직임을 낸다.
// - 말하는 동안 입 벌린 그림과 기본 그림을 번갈아 (목소리가 나오거나 대사가 한 자씩 나오는 동안)
// - 몇 초마다 눈 감은 그림을 잠깐 (눈 깜빡임)
// - 표정이 바뀌면 새 표정이 부드럽게 겹쳐 나타남
// 한 표정의 그림들은 겹쳐 두고 보이기만 바꿔서, 갈아 끼울 때 깜빡이지 않는다.
// 움직임 줄이기 설정이면 표정만 바뀌고 입·눈은 움직이지 않는다.

import { useEffect, useRef, useState } from "react";
import type { Expression } from "./Portrait";
import { hasBlink, sceneBase, sceneFrames, sceneUrl, SCENE_EXPRESSIONS } from "./scenePick";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export function Scene({
  id,
  expression,
  talking = false,
  still = false,
  className,
  onError,
}: {
  id: string;
  expression: Expression;
  talking?: boolean;
  /** 작은 그림 등 움직이지 않을 때 */
  still?: boolean;
  className?: string;
  /** 그림을 못 불러오면 (다른 그림으로 바꾸라고) 알린다 */
  onError?: () => void;
}) {
  const base = sceneBase(expression);
  const calm = still || prefersReducedMotion();
  const [mouth, setMouth] = useState(false);
  const [blink, setBlink] = useState(false);
  const [layers, setLayers] = useState<string[]>([base]);
  const errored = useRef(false);

  // 이 상대의 그림을 미리 받아 둔다 (표정이 바뀔 때 바로 보이게)
  useEffect(() => {
    if (still) return;
    for (const e of [...SCENE_EXPRESSIONS, "empty" as const]) {
      for (const f of sceneFrames(e)) {
        const im = new Image();
        im.src = sceneUrl(id, f);
      }
    }
  }, [id, still]);

  // 표정이 바뀌면 이전 표정 위에 새 표정을 겹쳐 띄우고, 다 나타나면 이전 것을 치운다
  useEffect(() => {
    setLayers((ls) => (ls[ls.length - 1] === base ? ls : [ls[ls.length - 1]!, base]));
    const t = window.setTimeout(() => setLayers([base]), 400);
    return () => window.clearTimeout(t);
  }, [base]);

  // 말하는 동안 입을 여닫는다
  useEffect(() => {
    if (!talking || calm || base === "empty") {
      setMouth(false);
      return;
    }
    let t = 0;
    const tick = () => {
      setMouth((m) => !m);
      t = window.setTimeout(tick, 90 + Math.random() * 130);
    };
    tick();
    return () => {
      window.clearTimeout(t);
      setMouth(false);
    };
  }, [talking, calm, base]);

  // 몇 초마다 눈을 깜빡인다
  useEffect(() => {
    setBlink(false);
    if (calm || !hasBlink(base)) return;
    let t1 = 0;
    let t2 = 0;
    const loop = () => {
      t1 = window.setTimeout(
        () => {
          setBlink(true);
          t2 = window.setTimeout(() => {
            setBlink(false);
            loop();
          }, 130);
        },
        2200 + Math.random() * 3800,
      );
    };
    loop();
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [calm, base]);

  const current = layers[layers.length - 1]!;
  const shownFrame = (b: string) => {
    if (b !== current) return b;
    // 속마음 화면: 눈을 감고 생각에 잠긴 모습
    if (expression === "inner") return `${b}-blink`;
    if (blink && hasBlink(b as never)) return `${b}-blink`;
    if (mouth) return `${b}-talk`;
    return b;
  };

  return (
    <div className={`scene${className ? ` ${className}` : ""}`} aria-hidden="true">
      {layers.map((b, i) => (
        <div key={b} className={`scene-layer${i > 0 ? " in" : ""}`}>
          {sceneFrames(b as never).map((f) => (
            <img
              key={f}
              src={sceneUrl(id, f)}
              alt=""
              draggable={false}
              decoding="async"
              className={f === shownFrame(b) ? "on" : undefined}
              onError={() => {
                if (f === b && !errored.current) {
                  errored.current = true;
                  onError?.();
                }
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
