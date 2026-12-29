-- Tables -------------------------------------------------------------------

create table public.profile (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  singleton boolean not null unique default true check (singleton),
  user_id uuid unique references auth.users (id) on delete set null,
  email text,
  github_username text,
  skills text[] not null default '{}',
  level text not null default 'beginner' check (level in ('beginner', 'intermediate', 'advanced')),
  time_zone text not null default 'Asia/Kolkata',
  ai_budget_usd numeric not null default 5 check (ai_budget_usd >= 0)
);

create table public.organizations (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  slug text not null unique,
  name text not null,
  years int[] not null default '{}',
  tech_tags text[] not null default '{}',
  topic_tags text[] not null default '{}',
  source_url text,
  guidance_url text,
  ai_policy_url text,
  ideas_url text,
  match_score int check (match_score between 0 and 100)
);

create table public.repositories (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  full_name text not null unique check (full_name ~ '^[a-z0-9_.-]+/[a-z0-9_.-]+$'),
  organization_id bigint references public.organizations (id) on delete set null,
  origin text not null check (origin in ('gsoc', 'manual')),
  followed boolean not null default false,
  status text not null default 'ok' check (status in ('ok', 'unavailable', 'archived')),
  languages text[] not null default '{}',
  last_checked_at timestamptz
);
create index on public.repositories (organization_id);
create index on public.repositories (id) where followed;

create table public.health_scores (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null unique references public.repositories (id) on delete cascade,
  score int check (score between 0 and 100),
  reasons jsonb not null default '[]',
  checked_at timestamptz not null default now()
);

create table public.ai_policies (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null unique references public.repositories (id) on delete cascade,
  label text not null default 'unclear'
    check (label in ('allowed', 'disclose', 'no_ai_content', 'no_ai_at_all', 'unclear')),
  quote text,
  source_url text,
  content_hash text,
  checked_at timestamptz not null default now(),
  override_label text
    check (override_label in ('allowed', 'disclose', 'no_ai_content', 'no_ai_at_all', 'unclear')),
  override_url text,
  constraint override_needs_evidence
    check (override_label is null or coalesce(override_url, '') ~ '^https://[^[:space:]]+$')
);

create table public.maintainers (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null references public.repositories (id) on delete cascade,
  login text not null,
  merges int not null default 0,
  unique (repository_id, login)
);

create table public.activity_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null references public.repositories (id) on delete cascade,
  external_id text not null unique,
  kind text not null,
  actor text,
  title text not null,
  url text not null,
  occurred_at timestamptz not null
);
create index on public.activity_events (repository_id, occurred_at desc);

create table public.issues (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null references public.repositories (id) on delete cascade,
  number int not null,
  title text not null,
  url text not null,
  labels text[] not null default '{}',
  open boolean not null default true,
  assigned boolean not null default false,
  has_open_pr boolean not null default false,
  updated_at timestamptz not null,
  unique (repository_id, number)
);

create table public.replies (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  repository_id bigint not null references public.repositories (id) on delete cascade,
  external_id text not null unique,
  title text not null,
  url text not null,
  actor text not null,
  occurred_at timestamptz not null,
  seen boolean not null default false
);
create index on public.replies (repository_id);

create table public.jobs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('sync_orgs', 'expand_org', 'score_repo', 'check_policy', 'watch_repo', 'send_digest')),
  payload jsonb not null default '{}',
  dedupe_key text not null unique,
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  locked_until timestamptz,
  error text
);
create index on public.jobs (run_after) where state in ('queued', 'running');

create table public.agent_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  agent text not null,
  ok boolean not null,
  detail text,
  finished_at timestamptz not null default now()
);
create index on public.agent_runs (agent, finished_at desc);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  purpose text not null,
  input_tokens int not null,
  output_tokens int not null,
  cost_usd numeric not null
);
create index on public.ai_usage (created_at);

create table public.digests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  local_date date not null unique,
  sent_at timestamptz,
  used_ai boolean not null default false
);

-- Access: closed by default -------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profile p where p.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array[
    'profile', 'organizations', 'repositories', 'health_scores', 'ai_policies', 'maintainers', 'activity_events',
    'issues', 'replies', 'jobs', 'agent_runs', 'ai_usage', 'digests'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy owner_reads on public.%I for select to authenticated using ((select public.is_owner()))', t);
  end loop;
end $$;

-- What the owner may change. Column grants keep everything else read-only.
grant update (email, github_username, skills, level, time_zone, ai_budget_usd) on public.profile to authenticated;
create policy owner_edits on public.profile for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

grant update (seen) on public.replies to authenticated;
create policy owner_marks_seen on public.replies for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

grant insert (full_name, origin, followed), update (followed) on public.repositories to authenticated;
create policy owner_adds on public.repositories for insert to authenticated
  with check ((select public.is_owner()) and origin = 'manual');
create policy owner_follows on public.repositories for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

grant update (override_label, override_url) on public.ai_policies to authenticated;
create policy owner_corrects on public.ai_policies for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- Job queue -----------------------------------------------------------------

create function public.claim_job() returns setof public.jobs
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
    order by j.run_after, j.id
    limit 1
    for update skip locked
  )
  returning *;
end $$;
revoke execute on function public.claim_job() from public, anon, authenticated;
grant execute on function public.claim_job() to service_role;

-- Lets the owner ask for a check now. A finished request can be asked for again; a waiting one is not doubled.
create function public.request_job(kind text, repository_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if request_job.kind is null or request_job.kind not in ('check_policy', 'score_repo', 'watch_repo') then
    raise exception 'This job cannot be requested' using errcode = '22023';
  end if;
  if not exists (select 1 from public.repositories r where r.id = request_job.repository_id) then
    raise exception 'Unknown repository' using errcode = '22023';
  end if;
  insert into public.jobs as j (kind, payload, dedupe_key)
  values (
    request_job.kind,
    jsonb_build_object('repositoryId', request_job.repository_id),
    format('request:%s:%s', request_job.kind, request_job.repository_id)
  )
  on conflict (dedupe_key) do update
    set state = 'queued', attempts = 0, run_after = now(), locked_until = null, error = null
    where j.state in ('done', 'failed');
end $$;
revoke execute on function public.request_job(text, bigint) from public, anon;
grant execute on function public.request_job(text, bigint) to authenticated;
