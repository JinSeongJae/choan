[← 문서 목록](README.md)

# 서비스 로그

어떤 기능이 쓰이고 어디서 오류가 나는지 보려고 남깁니다. **누가** 했는지와 **무슨 말을** 했는지는 남기지 않습니다.

```mermaid
flowchart LR
    B["브라우저<br/>sendLog()"] -->|"정해 둔 값만"| F["Edge Function<br/>service-log"]
    F -->|"검증 통과"| R["빈도 확인 + 저장<br/>write_service_log()"]
    R --> T[("service_logs")]
```

## 남기는 것

| 칸 | 내용 |
|---|---|
| `event_name` | 이벤트 이름 (허용 목록에 있는 것만) |
| `level` | `info`, `warn`, `error` |
| `page` | 화면 이름 (`intro`, `chat` 등. 주소가 아님) |
| `duration_ms` | 걸린 시간 |
| `code` | 오류일 때만. `turn:502`(요청 이름과 상태 번호) 또는 `TypeError`(오류 종류) |
| `occurred_at`, `created_at` | 생긴 시각, 서버가 받은 시각 |

| 언제 | 이벤트 | 코드 위치 |
|---|---|---|
| 화면 이동 | `page_view` | `src/App.tsx` |
| 주요 기능 | `practice_started`, `turn_completed`, `practice_ended`, `result_viewed`, `rewind_used`, `call_started`, `custom_scenario_requested`, `swap_started`, `swap_turn_completed`, `swap_finished` | `src/api.ts` |
| 기록 저장 | `record_saved`, `record_save_failed` (브라우저) | `src/screens/Result.tsx` |
| | `account_saved`, `account_save_failed` (계정) | `src/account.ts` |
| API 오류 | `api_error` | `src/api.ts`, `src/sound.ts`, `src/account.ts` |
| 프로그램 오류 | `program_error` | `src/main.tsx`, `src/screens/ErrorBoundary.tsx` |

**남기지 않는 것:** 대화 내용, 이름, 이메일, 계정 번호, 대화 번호, 주소, 키와 토큰, 오류 메시지 원문, IP. 안전 안내가 나왔다는 사실도 민감할 수 있어 남기지 않습니다.

## 익명 인증을 쓰지 않은 이유

Supabase 익명 로그인을 검토했고, 쓰지 않기로 했습니다.

| | 익명 로그인 | 지금 방식 |
|---|---|---|
| **개인 식별** | 방문자마다 계정 번호가 생김 | 없음 |
| **남용 방지** | IP당 1시간에 30개까지 계정을 새로 만들 수 있어 CAPTCHA가 따로 필요 | IP와 서비스 전체로 직접 제한 |
| **관리** | 오래된 익명 계정을 직접 지워야 함 | 자동 삭제 |

이 앱은 이미 Firebase 익명 계정을 쓰므로 계정이 두 벌이 되고, 처리방침은 "대화를 시작할 때" 비회원 번호를 만든다고 약속합니다. 로그에는 누구인지가 필요 없습니다.

**대신 한 남용 방지**
- 허용한 사이트 주소에서 온 요청만 받음
- 이벤트·레벨·화면·코드 허용 목록. 모르는 칸이 하나라도 있으면 거절. 본문 512자 이하
- IP마다 1분 60개, 전체 1분 300개, 하루 20,000개. IP는 날마다 달라지는 해시로만 최대 약 3일 보관
- 로그는 30일 뒤 삭제

**남는 한계:** 브라우저 밖에서는 사이트 주소(`Origin`)와 IP 헤더를 꾸밀 수 있습니다. 그래서 가짜 로그를 완전히 막지는 못하고, 전체 한도로 피해를 줄입니다. 한도가 차면 진짜 로그도 잠시 빠집니다. 로그 숫자를 정확한 통계로 쓰지 마세요.

## 배포

> [!WARNING]
> `sb_secret_...` 키와 `service_role` 키는 복사할 일이 없습니다. Supabase가 함수에 저절로 넣어 줍니다. Render, GitHub, 채팅에 넣지 마세요.

