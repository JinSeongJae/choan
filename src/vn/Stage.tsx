import { Scene } from "./Scene";
import { pickScene } from "./scenePick";
import { useEffect, useState } from "react";
import type { CounterpartProfile } from "../../shared/types";
import { Portrait, type Expression } from "./Portrait";
import { Avatar3D, useCharacterSource } from "./Character";

/** 상황 분류에 맞는 배경 (꾸밈용, 스크린리더에는 숨김) */
function Backdrop({ category }: { category: string }) {
  if (category === "직장") {
    return (
      <svg className="backdrop" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width={400} height={240} fill="#dfe6ec" />
        <rect x={30} y={30} width={150} height={120} fill="#b9d3e6" stroke="#8fa3b3" strokeWidth={6} />
        <path d="M105 30 V150 M30 90 H180" stroke="#8fa3b3" strokeWidth={4} />
        <rect x={250} y={40} width={110} height={70} fill="#f5f2ea" stroke="#9aa5ae" strokeWidth={3} />
        <path d="M262 92 L285 70 L305 82 L330 58 L348 66" stroke="#5f8fb5" strokeWidth={3} fill="none" />
        <rect y={190} width={400} height={50} fill="#9a8570" />
      </svg>
    );
  }
  if (category === "가족") {
    return (
      <svg className="backdrop" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width={400} height={240} fill="#f1e4cf" />
        <rect x={260} y={36} width={100} height={110} fill="#cfe3d6" stroke="#b08a63" strokeWidth={7} />
        <path d="M310 36 V146" stroke="#b08a63" strokeWidth={4} />
        <rect x={48} y={50} width={70} height={54} fill="#fff8ec" stroke="#b08a63" strokeWidth={4} />
        <circle cx={83} cy={77} r={13} fill="#e9b7a0" />
        <rect y={178} width={400} height={62} fill="#c49a6c" />
        <rect x={20} y={150} width={140} height={34} rx={10} fill="#9c6b4e" />
      </svg>
    );
  }
  if (category === "연인·친구") {
    // 카페
    return (
      <svg className="backdrop" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width={400} height={240} fill="#efe2d0" />
        <rect x={24} y={28} width={120} height={100} rx={8} fill="#cfe0e8" stroke="#8b6b4f" strokeWidth={6} />
        <path d="M84 28 V128" stroke="#8b6b4f" strokeWidth={4} />
        <g fill="#7a5a40">
          <rect x={270} y={40} width={6} height={40} />
          <path d="M252 80 h42 l-8 22 h-26 z" />
        </g>
        <circle cx={273} cy={92} r={5} fill="#ffd98a" />
        <rect y={186} width={400} height={54} fill="#a87d57" />
        <rect x={150} y={176} width={100} height={12} rx={4} fill="#6f4f36" />
      </svg>
    );
  }
  if (category === "이웃" || category === "거래·서비스") {
    return (
      <svg className="backdrop" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width={400} height={240} fill="#e4e2dc" />
        <rect x={250} y={30} width={100} height={180} fill="#8c7b6b" stroke="#6f6052" strokeWidth={5} />
        <circle cx={336} cy={124} r={5} fill="#d8c48a" />
        <rect x={272} y={50} width={30} height={14} fill="#f4f1e8" />
        <rect x={40} y={46} width={60} height={34} fill="#d8e6c8" stroke="#a7a395" strokeWidth={3} />
        <rect y={200} width={400} height={40} fill="#bdb8ad" />
      </svg>
    );
  }
  return (
    <svg className="backdrop" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={400} height={240} fill="#e8e5df" />
      <rect y={190} width={400} height={50} fill="#c9c3b8" />
    </svg>
  );
}

export function Stage({
  category,
  profile,
  expression,
  talking = false,
}: {
  category: string;
  profile: CounterpartProfile | null;
  expression: Expression;
  /** 상대가 말하는 중 (입을 움직인다) */
  talking?: boolean;
}) {
  const character = useCharacterSource(profile);
  const sceneId = pickScene(profile);
  const [sceneFailed, setSceneFailed] = useState(false);
  // VRM 모델이 있으면 그것, 없으면 그려 둔 장면, 장면을 못 불러오면 일러스트
  if (!character && sceneId && !sceneFailed) {
    return (
      <div className="stage scene-stage">
        <Scene id={sceneId} expression={expression} talking={talking} onError={() => setSceneFailed(true)} />
      </div>
    );
  }
  return (
    <div className="stage">
      <Backdrop category={category} />
      {character ? (
        <Avatar3D source={character} profile={profile} expression={expression} />
      ) : (
        /* 표정이 바뀔 때 살짝 움직여 바뀐 걸 알 수 있게 한다 */
        <div className="stage-figure" key={expression}>
          <Portrait profile={profile} expression={expression} />
        </div>
      )}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** 글자를 한 자씩 보여 준다. skip()으로 바로 끝까지. 움직임 줄이기 설정이면 바로 다 보여 준다. */
export function useTypewriter(text: string, msPerChar = 38) {
  const [count, setCount] = useState(() => (prefersReducedMotion() ? text.length : 0));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setCount(text.length);
      return;
    }
    setCount(0);
    const chars = [...text].length;
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= chars) window.clearInterval(id);
    }, msPerChar);
    return () => window.clearInterval(id);
  }, [text, msPerChar]);

  const chars = [...text];
  const done = count >= chars.length;
  return {
    shown: done ? text : chars.slice(0, count).join(""),
    done,
    skip: () => setCount(chars.length),
  };
}
