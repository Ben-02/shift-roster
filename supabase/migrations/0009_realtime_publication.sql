-- 0009_realtime_publication.sql
-- Live sync (M4). Supabase Realtime streams row changes only for tables that
-- are members of the `supabase_realtime` publication, which starts out empty
-- on every project. Add the three tables the roster screen draws from, so a
-- shift, a day open/close or a week lock made on one manager's phone reaches
-- the others within seconds (BUILD_PLAN §3 M4).
--
-- What is NOT changed:
--   * REPLICA IDENTITY stays DEFAULT. Delete events then carry only the primary
--     key, which is all the client needs: assignments are removed by `id`, and
--     day_overrides / week_locks by their (branch_id, date | week_start) key.
--   * employees is not published. The staff picker refreshes when the roster
--     regains focus, and staff changes are rare and never pay-affecting.
--   * RLS still applies to the stream: Realtime evaluates the select policies
--     from 0004 per subscriber, so only signed-in managers receive rows.
--
-- Idempotent, and runnable on a plain Postgres (used to exercise the
-- migrations in a throwaway container): the publication is created if the
-- project does not already have one, and each table is added only once.

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach v_table in array array['assignments', 'day_overrides', 'week_locks']
  loop
    if not exists (
      select 1
        from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end
$$;
