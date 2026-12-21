<div align="center">

# 어려운 대화 리허설

**말하기 어려운 대화, 실전 전에 한 번 져 보세요.**

쉽게 넘어가지 않는 AI 상대와 미리 부딪혀 보고, 끝나면 상대의 속마음을 알려 드려요.

[**▶ 바로 써 보기**](https://tough-talk-rehearsal.onrender.com) · [PRD](docs/prd.md) · [기획서](docs/plan.md)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/tests-287%20passed-2ea44f)
![Render](https://img.shields.io/badge/deploy-Render-46E3B7?logo=render&logoColor=white)

<img src="docs/images/intro.jpg" width="23%" alt="첫 화면: 말하기 어려운 대화, 실전 전에 한 번 져 보세요" />
<img src="docs/images/chat.jpg" width="23%" alt="대화 화면: 팀장이 회사 가이드라인을 들어 1% 인상만 제안" />
<img src="docs/images/result.jpg" width="23%" alt="결과 화면: 팀장은 사실 5%까지 가능했다는 속마음 공개" />
<img src="docs/images/collection.jpg" width="23%" alt="속마음 도감: 상황과 성격별 카드" />

</div>

> 첫 접속은 무료 서버가 깨어나느라 1분쯤 걸릴 수 있어요.

## 왜 만들었나

연봉 협상, 명절 불참 통보, 층간소음 항의처럼 **어려운 대화는 실전이 한 번뿐**이에요. 기본 상황을 깰수록 퇴사 통보, 빌려준 돈 돌려받기, 전세 보증금 협상, 결혼식 비용 나누기가 하나씩 열려요.
친구는 봐주고, 머릿속 상대는 내 뜻대로 움직이고, 일반 AI 채팅은 금방 설득당해요.
그리고 실패해도 상대가 속으로 무엇을 원했는지는 끝내 알 수 없어요.

이 서비스의 상대에게는 **숨은 양보 조건**이 있어서, 그 조건을 건드리는 말을 해야 움직여요. 대화가 끝나면 그 조건과 속마음을 모두 공개해요.

## 주요 기능

| | 기능 | 설명 |
|---|---|---|
| 🎭 | **버티는 AI 상대** | 성격 유형 8가지(원칙 방패형, 회피·뭉개기형, 꼰대 훈계형 …). 양보는 AI가 아니라 규칙 엔진이 정해서 쉽게 설득당하지 않아요 |
| 🔓 | **속마음 공개** | 끝나면 상대의 걱정, 실제 양보 한도, 내가 건드린 조건을 보여 줘요 |
| ⏪ | **되감기·비교** | 밀린 순간으로 돌아가 다시 하고, 시도끼리 결과를 비교해요 |
| ✍️ | **내 상황 직접 넣기** | 내 고민을 몇 줄 적으면 AI가 연습 상황을 만들어 줘요 |
| 🪜 | **도전 단계** | 상황마다 3단계 (예: 연봉 5% → 7% → 10%). 단계마다 상대가 더 까다로워지고 새 속사정이 생겨요 |
| 📖 | **속마음 도감** | 상황 × 성격마다 카드 한 장. 알게 된 속마음과 조건이 쌓여요 |
| 🔊 | **상대 목소리** | 캐릭터마다 다른 목소리. 짜증 나면 빨라지고, 양보할 땐 느려져요 |
| 🎵 | **배경음악·효과음** | 음원 파일 없이 브라우저에서 만든 잔잔한 음악과 해금 효과음 |
| 📝 | **실전 대본 카드** | 첫마디·근거·받아칠 말을 한 장으로 정리해 복사하거나 이미지로 저장해요 |
| 🗣️ | **내 말버릇** | 3판부터, 되풀이되는 밀린 순간과 조언을 알려 줘요 |
| 🔄 | **역할 바꾸기** | 상대 자리에서 AI가 하는 내 말을 들어 봐요 |
| 📞 | **음성 통화 모드** | 말로만 주고받아요 (실제 마이크 확인 전) |
| 👤 | **구글 로그인** | 단계와 도감을 계정에 저장해서 기기를 바꿔도 이어서 해요 |
| 🛟 | **안전 장치** | 위험 신호가 보이면 연습을 멈추고 상담 번호(112, 109 등)를 안내해요 |

<details>
<summary>화면 더 보기</summary>
<br />
<img src="docs/images/setup.jpg" width="32%" alt="상황 설정: 도전 단계 선택, 다음 단계는 잠겨 있음" />
<img src="docs/images/chat.jpg" width="32%" alt="대화 화면" />
<img src="docs/images/result.jpg" width="32%" alt="결과 화면" />
</details>

## 어떻게 동작하나

```
나의 말 ─▶ ① 판정 AI ─▶ ② 규칙 엔진 ─▶ ③ 연기 AI ─▶ ④ 출력 가드 ─▶ 상대의 대답 (+ 목소리)
           무엇을 했나     얼마나 양보할까   대사 1~3문장    숨은 조건이 새지 않았나
           (구조화 JSON)   (결정적, 코드)
```

- **양보는 코드가 정해요.** 판정 AI는 내 말이 어떤 조건을 건드렸는지만 JSON으로 판단하고, 상대가 언제 얼마나 물러설지는 규칙 엔진이 정해요. 그래서 같은 말에는 같은 결과가 나와요.
- **숨은 조건은 서버에만 있어요.** 결과 화면 전까지는 브라우저로 보내지 않고, AI 대사에 새면 다시 만들어요.
- **키는 서버에만 있어요.** Gemini, 음성, Firebase 설정은 모두 서버 환경 변수에 있어요. 설정이 없으면 그 기능만 꺼져요.
- **대화는 저장하지 않아요.** 서버 메모리에만 두고 최대 6시간 뒤 지워요. 계정에는 단계와 도감만 저장해요. 말버릇은 분류 태그만 이 브라우저에 남겨요.

## 기술

| 영역 | 사용 |
|---|---|
| 화면 | React 19, TypeScript, Vite, 웹툰풍 장면 그림 (Gemini 이미지 생성, 그림 갈아 끼우기로 눈 깜빡임·입 움직임), Web Audio (배경음악) |
| 서버 | Node.js, Express 5, TypeScript (`tsx`로 실행) |
| AI | Google Gemini (`@google/genai`), `LLM_PROVIDER=anthropic`이면 Claude |
| 음성 | Google Cloud Text-to-Speech (Chirp 3: HD) |
| 로그인·기록 | Firebase Authentication (구글), Cloud Firestore |
| 검증 | zod, vitest (테스트 287개) |
| 배포 | Render (싱가포르), `main`에 푸시하면 자동 배포 |

## 내 컴퓨터에서 실행

Node 22.12 이상이 필요해요.

```powershell
npm install
copy .env.example .env   # 그다음 .env를 열어 GEMINI_API_KEY= 뒤에 키를 넣기
npm run dev              # http://localhost:5173
```

| 환경 변수 | 필요 | 설명 |
|---|---|---|
| `GEMINI_API_KEY` | 필수 | [Google AI Studio](https://aistudio.google.com/apikey)에서 발급 |
| `GOOGLE_TTS_API_KEY` | 선택 | 상대 목소리. Text-to-Speech API만 쓸 수 있게 제한한 키 |
| `FIREBASE_API_KEY` 외 3개 | 선택 | 구글 로그인. 설정 방법은 [다음 작업 계획](docs/next-steps.md)의 "로그인" |

- `.env`는 `.gitignore`에 있어서 저장소에 올라가지 않아요.
- `npm test` 테스트, `npm run typecheck` 타입 검사
- `npx tsx scripts/play-stage.ts --scenario holiday --stage 2 --mode full --games 3`: 도전 단계를 실제 AI로 몇 판 해 보고, 깰 수 있는지와 한 판당 AI 비용을 재요.
- `npx tsx scripts/check-tts.ts 폴더`: 캐릭터별 목소리 샘플을 만들어요.

## Render에 배포

`render.yaml`에 설정이 들어 있어요.

1. [Render](https://render.com) → **New → Blueprint** → 이 저장소를 골라요.
2. `GEMINI_API_KEY`를 넣고 **Apply**를 눌러요. 음성과 로그인은 나중에 Environment에서 넣어도 돼요.
3. 이후 `main`에 푸시할 때마다 자동으로 다시 배포돼요.

알아 둘 점
- **무료 서버는 15분 동안 접속이 없으면 잠들어요.** 깨어나는 데 1분쯤 걸리고, 진행 중인 대화는 사라져요.
- 공개 주소라 **사용량 제한**이 켜져 있어요. IP당 10분에 대화 60턴, 상황 만들기 8번, 서버 전체 하루 AI 호출 3000번(`DAILY_AI_LIMIT`)이에요.
- Gemini의 데이터 처리는 Google 약관을 따라요. 서비스로 운영하기 전에 사용하는 등급의 약관을 확인하세요.

## 문서

| 문서 | 내용 |
|---|---|
| [PRD](docs/prd.md) | 요구사항, 받아들이는 기준, 성공 지표, 출시 계획 |
| [기획서](docs/plan.md) | 배경, 차별점, 사용자 흐름, 화면 구성 |
| [사용자 페르소나](docs/personas.md) | 지훈·수아·민재 |
| [5 Whys](docs/5whys.md) | 문제의 근본 원인 |
| [작업 일지](docs/worklog.md) | 날짜별로 한 일 |
| [다음 작업 계획](docs/next-steps.md) | 진행 중인 작업과 체크리스트 |
| [개인정보처리방침](public/privacy.html) | 초안 |

## 폴더

```
server/   서버 (engine: 규칙 엔진, llm: 판정·연기·가드, feedback: 결과, custom: 내 상황 만들기,
          safety: 위험 신호, tts: 상대 목소리)
shared/   서버·화면 공용 타입과 규칙 (도감·기록 합치기 등)
src/      화면 (screens: 각 화면, vn: 장면 연출, music.ts: 배경음악, account.ts: 로그인)
tests/    테스트
scripts/  실제 AI·음성으로 확인하는 스크립트
docs/     기획 문서와 스크린샷
```
