import { Lock } from "lucide-react";
import { useEffect, useState } from "react";

export interface PreviewLines {
  me: string;
  them: string;
  /** 흐리게만 보여 주는 속마음. 게임의 숨은 조건을 그대로 적지 않는다 */
  inner: string;
}

/** 0 빈 화면 → 1 내 말 → 2 상대가 입력 중 → 3 상대 말 → 4 속마음 힌트 → 5 전체 사라짐 */
type Phase = 0 | 1 | 2 | 3 | 4 | 5;
const TIMELINE: [ms: number, phase: Phase][] = [
  [300, 1],
  [1300, 2],
  [2000, 3],
  [3000, 4],
  [5500, 5],
];
/** 0.4초 동안 사라진 뒤 처음부터 */
const LOOP_MS = 5900;

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/**
 * 첫 화면 그림 아래의 짧은 대화 미리보기 (장식이라 화면 읽기에서는 뺀다).
 * 말풍선은 처음부터 자리를 차지하고 투명도만 바뀌어서, 재생 중에 화면이 밀리지 않는다.
 * 움직임 줄이기 설정이면 다 보이는 상태로 멈춰 있고, 화면 밖에서는 재생하지 않는다.
 */
export function ChatPreview({ lines, playing }: { lines: PreviewLines; playing: boolean }) {
  const [phase, setPhase] = useState<Phase>(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !playing) return;
    let timers: number[] = [];
    const run = () => {
      setPhase(0);
      timers = TIMELINE.map(([ms, p]) => window.setTimeout(() => setPhase(p), ms));
      timers.push(window.setTimeout(run, LOOP_MS));
    };
    run();
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [lines, playing, reduced]);

  const now = reduced ? 4 : phase;
  const on = (show: boolean) => (show ? " on" : "");
  return (
    <div className={`chat-preview${now === 5 ? " out" : ""}${now === 0 ? " reset" : ""}`} aria-hidden="true">
      <p className={`cp me${on(now >= 1)}`}>{lines.me}</p>
      <div className="cp-reply">
        <p className={`cp typing${on(now === 2)}`}>
          <i />
          <i />
          <i />
        </p>
        <p className={`cp them${on(now >= 3)}`}>{lines.them}</p>
      </div>
      <p className={`cp secret${on(now >= 4)}`}>
        <Lock className="ico" /> 끝나면 속마음 공개 · <span className="blurred">{lines.inner}</span>
      </p>
    </div>
  );
}
