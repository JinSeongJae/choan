import { HeartHandshake, Phone } from "lucide-react";
import { useEffect, useRef } from "react";
import type { SafetyNotice } from "../../shared/safety";

/** 위험 신호가 보이면 연습을 멈추고 도움받을 곳을 보여 준다 */
export function SafetyPanel({ notice, onRestart }: { notice: SafetyNotice; onRestart: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className="safety" role="alert" aria-labelledby="safety-title">
      <h2 id="safety-title" ref={headingRef} tabIndex={-1}>
        <HeartHandshake className="ico" aria-hidden="true" />{" "}연습을 잠시 멈출게요
      </h2>
      <p>{notice.message}</p>
      <ul className="helplines">
        {notice.helplines.map((h) => (
          <li key={h.number}>
            <a href={`tel:${h.number}`} className="helpline">
              <span className="num">
                <Phone className="ico" aria-hidden="true" />{" "}
                {h.number}
              </span>
              <span className="name">{h.name}</span>
              <span className="desc">{h.desc}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="note">휴대전화에서는 번호를 누르면 바로 전화가 걸려요. 이 대화는 저장되지 않아요.</p>
      <div className="row">
        <button type="button" className="secondary" onClick={onRestart}>
          처음으로
        </button>
      </div>
    </section>
  );
}
