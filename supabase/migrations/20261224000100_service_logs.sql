-- 서비스 로그. 쓰기는 Edge Function(service-log)만 한다.
-- 사용자 번호, IP, 입력한 글, 오류 메시지 원문을 담을 칸은 일부러 만들지 않았다.
-- 이벤트 이름의 허용 목록은 supabase/functions/service-log/handler.ts에 있다. 여기서는 형식만 한 번 더 막는다.

create table public.service_logs (
  id          bigint generated always as identity primary key,
  event_name  text not null check (event_name ~ '^[a-z_]{1,40}$'),
  level       text not null check (level in ('info', 'warn', 'error')),
  page        text not null check (page ~ '^[a-z]{1,20}$'),
  -- 걸린 시간(밀리초). 잴 것이 없는 이벤트는 비워 둔다
  duration_ms integer check (duration_ms between 0 and 600000),
  -- 정해진 짧은 코드만: 'turn:502'(어떤 요청이 몇 번 상태로 실패), 'TypeError'(오류 종류)
  code        text check (code ~ '^[A-Za-z_]{1,30}(:[0-9]{1,3})?$'),
  -- 브라우저에서 일이 생긴 시각
  occurred_at timestamptz not null,
  -- 서버가 받은 시각
  created_at  timestamptz not null default now()
);
create index service_logs_created_at_idx on public.service_logs (created_at desc);
create index service_logs_event_idx on public.service_logs (event_name, created_at desc);

-- 요청 빈도 세기. IP 원문 대신, 비밀 값을 섞어 날마다 달라지는 해시만 잠깐 둔다
create table public.service_log_hits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (bucket, window_start)
);
create index service_log_hits_window_idx on public.service_log_hits (window_start);

-- RLS를 켜고 정책을 만들지 않는다 = 일반 사용자는 아무 행도 읽고 쓸 수 없다. 권한도 함께 거둔다
alter table public.service_logs enable row level security;
alter table public.service_log_hits enable row level security;
revoke all on public.service_logs, public.service_log_hits from public, anon, authenticated;
grant select, insert, delete on public.service_logs to service_role;
grant select, insert, update, delete on public.service_log_hits to service_role;

-- 빈도를 세고, 한도 안이면 로그를 저장한다. 저장했으면 true, 한도를 넘었으면 false
create function public.write_service_log(
  p_client text, p_event text, p_level text, p_page text,
  p_duration integer, p_code text, p_occurred timestamptz
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  n integer;
begin
  -- 한 IP: 1분에 60개
  insert into public.service_log_hits as h (bucket, window_start)
    values ('ip:' || p_client, date_trunc('minute', now()))
    on conflict (bucket, window_start) do update set hits = h.hits + 1
    returning hits into n;
  if n > 60 then return false; end if;

  -- 서비스 전체: 1분에 300개
  insert into public.service_log_hits as h (bucket, window_start)
    values ('all', date_trunc('minute', now()))
    on conflict (bucket, window_start) do update set hits = h.hits + 1
    returning hits into n;
  if n > 300 then return false; end if;

  -- 서비스 전체: 하루 20,000개 (저장 공간 보호)
  insert into public.service_log_hits as h (bucket, window_start)
    values ('day', date_trunc('day', now()))
    on conflict (bucket, window_start) do update set hits = h.hits + 1
    returning hits into n;
  if n > 20000 then return false; end if;

  insert into public.service_logs (event_name, level, page, duration_ms, code, occurred_at)
    values (p_event, p_level, p_page, p_duration, p_code, p_occurred);
  return true;
end $$;

-- 오래된 것 지우기: 로그 30일, 빈도 기록 이틀
create function public.purge_service_logs() returns void
language sql security invoker set search_path = ''
as $$
  delete from public.service_logs where created_at < now() - interval '30 days';
  delete from public.service_log_hits where window_start < now() - interval '2 days';
$$;

-- 함수는 기본으로 누구나 부를 수 있어서 반드시 거둔다
revoke all on function public.write_service_log(text, text, text, text, integer, text, timestamptz) from public, anon, authenticated;
revoke all on function public.purge_service_logs() from public, anon, authenticated;
grant execute on function public.write_service_log(text, text, text, text, integer, text, timestamptz) to service_role;
grant execute on function public.purge_service_logs() to service_role;
