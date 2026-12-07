-- Privileges: default deny. Runs first, before any function below is created.
-- The hosted project auto-exposes new objects, the local one does not (config.jsonc);
-- revoking here makes both behave identically.

-- Tables and sequences: nothing for anon or authenticated until granted below.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- Functions: Postgres grants EXECUTE on new functions to PUBLIC by default, and a per-schema
-- ALTER DEFAULT PRIVILEGES cannot remove that global default. So: no implicit EXECUTE for
-- anyone on functions this role creates, and each file grants back only what each role needs.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema private revoke all on functions from public;
revoke all on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

revoke all on schema private from public, anon, authenticated;

-- Signed-in users may only READ (RLS decides which rows). All writes go through
-- SECURITY DEFINER RPCs that check role and state first.
grant select on
  public.profiles, public.service_types, public.orders, public.completions,
  public.attachments, public.payments, public.flags, public.whatsapp_messages,
  public.notifications, public.audit_log, public.app_config, public.ai_blocked_log
to authenticated;
