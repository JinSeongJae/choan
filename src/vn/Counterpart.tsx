// 대화 화면 밖(첫 화면, 결과의 속마음, 직접 넣은 상황 미리 보기)에서 상대를 보여 준다.
// 그려 둔 장면이 있으면 장면, 못 불러오면 일러스트.

import { useState } from "react";
import type { CounterpartProfile } from "../../shared/types";
import { Portrait, type Expression } from "./Portrait";
import { Scene } from "./Scene";
import { pickScene } from "./scenePick";

export function Counterpart({
  profile,
  expression,
  still = false,
  className,
}: {
  profile: CounterpartProfile | null;
  expression: Expression;
  still?: boolean;
  className?: string;
}) {
  const id = pickScene(profile);
  const [failed, setFailed] = useState(false);
  if (id && !failed) {
    return (
      <div className={`counterpart-scene${className ? ` ${className}` : ""}`}>
        <Scene id={id} expression={expression} still={still} onError={() => setFailed(true)} />
      </div>
    );
  }
  return (
    <div className={`counterpart-portrait${className ? ` ${className}` : ""}`}>
      <Portrait profile={profile} expression={expression} />
    </div>
  );
}