1. **처리방침 먼저.** 아래 [처리방침에 넣을 내용](#처리방침에-넣을-내용)을 `public/privacy.html`에 넣고 알립니다. 지금 방침은 바뀌기 7일 전에 알린다고 약속합니다.
2. **프로젝트 만들기.** [Supabase](https://supabase.com/dashboard)에서 새 프로젝트를 만듭니다. 지역은 서울(Northeast Asia)을 고릅니다. 프로젝트 주소에 나오는 ID를 아래 `<프로젝트ID>`에 넣습니다.
3. **표 만들기.** 왼쪽 SQL Editor에 두 파일을 차례로 붙여 넣고 실행합니다.
   - `supabase/migrations/20261224000100_service_logs.sql` (표, RLS, 빈도 제한)
   - `supabase/migrations/20261224000200_service_logs_cron.sql` (자동 삭제)
4. **함수 올리기.** 프로젝트 폴더에서 실행합니다.
   ```bash
   npx supabase login
   npx supabase functions deploy service-log --project-ref <프로젝트ID>
   ```
5. **함수 설정.** 첫 명령이 만든 값을 두 번째 명령의 `<임의값>`에 넣습니다.
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   npx supabase secrets set LOG_IP_SALT=<임의값> LOG_ALLOWED_ORIGINS=https://tough-talk-rehearsal.onrender.com --project-ref <프로젝트ID>
   ```
6. **앱에서 켜기.** Render → Environment에 아래 값을 넣고 다시 배포합니다. 지우고 다시 배포하면 꺼집니다.
   ```
   VITE_LOG_URL=https://<프로젝트ID>.supabase.co/functions/v1/service-log
   ```

## 검증

**1. 코드:** `npm test` (`tests/log.test.ts`)

**2. 함수** (Git Bash)
```bash
URL=https://<프로젝트ID>.supabase.co/functions/v1/service-log
SITE=https://tough-talk-rehearsal.onrender.com
NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
send() { curl -s -o /dev/null -w "%{http_code}\n" -H "Origin: $1" -H "Content-Type: application/json" -d "$2" $URL; }
OK="{\"event\":\"page_view\",\"level\":\"info\",\"page\":\"intro\",\"occurredAt\":\"$NOW\"}"

send $SITE "$OK"                                   # 204 저장됨
send https://evil.example "$OK"                    # 403 다른 사이트
send $SITE '{"event":"hack"}'                      # 400 허용 목록에 없음
for i in $(seq 65); do send $SITE "$OK"; done | sort | uniq -c   # 뒤쪽은 429
```

**3. 권한** (SQL Editor). 표 두 개 모두 `rowsecurity`가 true이고, 두 번째 결과가 0줄이어야 합니다.
```sql
select tablename, rowsecurity from pg_tables where tablename like 'service_log%';
select grantee, privilege_type from information_schema.role_table_grants
where table_name like 'service_log%' and grantee in ('anon', 'authenticated');
```

**4. 앱:** 사이트에서 한 판을 해 본 뒤 확인합니다.
```sql
select created_at, event_name, level, page, duration_ms, code
from public.service_logs order by id desc limit 50;
```

**5. 장애:** 개발자 도구 Network에서 `service-log` 주소를 차단하고 한 판을 해 봅니다. 앱은 그대로 돌아가야 합니다.

## 자주 볼 쿼리

```sql
-- 최근 7일 오류
select code, count(*) from public.service_logs
where level = 'error' and created_at > now() - interval '7 days' group by code order by 2 desc;

-- 기능별 걸린 시간 (중간값, 느린 5%)
select event_name, count(*),
  percentile_cont(0.5) within group (order by duration_ms) as p50,
  percentile_cont(0.95) within group (order by duration_ms) as p95
from public.service_logs where duration_ms is not null group by event_name order by 2 desc;
```

## 처리방침에 넣을 내용

켜기 전에 넣을 초안입니다. 실제로 고른 지역에 맞게 고치세요.

- **1장 표:** 서비스를 이용하는 동안 자동으로 · 이용한 기능과 화면 이름, 걸린 시간, 오류 종류, 시각(누구인지 알 수 있는 정보 없음) · 오류를 찾고 서비스 고치기 · 30일
- **1장 표:** 서비스를 이용하는 동안 자동으로 · 접속 IP를 되돌리기 어렵게 바꾼 값 · 지나치게 많은 로그 막기 · 최대 3일
- **2장 표:** Supabase · 서비스 로그 저장 · 위 로그, 접속 IP · 고른 지역과 Supabase 시설이 있는 국가, 이용하는 동안 · 30일 (Supabase 자체 접속 기록은 Supabase 정책에 따름)

[관리대장](privacy/inventory.md)과 [외부 API 현황표](privacy/external-api.md)에도 같은 내용을 더합니다.

## 알아 둘 것

- 무료 Supabase 프로젝트는 7일 동안 활동이 적으면 멈출 수 있습니다. 멈춰도 앱은 그대로 돌아가고 로그만 빠집니다.
- 이벤트를 더할 때는 `handler.ts`의 `EVENTS`에 이름을 넣고 **함수를 먼저** 배포합니다. 앱을 먼저 배포하면 새 로그가 400으로 거절됩니다.
