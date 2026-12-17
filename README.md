# 어려운 대화 리허설 (tough-talk-rehearsal)

말하기 어려운 대화를 실전 전에 연습하는 웹앱입니다.
연봉 협상, 명절 불참 통보, 층간소음 항의처럼 정해진 상황을 고르거나 **내 상황을 직접 적으면**, AI가 연기하는 상대와 대화할 수 있습니다.
상대는 쉽게 넘어가지 않고, 대화가 끝나면 **상대의 숨은 조건과 속마음**을 공개합니다. **밀린 순간으로 되감아** 다시 해 보고 결과를 비교할 수도 있습니다.

## 기획 문서

- [사용자 페르소나](docs/personas.md)
- [5 Whys: 문제의 근본 원인](docs/5whys.md)
- [기획서](docs/plan.md)
- [다음 작업 계획](docs/next-steps.md)

## 흐름

상황 설정 → 대화(장면 화면, 표정·대사창) → 결과(결과·관계 두 축, 숨은 조건 공개, 밀린 순간과 대안 문장) → 되감기 → 시도 비교

## 구조

| 부분 | 기술 |
|---|---|
| 화면 | Vite + React + TypeScript |
| 서버 | Node + Express + TypeScript (`tsx`로 실행) |
| AI | Google Gemini (`@google/genai`). `LLM_PROVIDER=anthropic`이면 Claude |
| 검증·테스트 | zod, vitest |

- 한 턴 처리: **판정 AI**(구조화된 JSON, 같은 말에는 같은 판정) → **규칙 엔진**(결정적, 상대가 언제 양보할지 코드가 정함) → **연기 AI**(대사 1~3문장) → **출력 가드**(숨은 조건이 새지 않았는지 검사, 걸리면 한 번 다시 만들고 그래도 걸리면 기본 대사).
- **보안 원칙:** 숨은 조건은 서버에만 있고, 대화가 끝나 결과를 볼 때까지 브라우저로 보내지 않습니다. AI 키는 서버의 환경 변수에만 있습니다.
- **안전:** 발언이나 직접 적은 상황에서 위험 신호(데이트·가정폭력, 자해·자살, 직장 내 괴롭힘·성희롱, 스토킹, 학대)가 보이면 연습을 멈추고 상담 번호(109, 112, 1366, 117, 1350)를 안내합니다.
- **개인정보:** 연락처·식별번호가 보이면 AI로 보내기 전에 막습니다. 대화와 만든 상황은 저장하지 않고 서버 메모리에만 잠시 둡니다.

## 내 컴퓨터에서 실행

Node 22.12 이상이 필요합니다.

```powershell
npm install
copy .env.example .env   # 그다음 .env를 열어 GEMINI_API_KEY= 뒤에 키를 직접 넣기
npm run dev              # http://localhost:5173
```

- Gemini 키는 [Google AI Studio](https://aistudio.google.com/apikey)에서 만듭니다. `.env`는 `.gitignore`에 있어 저장소에 올라가지 않습니다.
- `npm test` 테스트, `npm run typecheck` 타입 검사
- `npx tsx scripts/play-stage.ts --stage 2 --mode full --games 3` 도전 단계를 실제 AI로 몇 판 해 보고, 깰 수 있는지와 한 판당 AI 비용을 잽니다 (`--mode base`면 앞 단계 방법만 써서 못 깨는지 확인). 단가는 `.env`의 `PRICE_INPUT_PER_M`, `PRICE_OUTPUT_PER_M`(100만 토큰당 달러)로 바꿀 수 있습니다.

## Render에 배포

`render.yaml`에 설정이 들어 있습니다.

1. [Render](https://render.com)에 GitHub 계정으로 가입합니다.
2. 대시보드에서 **New → Blueprint**를 누르고 이 저장소를 고릅니다.
3. `GEMINI_API_KEY` 값을 묻는 칸에 키를 붙여 넣고 **Apply**를 누릅니다.
4. 몇 분 뒤 `https://tough-talk-rehearsal-xxxx.onrender.com` 같은 주소가 생깁니다. 이후 `main`에 푸시할 때마다 자동으로 다시 배포됩니다.

알아 둘 점

- **무료 서버는 15분 동안 접속이 없으면 잠들고**, 다음 접속 때 깨어나는 데 1분쯤 걸립니다. 잠들거나 다시 배포되면 진행 중인 대화는 사라집니다. 시연 전에 한 번 열어 두세요.
- 공개 주소는 누구나 쓸 수 있으므로 **사용량 제한**이 켜져 있습니다. IP당 10분에 대화 60턴, 상황 만들기 8번, 그리고 서버 전체 하루 AI 호출 3000번(`DAILY_AI_LIMIT`)입니다. Google AI Studio에서도 키의 사용량 한도나 결제 알림을 설정해 두세요.
- Gemini의 데이터 처리 방식은 Google 약관을 따릅니다. 서비스로 운영하기 전에 사용 중인 등급(무료·유료)의 약관을 확인하세요.

## 폴더

```
server/   서버 (engine: 규칙 엔진, llm: 판정·연기·가드, feedback: 결과, custom: 내 상황 만들기, safety: 위험 신호)
shared/   서버·화면 공용 타입과 데이터
src/      화면 (screens: 각 화면, vn: 장면 연출)
tests/    테스트
scripts/  실제 AI로 확인하는 스크립트
```
