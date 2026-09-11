-- 0008_audit_payload_fix.sql
-- write_audit_log() has been recording WHAT changed but never the change.
--
-- Same root cause as 0007: PL/pgSQL sets TG_OP in UPPER CASE, and 0002
-- compared it against lower-case literals when choosing the payloads. Both
-- CASE expressions fell through to NULL, so every audit_log row since M1 has
-- old_data = null and new_data = null. (`action` was right, because that used
-- lower(tg_op) rather than a comparison.)
--
-- CLAUDE.md requires every mutation to be written to the append-only
-- audit_log; an entry with no before/after is not an audit trail. Existing
-- rows cannot be repaired — that data was never captured — so this fixes the
-- trail from here on.
--
-- Unchanged otherwise: still SECURITY DEFINER so the insert bypasses
-- audit_log's RLS (the table has no client write policy), and still derives a
-- row_id for the composite-key tables.

create or replace function write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row_id text;
begin
  v_row_id := coalesce(
    (to_jsonb(new) ->> 'id'),
    (to_jsonb(old) ->> 'id'),
    -- composite-key tables (day_overrides, week_locks) have no single id
    concat_ws(
      ':',
      coalesce(to_jsonb(new) ->> 'branch_id', to_jsonb(old) ->> 'branch_id'),
      coalesce(to_jsonb(new) ->> 'date', to_jsonb(new) ->> 'week_start',
               to_jsonb(old) ->> 'date', to_jsonb(old) ->> 'week_start')
    )
  );

  insert into audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    v_row_id,
    lower(tg_op),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
    auth.uid()
  );

  return coalesce(new, old);
end;
$$;
