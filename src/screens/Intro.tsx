import { useEffect, useRef, useState } from "react";
import type { CounterpartProfile } from "../../shared/types";
import type { Expression } from "../vn/Portrait";
import { Counterpart } from "../vn/Counterpart";

const BOSS: CounterpartProfile = { ageBand: "40s", gender: "male", archetype: "직장 상사" };

/** 화면에 들어온 장면에 .in을 붙인다 (한 번 들어오면 유지). 움직임 줄이기면 처음부터 다 보인다 */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const slides = [...el.querySelectorAll<HTMLElement>(".slide")];
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      slides.forEach((s) => s.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) e.target.classList.add("in");
      },
      { threshold: 0.35 },
    );
    slides.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [root]);
}

/** 화면에 보이는지 (아래 고정 버튼을 언제 띄울지 정하는 데 씀) */
function useVisible(ref: React.RefObject<HTMLElement | null>, threshold = 0.2) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return visible;
}

function Figure({ expression, className }: { expression: Expression; className?: string }) {
  return (
    <div className={`figure ${className ?? ""}`}>
      <Counterpart profile={BOSS} expression={expression} className="figure-card" />
    </div>
  );
}

/** 첫 페이지: 스크롤을 내리면 한 장면씩 나타나는 소개 */
/** 시작하기 전에 알리는 이용 조건. Gemini API 약관상 18세 미만이 쓰는 서비스에는 AI를 쓸 수 없다 */
function Terms({ member }: { member: boolean }) {
  return (
    <p className="terms">
      {!member && "이름과 이메일 없이 시작해요. 연습 기록은 임의의 번호로 저장될 수 있고 언제든 지울 수 있어요. "}
      만 18세 이상만 이용할 수 있어요. 내가 한 말은 AI(Google)로 보내져요.{" "}
      <a href="/privacy.html" target="_blank" rel="noopener">
        개인정보처리방침 (변경됨)
      </a>
      {" · "}
      <a href="/terms.html" target="_blank" rel="noopener">
        이용약관
      </a>
    </p>
  );
}

export function Intro({ onStart, member }: { onStart: () => void; member: boolean }) {
  const root = useRef<HTMLElement>(null);
  const hero = useRef<HTMLElement>(null);
  const last = useRef<HTMLElement>(null);
  const pushback = useRef<HTMLElement>(null);
  useReveal(root);
  const heroVisible = useVisible(hero);
  const lastVisible = useVisible(last);
  const pushVisible = useVisible(pushback, 0.5);

  // 첫 페이지에서만 장면 단위로 스크롤이 맞춰지게
  useEffect(() => {
    document.documentElement.classList.add("snap");
    return () => document.documentElement.classList.remove("snap");
  }, []);

  const Start = ({ label = member ? "연습 시작하기" : "비회원으로 시작하기" }: { label?: string }) => (
    <button type="button" className="primary cta" onClick={onStart}>
      {label}
    </button>
  );

  return (
    <article className="intro" ref={root}>
      <section className="slide hero-slide" ref={hero} aria-labelledby="hero-title">
        <Figure expression="neutral" className="hero-figure r" />
        <h2 id="hero-title" className="r">
          말하기 어려운 대화,
          <br />
          실전 전에 한 번 져 보세요
        </h2>
        <p className="lead r">AI 상대와 미리 부딪혀 보고, 끝나면 상대의 속마음을 알려 드려요.</p>
        <div className="r">
          <Start />
          <Terms member={member} />
        </div>
        <p className="scroll-hint" aria-hidden="true">
          내려서 둘러보기 ↓
        </p>
      </section>

      <section className="slide" aria-labelledby="s2">
        <p className="eyebrow r">왜 필요할까요</p>
        <h2 id="s2" className="r">
          어려운 대화는
          <br />
          연습할 상대가 없어요
        </h2>
        <ul className="points">
          <li className="r">
            <span aria-hidden="true">🫂</span>
            <div>
              <strong>친구는 봐줘요</strong>
              <p>진짜 상대처럼 버텨 주지 않아요.</p>
            </div>
          </li>
          <li className="r">
            <span aria-hidden="true">💭</span>
            <div>
              <strong>머릿속 상대는 늘 내 편</strong>
              <p>상상 속 상대는 쉽게 고개를 끄덕여요.</p>
            </div>
          </li>
          <li className="r">
            <span aria-hidden="true">🎯</span>
            <div>
              <strong>실전은 한 번뿐</strong>
              <p>망치면 되돌릴 수 없고, 이유도 모른 채 끝나요.</p>
            </div>
          </li>
        </ul>
      </section>

      <section className="slide" ref={pushback} aria-labelledby="s3">
        <p className="eyebrow r">1. 부딪혀 보기</p>
        <h2 id="s3" className="r">
          상대는 쉽게
          <br />
          넘어가지 않아요
        </h2>
        <Figure expression={pushVisible ? "annoyed" : "neutral"} className="mid-figure r" />
        <div className="demo-chat">
          <p className="bubble me r">올해 성과가 좋았으니 5% 인상 부탁드려요.</p>
          <p className="bubble them r">올해는 회사 사정이 어려워서 곤란해요.</p>
        </div>
        <p className="lead r">성격도 고를 수 있어요. 원칙파, 회피형, 감정형…</p>
      </section>

      <section className="slide" aria-labelledby="s4">
        <p className="eyebrow r">2. 속마음 공개</p>
        <h2 id="s4" className="r">
          끝나면 숨은 조건을
          <br />
          알려 드려요
        </h2>
        <div className="lock r" aria-hidden="true">
          <span className="closed">🔒</span>
          <span className="open">🔓</span>
        </div>
        <ul className="reveal-demo">
          <li className="r">
            <span className="mark ok">✔ 했어요</span> 상대를 움직이는 조건 ①
          </li>
          <li className="r">
            <span className="mark no">✗ 못 했어요</span> 상대를 움직이는 조건 ②
          </li>
          <li className="r">
            <span className="mark">💭</span> 상대가 속으로 걱정하던 것
          </li>
        </ul>
      </section>

      <section className="slide" aria-labelledby="s5">
        <p className="eyebrow r">3. 되감기</p>
        <h2 id="s5" className="r">
          밀린 순간으로 돌아가
          <br />
          다시 말해 보세요
        </h2>
        <ol className="attempts">
          <li className="r">
            <small>1차</small>
            <strong>합의 없음</strong>
            <small>관계 −1</small>
          </li>
          <li className="arrow r" aria-hidden="true">
            →
          </li>
          <li className="r best">
            <small>2차 · 3턴부터</small>
            <strong>목표 달성</strong>
            <small>관계 +1</small>
          </li>
        </ol>
        <p className="lead r">무엇을 바꾸면 달라지는지 비교해 볼 수 있어요.</p>
      </section>

      <section className="slide last-slide" ref={last} aria-labelledby="s6">
        <h2 id="s6" className="r">
          지금 한 번
          <br />
          연습해 볼까요?
        </h2>
        <div className="r">
          <Start />
          <Terms member={member} />
        </div>
        <p className="fine r">
          연습용 서비스예요. 지금 실제로 위험하다면 <a href="tel:112">112</a>, 마음이 많이 힘들다면{" "}
          <a href="tel:109">109</a>로 연락하세요. 대화는 저장하지 않아요. 상대 캐릭터 그림과 대사는 AI가 만들었어요.
        </p>
      </section>

      {!heroVisible && !lastVisible && (
        <div className="floating-cta">
          <Start />
        </div>
      )}
    </article>
  );
}
