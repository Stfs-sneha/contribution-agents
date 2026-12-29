-- New skills should give new matches soon, not the next morning.
create function public.refresh_matches() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.jobs as j (kind, dedupe_key) values ('sync_orgs', 'request:sync_orgs')
  on conflict (dedupe_key) do update
    set state = 'queued', attempts = 0, run_after = now(), locked_until = null, error = null
    where j.state in ('done', 'failed');
  return new;
end $$;
revoke execute on function public.refresh_matches() from public, anon, authenticated;

create trigger skills_changed after update of skills on public.profile
  for each row when (old.skills is distinct from new.skills)
  execute function public.refresh_matches();
