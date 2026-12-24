[← 문서 목록](../README.md) · [개요](README.md) · [수집·이용 안내](consent.md) · [관리대장](inventory.md) · [접근 권한](access.md) · [테스트 결과](tests.md) · **외부 API** · [체크리스트](checklist.md)

# 외부 AI API 데이터 처리 현황표

이용자의 정보가 **어느 회사로, 왜 가는지** 정리한 문서입니다.

```mermaid
flowchart LR
    U["이용자 브라우저"] -->|"내 말"| S["서버<br/>(Render)"]
    S -->|"내 말"| G["Gemini"]
    S -->|"상대 대사만"| T["Cloud TTS"]
    U -->|"로그인·기록"| F["Firebase"]
    style S fill:#1f2d45,color:#fff,stroke:#1f2d45
```

## 보내는 정보

| 서비스 | 보내는 정보 | 목적 | 처리하는 곳 |
|---|---|---|---|
| **Gemini API** | 내가 한 말, 직접 넣은 상황 | 판정, 상대 대사, 결과 정리 | Google 시설이 있는 국가 |
| **Cloud Text-to-Speech** | AI 상대의 대사 (내 말은 보내지 않음) | 목소리 만들기 | 지역을 지정하지 않음 |
| **Firebase Authentication** | 고유 번호, IP. 구글 로그인은 이름과 이메일도 | 비회원 시작, 로그인 | 미국 |
| **Firestore** | 도전 단계, 도감, 관리자 접속기록, 이용 로그 | 기록 저장 | 한국 (서울) |
| **Render** | 서비스 이용 중 오가는 정보 | 서버 운영 | 싱가포르 |
| **브라우저 음성 인식** | 목소리 (음성 입력을 켰을 때) | 말을 글자로 바꾸기 | 브라우저 회사 (서버를 거치지 않음) |

이름, 이메일, 계정 번호는 AI에 보내지 않습니다.

## Gemini API가 데이터를 쓰는 방식

| | 무료 사용량 | 유료 사용량 |
|---|---|---|
| **제품 개선에 사용** | 사용함. 사람이 검토할 수 있음 | 사용하지 않음 |
| **개인정보 입력** | 넣지 말라고 안내함 | 데이터 처리 부속 약관에 따라 처리 |
| **보관** | 제품 개선에 활용 | 정책 위반 탐지용으로 일정 기간 (안내된 기간 55일) |

> [!IMPORTANT]
> 앱이 쓰는 키의 프로젝트는 **유료 등급(Tier 1)**입니다 (2026-12-21 Google AI Studio에서 확인). 키나 결제 설정을 바꾸면 다시 확인합니다.

Google은 Cloud Text-to-Speech의 글과 음성을 기록하지 않는다고 안내합니다.

> [!WARNING]
> Gemini API 약관은 18세 미만을 대상으로 하거나 **이들이 이용할 가능성이 큰 서비스**에 쓰지 못하게 합니다. 그래서 만 18세 이상만 이용하도록 안내합니다.

## 확인할 것

- [x] Gemini 키가 유료 등급인지
- [x] Firestore 저장 지역
- [ ] 각 서비스의 데이터 처리 약관 (위탁 문서)
- [x] 처리방침의 국외 이전 항목과 이 표가 같은지

## 출처

- [Gemini API 추가 약관](https://ai.google.dev/gemini-api/terms) (2026-03-23 시행본)
- [Gemini API 사용 정책과 데이터 보관](https://ai.google.dev/gemini-api/docs/usage-policies)
- [Cloud Text-to-Speech 데이터 기록](https://cloud.google.com/text-to-speech/docs/data-logging)
- [Firebase 개인정보 보호와 보안](https://firebase.google.com/support/privacy)
- [Render 로그 보관 기간](https://render.com/docs/logging)
