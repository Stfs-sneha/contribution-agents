-- Adds up AI cost. It runs with the caller's own rights, so only the agents and the owner see a total.
create function public.ai_spent_since(since timestamptz) returns numeric
language sql stable security invoker set search_path = ''
as $$
  select coalesce(sum(u.cost_usd), 0) from public.ai_usage u where u.created_at >= since;
$$;
revoke execute on function public.ai_spent_since(timestamptz) from public, anon;
grant execute on function public.ai_spent_since(timestamptz) to authenticated, service_role;
