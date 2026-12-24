[← 문서 목록](README.md)

# 이용 로그

어떤 기능이 쓰이고 어디서 오류가 나는지 보려고 남깁니다. **누가** 했는지와 **무슨 말을** 했는지는 남기지 않습니다. 기본은 **꺼짐**입니다.

```mermaid
flowchart LR
    B["브라우저<br/>sendLog()"] -->|"정해 둔 값만"| S["우리 서버<br/>POST /api/logs"]
    S -->|"검증 후 1분치씩 묶어"| F[("Firestore<br/>serviceLogs")]
    F --> A["관리자 화면<br/>이용 로그 탭"]
```

## 남기는 것

| 항목 | 내용 |
|---|---|
| `event` | 이벤트 이름 (허용 목록에 있는 것만) |
| `level` | `info`, `warn`, `error` |
| `page` | 화면 이름 (`intro`, `chat` 등. 주소가 아님) |
| `durationMs` | 걸린 시간 |
| `code` | 오류일 때만. `turn:502`(요청 이름과 상태 번호) 또는 `TypeError`(오류 종류) |
| `at` | 생긴 시각 |

| 언제 | 이벤트 | 코드 위치 |
|---|---|---|
| 화면 이동 | `page_view` | `src/App.tsx` |
| 주요 기능 | `practice_started`, `turn_completed`, `practice_ended`, `result_viewed`, `rewind_used`, `call_started`, `custom_scenario_requested`, `swap_started`, `swap_turn_completed`, `swap_finished` | `src/api.ts` |
| 기록 저장 | `record_saved`, `record_save_failed` (브라우저) | `src/screens/Result.tsx` |
| | `account_saved`, `account_save_failed` (계정) | `src/account.ts` |
| API 오류 | `api_error` | `src/api.ts`, `src/sound.ts`, `src/account.ts` |
| 프로그램 오류 | `program_error` | `src/main.tsx`, `src/screens/ErrorBoundary.tsx` |

**남기지 않는 것:** 대화 내용, 이름, 이메일, 계정 번호, 대화 번호, 주소, 키와 토큰, 오류 메시지 원문, IP. 안전 안내가 나왔다는 사실도 민감할 수 있어 남기지 않습니다.

## 막아 둔 것

- **검증:** 이벤트·레벨·화면·코드 허용 목록(`shared/serviceLog.ts`). 모르는 항목이 하나라도 있으면 거절합니다.
- **빈도:** IP마다 10분에 300개, 서버 전체 하루 20,000개, 브라우저 한 번 열 때 200개. IP는 다른 요청 제한처럼 서버 메모리에서만 셉니다.
- **조회:** Firestore 규칙이 모든 이용자의 읽기·쓰기를 막습니다. 관리자만 서버를 거쳐 봅니다.
- **보관:** 30일 뒤 지웁니다.
- **실패해도 괜찮게:** 기다리지 않고 보내고, 실패하면 1분 쉽니다. 앱은 그대로 돌아갑니다.

**한계**
- 브라우저 밖에서 꾸민 요청은 형식만 맞으면 들어올 수 있습니다. 정확한 통계로 쓰지 마세요.
- 서버가 꺼져 있을 때 생긴 오류는 받을 곳이 없어 남지 않습니다.
- 1분마다 저장하므로 서버가 갑자기 멈추면 마지막 1분이 빠질 수 있습니다.

## 켜는 방법

**내 컴퓨터:** `.env`에 `VITE_SERVICE_LOG=1`을 넣고 `npm run dev`를 다시 실행합니다. `FIREBASE_SERVICE_ACCOUNT`와 `ADMIN_EMAIL`도 있어야 합니다. 로그는 운영과 같은 Firestore에 저장됩니다.

**실제 사이트**
1. 아래 내용을 `public/privacy.html`에 넣고 7일 전에 알립니다. 지금 방침은 이용 통계를 "날짜별 합계로만" 센다고 약속합니다.
2. Render → Environment에 `VITE_SERVICE_LOG=1`을 넣고 다시 배포합니다. 지우고 다시 배포하면 꺼집니다.

> 처리방침에 넣을 초안: 오류를 찾고 서비스를 고치려고 이용한 기능과 화면 이름, 걸린 시간, 오류 종류, 시각을 한 건씩 남기고 30일 뒤 지워요. 누가 했는지와 대화 내용은 담지 않아요.

2장 표의 Firestore 줄과 [관리대장](privacy/inventory.md)에도 "이용 로그, 30일"을 더합니다.

## 검증

1. `npm test` (`tests/log.test.ts`)
2. 켠 뒤 한 판을 해 보고 관리자 → **이용 로그**를 엽니다. 열 때 아직 저장하지 않은 로그도 함께 저장합니다.
3. 개발자 도구 Network에서 `/api/logs`를 차단하고 한 판을 해 봅니다. 앱은 그대로 돌아가야 합니다.

이벤트를 더할 때는 `shared/serviceLog.ts`의 `EVENTS`와 `src/screens/AdminServiceLogs.tsx`의 한글 이름에 함께 넣습니다.
