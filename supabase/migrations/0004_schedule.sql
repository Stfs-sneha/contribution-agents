-- Runs the agents every 5 minutes. It does nothing until both Vault entries exist:
--   project_url  https://<project>.supabase.co
--   secret_key   a secret API key of the project (sb_secret_...)
create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.start_tick() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  project_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  secret_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key');
begin
  if project_url is null or secret_key is null then return null; end if;
  return net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/tick',
    headers := jsonb_build_object('content-type', 'application/json', 'apikey', secret_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
end $$;
revoke execute on function public.start_tick() from public, anon, authenticated;
grant execute on function public.start_tick() to service_role;

select cron.schedule('tick', '*/5 * * * *', 'select public.start_tick()');
-- Keep a week of schedule history.
select cron.schedule('tidy-schedule-history', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
