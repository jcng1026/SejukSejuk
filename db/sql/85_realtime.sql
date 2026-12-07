-- Realtime: the bell and the home board subscribe to these tables (api-spec §5).
-- RLS still applies to every row a subscriber receives. Safe to run again.
do $$
declare
  v_table text;
begin
  foreach v_table in array array['notifications', 'orders'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end
$$;
