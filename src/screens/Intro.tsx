import { Portrait } from "../vn/Portrait";

/** 첫 페이지: 왜 이 서비스가 필요한지 보여 주고 연습으로 안내한다 */
export function Intro({ onStart }: { onStart: () => void }) {
  const Start = ({ label = "연습 시작하기" }: { label?: string }) => (
    <button type="button" className="primary cta" onClick={onStart}>
      {label} <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <article className="intro">
      {/* 첫 화면 */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-text">
          <p className="eyebrow">어려운 대화 리허설</p>
          <h2 id="hero-title">
            말하기 어려운 대화,
            <br />
            실전 전에 한 번 져 보세요.
          </h2>
          <p className="lead">
            연봉 협상, 명절 불참 통보, 층간소음 항의. 상대는 쉽게 넘어가지 않고, 대화가 끝나면 상대의 속마음과 다시 해 볼
            순간을 알려 드려요.
          </p>
          <div className="row">
            <Start />
            <a className="text-link" href="#how">
              어떻게 연습하나요?
            </a>
          </div>
        </div>
        <div className="hero-figure">
          <Portrait profile={{ ageBand: "40s", gender: "unspecified", archetype: "직장 상사" }} expression="neutral" />
          <p className="hero-bubble">“올해는 회사 사정이 어려워서 연봉 인상은 어렵겠어요.”</p>
        </div>
      </section>

      {/* 문제 */}
      <section aria-labelledby="problem-title">
        <h3 id="problem-title">어려운 대화는 연습할 상대가 없어요</h3>
        <ul className="cards three">
          <li>
            <span className="card-icon" aria-hidden="true">🫂</span>
            <strong>친구는 봐줘요</strong>
            <p>진짜 상대처럼 버텨 주지 않아서 연습이 되지 않아요.</p>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">💭</span>
            <strong>머릿속 연습은 늘 내 뜻대로</strong>
            <p>상상 속 상대는 내 말에 고개를 끄덕여 줘요.</p>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🎯</span>
            <strong>실전은 한 번뿐</strong>
            <p>망치면 되돌릴 수 없고, 왜 안 됐는지도 아무도 알려 주지 않아요.</p>
          </li>
        </ul>
      </section>

      {/* 니즈 */}
      <section aria-labelledby="needs-title">
        <h3 id="needs-title">이런 마음, 있으셨죠?</h3>
        <ul className="needs">
          <li>
            <span aria-hidden="true">😰</span> <strong>상대가 화내면 어떡하지?</strong> — 상대 성격 유형별로 미리 부딪혀 봐요.
          </li>
          <li>
            <span aria-hidden="true">🤐</span> <strong>첫 마디를 모르겠어.</strong> — 밀린 순간마다 바꿔 말할 문장을 드려요.
          </li>
          <li>
            <span aria-hidden="true">❓</span> <strong>내가 뭘 잘못한 거지?</strong> — 상대를 움직일 숨은 조건을 끝나고 공개해요.
          </li>
          <li>
            <span aria-hidden="true">🌋</span> <strong>하다 보면 울컥하거나 바로 물러서.</strong> — 그 순간으로 되감아 다르게
            말해 봐요.
          </li>
          <li>
            <span aria-hidden="true">🙈</span> <strong>남한테 상담하기는 창피해.</strong> — 혼자, 익명으로, 지금 바로 연습해요.
          </li>
        </ul>
      </section>

      {/* 누가 */}
      <section aria-labelledby="who-title">
        <h3 id="who-title">이럴 때 쓰세요</h3>
        <ul className="cards two">
          <li>
            <span className="card-icon" aria-hidden="true">💼</span>
            <strong>직장인</strong>
            <p>연봉 협상, 업무 과다 거절, 실수 보고, 퇴사 통보</p>
            <small>평가·연봉 시즌, 이직 전에</small>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🧑‍💼</span>
            <strong>팀장·관리자</strong>
            <p>저성과자 면담, 아쉬운 평가 전달, 팀원 갈등 중재</p>
            <small>평가 면담 전에</small>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🏠</span>
            <strong>가족</strong>
            <p>명절 불참, 결혼·진로 반대, 돈 부탁 거절, 부모 돌봄 분담</p>
            <small>명절이나 큰 결정 전에</small>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🚪</span>
            <strong>생활 속 갈등</strong>
            <p>층간소음, 집주인과 보증금·수리 문제, 환불 요청</p>
            <small>문제가 생겼을 때 바로</small>
          </li>
        </ul>
      </section>

      {/* 어떻게 */}
      <section id="how" aria-labelledby="how-title">
        <h3 id="how-title">이렇게 연습해요</h3>
        <ol className="steps">
          <li>
            <strong>상황과 상대 고르기</strong>
            <p>상황, 상대 성격(원칙형·회피형·훈계형 등), 내 목표를 골라요.</p>
          </li>
          <li>
            <strong>실전처럼 대화하기</strong>
            <p>상대는 근거 없이는 양보하지 않아요. 표정으로 반응을 보여 줘요.</p>
          </li>
          <li>
            <strong>속마음 공개</strong>
            <p>상대가 사실 어디까지 양보할 수 있었는지, 무엇에 움직였을지 알려 줘요.</p>
          </li>
          <li>
            <strong>그 순간으로 되감기</strong>
            <p>밀린 순간부터 다시 해 보고, 지난번과 결과를 비교해요.</p>
          </li>
        </ol>
        <figure className="demo">
          <figcaption>연봉 협상 예시</figcaption>
          <p className="demo-line">
            <span className="demo-try">1차: “그럼 어쩔 수 없죠” → 인상 0% · 관계 0</span>
            <span aria-hidden="true" className="demo-arrow">⏪</span>
            <span className="demo-try better">2차: 성과 수치 + 시장 시세 + 대안 제시 → 인상 4% · 관계 +2</span>
          </p>
        </figure>
      </section>

      {/* 왜 다른가 */}
      <section aria-labelledby="why-title">
        <h3 id="why-title">AI 챗봇에게 역할극을 시키는 것과 무엇이 다른가요?</h3>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col">보통의 AI 역할극</th>
                <th scope="col">어려운 대화 리허설</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>상대가 금방 설득당해 줘요</td>
                <td>정해진 규칙에 따라, 근거와 대안이 있어야 양보해요</td>
              </tr>
              <tr>
                <td>“잘하셨어요” 같은 막연한 피드백</td>
                <td>밀린 순간의 내 말, 이유, 바꿔 말할 문장까지</td>
              </tr>
              <tr>
                <td>상대 속은 끝까지 몰라요</td>
                <td>끝나면 숨은 조건과 상대의 속마음을 공개해요</td>
              </tr>
              <tr>
                <td>다시 하려면 처음부터</td>
                <td>밀린 순간으로 되감아 다시 하고 결과를 비교해요</td>
              </tr>
              <tr>
                <td>이겼는지 졌는지만</td>
                <td>얻은 것과 관계, 두 가지를 함께 봐요</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 안심 */}
      <section aria-labelledby="safe-title">
        <h3 id="safe-title">안심하고 연습하세요</h3>
        <ul className="needs">
          <li>
            <span aria-hidden="true">🔒</span> 연습 대화는 따로 저장하지 않아요. 실제 이름이나 연락처는 넣지 마세요.
          </li>
          <li>
            <span aria-hidden="true">🤖</span> 상대 대사는 AI(Google Gemini)가 만들어요. 대화 내용은 이를 위해 AI 서비스로
            보내져요.
          </li>
          <li>
            <span aria-hidden="true">🫶</span> 연습 중 위험한 상황이 보이면 연습을 멈추고 도움받을 곳(109, 112, 1366 등)을
            안내해요.
          </li>
          <li>
            <span aria-hidden="true">🙈</span> 상대의 숨은 조건은 대화가 끝날 때까지 서버에만 있어요. 미리 볼 수 없어요.
          </li>
        </ul>
      </section>

      {/* 다음 계획 */}
      <section aria-labelledby="next-title">
        <h3 id="next-title">앞으로 만들 것</h3>
        <ul className="cards two">
          <li>
            <span className="card-icon" aria-hidden="true">✍️</span>
            <strong>내 상황 직접 넣기</strong>
            <p>“우리 팀장”, “우리 엄마”처럼 내 상황 그대로 연습해요.</p>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">📝</span>
            <strong>실전 메모</strong>
            <p>첫 마디, 근거, 물러설 선을 한 장으로 정리해 실전 직전에 봐요.</p>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🎙️</span>
            <strong>말로 하는 연습</strong>
            <p>말로 하고, 상대 대사도 목소리로 들어요.</p>
          </li>
          <li>
            <span className="card-icon" aria-hidden="true">🏢</span>
            <strong>기업·교육용</strong>
            <p>관리자 면담 교육, 의료·상담 현장의 어려운 대화 교육에.</p>
          </li>
        </ul>
      </section>

      <section className="final-cta" aria-labelledby="final-title">
        <h3 id="final-title">미뤄 둔 그 대화, 여기서 먼저 해 보세요.</h3>
        <Start label="지금 연습하기" />
      </section>
    </article>
  );
}
