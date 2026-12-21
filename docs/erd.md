[← 문서 목록](README.md) · [기획서](plan.md) · [페르소나](personas.md) · [5 Whys](5whys.md) · [PRD](prd.md) · [기술 설계서](../TECH_DESIGN.md) · **ERD** · [작업 일지](worklog.md) · [다음 작업](next-steps.md) · [개발 기록](dev-notes.md)

# ERD

계정에 **무엇을 저장하고 무엇을 저장하지 않는지** 정리한 문서입니다.

| 컬렉션 | 담는 것 | 누가 접근하나 |
|---|---|---|
| **users** | 사용자별 도전 단계와 도감 카드 | 본인, 관리자(서버) |
| **stats** | 날짜별 익명 이용 횟수 | 서버만 |

## 사용자 기록: `users`

Firestore(NoSQL)를 씁니다. 도감 카드와 도전 단계는 별도 컬렉션이 아니라 **사용자 문서 안에 map으로** 들어 있습니다. 아래 그림은 관계를 보기 쉽게 나눠 그린 것입니다.

```mermaid
erDiagram
    USERS ||--o{ COLLECTION_CARD : "도감 카드를 모은다"
    USERS ||--o{ PROGRESS : "도전 단계를 깬다"

    USERS {
        string uid PK "문서 ID, 구글 로그인 고유 번호"
        int v "기록 형식 버전"
        map progress "상황별 최고 단계"
        map collection "도감 카드 모음"
        timestamp updatedAt "마지막 저장 시각"
    }
    COLLECTION_CARD {
        string scenarioId PK "상황 ID, 예: salary"
        string personalityId PK "상대 성격 ID, 예: rulebook"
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
    PROGRESS {
        string scenarioId PK "상황 ID, map의 키"
        int stage "달성한 최고 단계, map의 값"
    }
```

## 익명 통계: `stats`

`users`와 연결되지 않습니다. 문서 하나가 하루(한국 날짜, 예: `2026-12-21`)이고 횟수만 담습니다. 서버만 쓰고, 관리자 화면에서만 봅니다.

| 필드 | 뜻 |
|---|---|
| starts, finishes, rewinds | 대화 시작, 끝까지 함, 되감기 |
| cards, swaps, calls | 대본 카드, 역할 바꾸기, 음성 통화 |
| scenarios | 상황별 시작 횟수 (map) |
| aiCalls, aiInput, aiOutput, ttsChars | AI 호출·토큰, 음성 글자 수 |

## 언제 읽고 쓰나

| 기능 | 언제 | 코드 |
|---|---|---|
| **Create** | 로그인한 뒤 저장할 기록이 처음 생길 때 | `src/account.ts` `syncWith` |
| **Read** | 로그인할 때, 결과를 저장하기 전 | `src/account.ts` `syncWith` |
| **Update** | 연습 결과가 나왔을 때. 기존 기록과 합치고, 바뀐 것이 없으면 쓰지 않는다 | `shared/records.ts` `mergeRecords` |
| **Delete** | 회원 탈퇴할 때. 서버가 계정을 잠그고 문서와 계정을 지운다 | `server/admin/firebase.ts` `eraseUser` |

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
