[← 문서 목록](README.md) · [기획서](plan.md) · [페르소나](personas.md) · [5 Whys](5whys.md) · [PRD](prd.md) · [기술 설계서](../TECH_DESIGN.md) · **ERD** · [작업 일지](worklog.md) · [다음 작업](next-steps.md) · [개발 기록](dev-notes.md)

# ERD

계정에 **무엇을 저장하고 무엇을 저장하지 않는지** 정리한 문서입니다.

Firestore(NoSQL)를 씁니다. 컬렉션은 **세 개뿐**입니다.

| 컬렉션 | 문서 하나 | 담는 것 | 누가 접근하나 |
|---|---|---|---|
| **users** | 사용자 한 명 | 도전 단계와 도감 카드 | 본인, 관리자(서버) |
| **stats** | 하루 | 익명 이용 횟수 | 서버만 |
| **adminLogs** | 접속 한 번 | 관리자가 회원 정보를 본 기록 | 서버만 |
| **serviceLogs** | 1분치 묶음 | 화면 이동·기능 사용·오류 (누구인지 없음, [이용 로그](logging.md)) | 서버만 |

## 전체 구조

```mermaid
erDiagram
    AUTH ||--o| USERS : "uid가 같다"
    USERS ||--o{ PROGRESS : "안에 담는다"
    USERS ||--o{ CARD : "안에 담는다"

    AUTH["로그인 계정 (Firebase Authentication)"] {
        string uid PK "계정 고유 번호"
        string email "이메일, 비회원은 없음"
        string displayName "이름, 비회원은 없음"
    }
    USERS["users 문서"] {
        string uid PK "문서 ID"
        int v "저장 형식 버전, 지금은 1"
        map progress "상황별 최고 단계"
        map collection "도감 카드 모음"
        timestamp updatedAt "마지막 저장 시각"
    }
    PROGRESS["progress 항목 (users 안의 map)"] {
        string key "상황 ID, 예: salary"
        int value "달성한 최고 단계"
    }
    CARD["collection 항목 (users 안의 map)"] {
        string key "상황:성격, 예: salary:rulebook"
        string scenarioId "상황 ID"
        string personalityId "상대 성격 ID"
        array fears "알게 된 상대의 걱정"
        array conditions "양보 조건과 충족 여부"
        string ceilingLabel "실제 양보 한도, 예: 5%"
        int ceilingStage "한도를 알게 된 단계"
        string bestLabel "최고 합의 결과, 없으면 null"
        int bestLevel "최고 합의 단계, 없으면 null"
        int clearedStage "달성한 최고 단계"
        int plays "결과를 본 횟수"
        array innerLines "상대의 혼잣말, 최근 3개"
        int updatedAt "카드가 바뀐 시각(ms)"
    }
```

- `progress`와 `collection`은 별도 컬렉션이 아니라 **`users` 문서 안의 map**입니다. 문서 하나를 한 번에 저장하므로 둘 중 하나만 저장되는 일은 없습니다.
- **비회원**은 Firebase 익명 계정입니다. 회원과 같은 `users/{uid}`를 쓰고, 구글을 연결해도 `uid`가 그대로라 데이터를 옮기지 않습니다.
- `stats`는 누구의 기록인지 알 수 없게 어디에도 연결하지 않아서 그림에 없습니다.
- `adminLogs`는 회원 번호만 적어 두고 탈퇴해도 남기 때문에 그림에 없습니다.

## 사용자 기록: `users/{uid}`

실제로는 이런 모양으로 저장됩니다. 값은 예시입니다.

```json
{
  "v": 1,
  "progress": { "salary": 2, "holiday": 1 },
  "collection": {
    "salary:rulebook": {
      "scenarioId": "salary",
      "personalityId": "rulebook",
      "fears": ["상대의 걱정"],
      "conditions": [{ "description": "양보 조건", "met": true }],
      "ceilingLabel": "7%",
      "ceilingStage": 2,
      "bestLabel": "7%",
      "bestLevel": 3,
      "clearedStage": 2,
      "plays": 4,
      "innerLines": ["상대의 혼잣말"],
      "updatedAt": 1797829200000
    }
  },
  "updatedAt": "서버가 저장한 시각 (timestamp)"
}
```

