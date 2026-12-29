-- People who want to use the app when it opens to others. Visitors can only add themselves, through join_waitlist.
create table public.waitlist (
  id bigint generated always as identity primary key,
  email text not null unique check (length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  skill text not null check (skill in ('JavaScript', 'Python', 'C++', 'Java', 'Rust', 'Machine learning', 'Something else')),
  created_at timestamptz not null default now()
);
create index waitlist_created_at on public.waitlist (created_at);
-- No policies: nobody reads the list with a public key. The owner sees it in the Supabase dashboard.
alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;
grant select, insert, update, delete on public.waitlist to service_role;

-- A second try with the same address gives the same answer, so the form never tells who is on the list.
create function public.join_waitlist(email text, skill text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.waitlist w where w.created_at > now() - interval '1 hour') >= 300
     or (select count(*) from public.waitlist) >= 20000 then
    raise exception 'waitlist_busy';
  end if;
  insert into public.waitlist (email, skill)
  values (lower(trim(join_waitlist.email)), join_waitlist.skill)
  on conflict do nothing;
end $$;
revoke execute on function public.join_waitlist(text, text) from public;
grant execute on function public.join_waitlist(text, text) to anon, authenticated;
