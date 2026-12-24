-- 매일 새벽 4시 10분(한국 시각, UTC 19:10)에 오래된 로그를 지운다
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('purge-service-logs', '10 19 * * *', 'select public.purge_service_logs()');