## 익명 통계: `stats/{날짜}`

문서 ID는 한국 날짜(예: `2026-12-21`)이고 횟수만 담습니다. 서버만 쓰고, 관리자 화면에서만 봅니다.

| 필드 | 뜻 |
|---|---|
| visits | 사이트 방문 (탭마다 한 번) |
| starts, finishes, rewinds | 대화 시작, 끝까지 함, 되감기 |
| swaps, calls | 역할 바꾸기, 음성 통화 (cards는 실전 대본 카드를 없애며 2026-12-22부터 세지 않음) |
| scenarios | 상황별 시작 횟수 (map) |
| aiCalls, aiInput, aiOutput, ttsChars | AI 호출·토큰, 음성 글자 수 |

## 관리자 접속기록: `adminLogs/{자동 ID}`

관리자가 회원 정보를 보거나 지울 때마다 서버가 남기고, 400일 뒤 지웁니다.

| 필드 | 자료형 | 뜻 |
|---|---|---|
| at | timestamp | 접속한 시각 |
| admin | string | 관리자 고유 번호 |
| ip | string | 접속 IP |
| action | string | `list` 목록 보기, `view` 기록 보기, `delete` 삭제 |
| targets | array | 회원 고유 번호 |

## 언제 읽고 쓰나

| 기능 | 언제 | 코드 |
|---|---|---|
| **Create** | 비회원으로 시작하거나 로그인한 뒤 저장할 기록이 처음 생길 때 | `src/account.ts` `syncWith` |
| **Read** | 로그인할 때, 결과를 저장하기 전 | `src/account.ts` `syncWith` |
| **Update** | 연습 결과가 나왔을 때. 기존 기록과 합치고, 바뀐 것이 없으면 쓰지 않는다 | `shared/records.ts` `mergeRecords` |
| **Delete** | 회원 탈퇴, 비회원의 기록 지우기, 비회원이 90일 동안 쓰지 않을 때. 서버가 계정을 잠그고 문서와 계정을 지운다 | `server/admin/firebase.ts` `eraseUser` |

### 기록을 잃지 않는 방법

읽기와 쓰기는 **트랜잭션 하나로** 묶습니다. 여러 기기가 동시에 저장하면 Firestore가 다시 읽고 합치므로 서로의 기록을 덮어쓰지 않습니다. 오프라인이면 저장에 실패하고, 브라우저에 남은 기록을 다음 동기화 때 합칩니다.

| 상황 | 하는 일 |
|---|---|
| **계정의 `v`가 앱보다 높음** | 덮어쓰지 않고 새로고침을 안내한다 |
| **문서가 없음** | 계정이 남아 있는지 확인한 뒤에만 새로 만든다. 다른 기기에서 탈퇴한 계정이면 로그아웃하고 브라우저 기록도 지운다 |
| **탈퇴** | 서버가 계정 잠금 → 기록 삭제 → 계정 삭제 순서로 처리한다. 중간에 실패하면 잠금을 풀어 다시 시도할 수 있다 |
| **로그아웃** | 먼저 계정에 저장한다. 실패하면 멈추고, 그래도 로그아웃할지 묻는다 |

> [!IMPORTANT]
> 로그인한 사용자는 본인 문서만 읽고 쓸 수 있습니다. 규칙은 [firestore.rules](../firestore.rules)에 있습니다. 관리자 화면의 조회와 삭제는 서버를 거칩니다.

## 계정에 저장하지 않는 것

- **대화 내용:** 서버 메모리에만 두고 최대 6시간 뒤 지웁니다.
- **내 말버릇:** 밀린 순간의 분류 태그와 시각만 브라우저에 저장합니다.
- **이름·이메일:** 이 데이터베이스가 아니라 Firebase Authentication이 관리합니다.
