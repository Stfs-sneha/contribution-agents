-- An organization's ideas page for GSoC 2027, found before Google publishes the accepted list.
alter table public.organizations add column next_ideas_url text;

-- Your own requests go first, then the daily work, then Scout's long list of projects.
create or replace function public.claim_job() returns setof public.jobs
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.jobs set state = 'failed', locked_until = null, error = coalesce(error, 'Stopped before finishing 3 times')
  where id in (
    select j.id from public.jobs j
    where j.state = 'running' and j.locked_until < now() and j.attempts >= 3
    for update skip locked
  );

  return query
  update public.jobs set state = 'running', attempts = attempts + 1, locked_until = now() + interval '10 minutes'
  where id = (
    select j.id from public.jobs j
    where (j.state = 'queued' and j.run_after <= now())
       or (j.state = 'running' and j.locked_until < now() and j.attempts < 3)
    order by case when j.dedupe_key like 'request:%' then 0 when j.kind in ('expand_org', 'score_repo') then 2 else 1 end, j.run_after, j.id
    limit 1
    for update skip locked
  )
  returning *;
end $$;
