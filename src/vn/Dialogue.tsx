import { ga } from "../../shared/josa";
import { useEffect } from "react";
import { useTypewriter } from "./Stage";

/** 미연시식 대사창: 이름표 + 한 자씩 나오는 대사. 스크린리더에는 대사 전체를 한 번에 읽어 준다. */
export function Dialogue({
  name,
  line,
  myName,
  myLine,
  thinking,
  onTyping,
}: {
  name: string;
  line: string;
  myName: string;
  myLine: string | null;
  thinking: boolean;
  /** 대사가 한 자씩 나오는 중인지 알린다 (상대 입을 움직이는 데 쓴다) */
  onTyping?: (typing: boolean) => void;
}) {
  const tw = useTypewriter(thinking ? "" : line);
  const typing = !thinking && !tw.done;
  useEffect(() => {
    onTyping?.(typing);
  }, [typing, onTyping]);

  return (
    <div className="dialogue-wrap">
      {myLine && (
        <p className="my-line">
          <span className="who">{myName}</span> {myLine}
        </p>
      )}
      <div className="dialogue" onClick={tw.done ? undefined : tw.skip}>
        <span className="nametag">{name}</span>
        {thinking ? (
          <p className="dialogue-text thinking" aria-label={`${ga(name)} 대답을 생각하는 중`}>
            <span aria-hidden="true">
              <span className="dot">·</span>
              <span className="dot">·</span>
              <span className="dot">·</span>
            </span>
          </p>
        ) : (
          <p className="dialogue-text" aria-hidden="true">
            {tw.shown}
            {tw.done ? <span className="next-mark"> ▼</span> : <span className="caret">▍</span>}
          </p>
        )}
        {!thinking && !tw.done && (
          <button
            type="button"
            className="skip"
            onClick={(e) => {
              e.stopPropagation();
              tw.skip();
            }}
          >
            건너뛰기 <span aria-hidden="true">▶▶</span>
          </button>
        )}
      </div>
      {/* 스크린리더용: 새 대사를 통째로 읽어 준다 */}
      <p className="sr-only" aria-live="polite">
        {thinking ? "" : `${name}: ${line}`}
      </p>
    </div>
  );
}
