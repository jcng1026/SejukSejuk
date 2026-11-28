-- FMEA #1: the free Supabase project pauses after about a week without requests, and then
-- sign-in fails for everyone. /api/health calls this on a schedule (GitHub Actions), which
-- counts as activity and keeps the project awake. It reads no table and reveals nothing.

create function public.health()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select true
$$;

revoke execute on function public.health() from public;
grant execute on function public.health() to anon, authenticated;
