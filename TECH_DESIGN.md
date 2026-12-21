[← 문서 목록](docs/README.md) · [기획서](docs/plan.md) · [페르소나](docs/personas.md) · [5 Whys](docs/5whys.md) · [PRD](docs/prd.md) · **기술 설계서** · [ERD](docs/erd.md) · [작업 일지](docs/worklog.md) · [다음 작업](docs/next-steps.md) · [개발 기록](docs/dev-notes.md)

# 기술 설계서

어려운 대화를 AI 상대와 연습하는 웹 서비스가 **어떻게 만들어졌는지** 정리한 문서입니다.

> 2026-12-21 · [서비스 열기](https://tough-talk-rehearsal.onrender.com)

## 1. 구조

```mermaid
flowchart LR
    B["브라우저 (React)"] -->|"/api"| S["서버 (Express)"]
    S -->|"판정·대사·조언"| G["Gemini API"]
    S -->|"상대 대사"| T["Google Cloud TTS"]
    B -->|"로그인·기록 저장"| F["Firebase Auth·Firestore"]
    S -->|"관리자·통계·탈퇴"| F
    style S fill:#7358ff,color:#fff,stroke:#7358ff
```

| 영역 | 기술 | 위치 |
|---|---|---|
| 화면 | React, TypeScript, Vite | `src/` |
| 서버 | Node.js, Express, zod | `server/` |
| 공용 타입·규칙 | TypeScript | `shared/` |
| 관리자 | firebase-admin (서비스 계정) | `server/admin/` |
| 데이터베이스·로그인 | Firebase Firestore, Authentication | `src/account.ts`, `firestore.rules` |
| 배포 | Render (`main` 푸시 후 검사를 통과하면 자동 배포) | `render.yaml` |

### 대화 한 턴

```mermaid
sequenceDiagram
    participant U as 브라우저
    participant S as 서버
    participant G as Gemini
    U->>S: 내 말
    S->>S: 위험 낱말 검사
    S->>G: 무엇을 한 말인지 판정
    G-->>S: 판정 (JSON)
    S->>S: 규칙 엔진이 양보 단계 결정
    S->>G: 그 결정에 맞는 대사 요청
    G-->>S: 대사
    S->>S: 숨은 조건이 새는지 검사
    S-->>U: 상대의 대답과 표정
```

### 주요 결정

| 결정 | 이유 |
|---|---|
| **양보는 AI가 아니라 서버 규칙이 정한다** | AI가 쉽게 설득당하는 것을 막는다 |
| **숨은 조건은 결과 전까지 서버에만 둔다** | 개발자 도구로 미리 볼 수 없게 한다 |
| **비회원은 Firebase 익명 로그인을 쓴다** | 이름과 이메일 없이도 사용자별로 기록을 나누고, 나중에 구글로 전환할 수 있다. [자세히](docs/guest-login.md) |
| **Supabase 대신 Firebase를 쓴다** | 무료 Supabase는 활동이 적으면 일시 정지될 수 있다 |

## 2. 데이터 사전

사용자 기록은 Firestore `users`에, 날짜별 익명 통계는 `stats`에, 관리자 접속기록은 `adminLogs`에 저장합니다. 도감 카드는 `users` 문서 안에 map으로 들어 있습니다. 카드의 전체 필드는 [ERD](docs/erd.md)에 있습니다.

| 테이블 | 필드 | 자료형 | 필수 | 키 | 설명 |
|---|---|---|---|---|---|
| users | uid | string | 필수 | PK | 문서 ID, 회원·비회원 고유 번호 |
| users | v | int | 필수 | | 기록 형식 버전 |
| users | progress | map | 필수 | | 상황별 최고 단계 |
| users | collection | map | 필수 | | 도감 카드 모음 |
| users | updatedAt | timestamp | 필수 | | 마지막 저장 시각 |
| collection(카드) | scenarioId | string | 필수 | PK(복합) | 상황 ID |
| collection(카드) | personalityId | string | 필수 | PK(복합) | 상대 성격 ID |
| collection(카드) | bestLevel | int | 선택 | | 최고 합의 단계 |

대화 내용은 DB에 저장하지 않습니다. 서버 메모리에만 두고 최대 6시간 뒤 지웁니다.

## 3. 보안

- **비회원:** 익명 계정도 본인 문서만 접근합니다. 확인된 구글 이메일이 없어 관리자 기능은 모두 403입니다. 90일 동안 쓰지 않으면 서버가 지웁니다.
- **접근 권한:** 로그인한 사용자(비회원 포함)가 본인 문서만 읽고, 쓰고, 지울 수 있습니다. 그 밖의 경로는 모두 거부합니다.
- **입력 검사:** 정해진 필드 4개만 허용하고 자료형과 개수를 확인합니다.
- **키 보관:** 로컬은 `.env`(Git 제외), 배포는 Render 환경변수에 둡니다. Gemini·음성 키는 브라우저로 보내지 않습니다.
- **관리자:** 지정한 구글 계정 하나만 쓸 수 있고, 서버가 요청마다 로그인 토큰을 확인합니다. 삭제는 5분 안에 다시 로그인했을 때만 됩니다. 회원 정보를 보거나 지울 때마다 접속기록을 남기고 400일 보관합니다.
- **회원 탈퇴:** 5분 안에 다시 로그인한 토큰의 주인만 지웁니다. 서버가 계정을 먼저 잠그고 기록과 계정을 지워서, 다른 기기가 기록을 다시 만들지 못합니다.
- **비용 보호:** IP별 요청 횟수와 하루 AI 요청 수(3,000번)를 제한합니다.

## 4. 외부 API

| API | 용도 | 오류 대응 | 환경변수 |
|---|---|---|---|
| Gemini | 판정, 대사, 조언, 대본 카드 | 시간 제한 25초(긴 작업 60초). 형식이 틀리면 기본값 사용, 호출이 실패하면 그 턴을 취소하고 안내 | `GEMINI_API_KEY` |
| Google Cloud TTS | 상대 목소리 | 시간 제한 15초. 실패하면 글자로 계속 | `GOOGLE_TTS_API_KEY` |
| Firebase | 로그인, 기록 저장 | 오류별 안내, 브라우저 기록은 유지 | `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` |
| Firebase (서버) | 관리자 화면, 익명 통계, 회원 탈퇴 | 통계 저장에 실패하면 다음에 다시 저장. 키가 없으면 기능이 꺼짐 | `FIREBASE_SERVICE_ACCOUNT`, `ADMIN_EMAIL` |

## 5. 테스트 기록

푸시할 때마다 [GitHub Actions](https://github.com/JinSeongJae/tough-talk-rehearsal/actions)가 타입 검사, 자동 테스트, 빌드를 돌립니다. 아래는 2026-12-21에 확인한 주요 항목입니다.

| ID | 상황 | 실제 결과 | 확인한 곳 | 판정 |
|---|---|---|---|---|
| TC-01 | 정상 등록 | 대화 생성 201, 발언 200, 상대 대답 받음 | 배포 사이트 | ✅ |
| TC-02 | 조회 | 재조회 200, 대화 3개와 1턴 일치 | 배포 사이트 | ✅ |
| TC-03 | 잘못된 입력 | 공백 400, 501자 400, 없는 상황 404 | 배포 사이트 | ✅ |
| TC-04 | 다른 사용자 접근 차단 | 비로그인 읽기 403. 가상 계정 B로 A의 기록 조회·수정·삭제 모두 거부 | 배포 DB, 에뮬레이터 | ✅ |
| TC-05 | 되감기 | 0% → 4%, 관계 0 → +2 | 자동 테스트 | ✅ |
| TC-06 | AI 연결 오류 | 502 안내, 그 턴은 취소 | 자동 테스트 | ✅ |
| TC-07 | 저장과 재조회 | 브라우저 기록을 지우고 다시 열어도 계정에서 돌아옴 | 배포 사이트 | ✅ |
| TC-08 | 관리자 접근 차단 | 비로그인·가짜 토큰 401 | 배포 사이트 | ✅ |
| TC-09 | 다른 기기가 저장하는 중에 탈퇴 | 10번 모두 기록과 계정이 남지 않음 | 에뮬레이터 | ✅ |
| TC-10 | 관리자 접속기록 | 조회·삭제마다 남음. 남기지 못하면 진행하지 않음 | 자동 테스트, 에뮬레이터 | ✅ |
| TC-11 | 비회원 중복 생성 | 탭 3개에서 3번씩 동시에 요청해도 계정 1개. 다시 열어도 같은 계정 | 브라우저, 에뮬레이터 | ✅ |
| TC-12 | 비회원 접근 차단 | 다른 사용자 기록 조회·등록·수정·삭제 403, 관리자 기능 403 | 에뮬레이터, 자동 테스트 | ✅ |
| TC-13 | 비회원 → 구글 전환 | 새 구글 계정은 같은 번호 유지. 가입한 계정이면 기록을 합치고 비회원 계정 삭제 | 에뮬레이터 | ✅ |
| TC-14 | 비회원 삭제와 90일 정리 | 직접 지우면 계정과 기록 삭제. 90일 지난 비회원만 정리하고 회원은 유지 | 에뮬레이터, 자동 테스트 | ✅ |
| TC-15 | 익명 로그인이 꺼짐 | 오류 없이 연습 가능, 기록은 브라우저에 저장 | 브라우저 | ✅ |

## 6. 실행 방법

Node.js 22.12 이상이 필요합니다.

```bash
npm install
# .env.example을 .env로 복사하고 GEMINI_API_KEY 입력
npm run dev
```

http://localhost:5173 을 엽니다. 음성과 로그인은 키가 없으면 꺼지고, 나머지는 그대로 동작합니다.

## 7. 미해결 문제와 다음 작업

- 음성 통화를 실제 마이크로 확인
- 회원 탈퇴를 배포 사이트에서 실제 구글 계정으로 확인
- 대화 도중 새로고침하면 첫 화면으로 돌아가는 문제
- 상담 번호를 공식 출처로 재확인
- 사용자 5~10명 사용성 테스트

전체 목록은 [다음 작업 계획](docs/next-steps.md)에 있습니다.
