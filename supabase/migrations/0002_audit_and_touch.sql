-- 0002_audit_and_touch.sql
-- Auto-maintain updated_at/updated_by, and write the append-only audit_log.

-- ---------------------------------------------------------------------------
-- Touch: stamp updated_at (and updated_by from the JWT if the client left it
-- null) on every insert/update of a user-editable row.
-- ---------------------------------------------------------------------------
create or replace function set_updated_metadata()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if new.updated_by is null then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger touch_assignments
  before insert or update on assignments
  for each row execute function set_updated_metadata();

create trigger touch_employees
  before insert or update on employees
  for each row execute function set_updated_metadata();

create trigger touch_day_overrides
  before insert or update on day_overrides
  for each row execute function set_updated_metadata();

-- ---------------------------------------------------------------------------
-- Audit: append-only trail on every mutation of the audited tables.
-- SECURITY DEFINER so the insert into audit_log bypasses that table's RLS
-- (audit_log has no client write policy — it is written only through here).
-- ---------------------------------------------------------------------------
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
    case when tg_op in ('update','delete') then to_jsonb(old) end,
    case when tg_op in ('insert','update') then to_jsonb(new) end,
    auth.uid()
  );

  return coalesce(new, old);
end;
$$;

create trigger audit_assignments
  after insert or update or delete on assignments
  for each row execute function write_audit_log();

create trigger audit_employees
  after insert or update or delete on employees
  for each row execute function write_audit_log();

create trigger audit_day_overrides
  after insert or update or delete on day_overrides
  for each row execute function write_audit_log();

create trigger audit_week_locks
  after insert or update or delete on week_locks
  for each row execute function write_audit_log();
