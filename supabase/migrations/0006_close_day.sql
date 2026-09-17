-- 0006_close_day.sql
-- Atomic "close a day that has shifts" (CLAUDE.md ruling 2026-09-10).
--
-- Closing a day is never blocked: the UI confirms inline ("Closing will remove
-- N rostered shifts.") and then deletes those assignments AND writes the
-- day_overrides row. Those two writes must not be able to half-happen — a
-- failed second call would otherwise silently leave shifts on a day the manager
-- believes is closed, and they would still count toward the week's hours. A
-- function body is one transaction, so this is all-or-nothing.
--
-- SECURITY INVOKER (the default): RLS still applies to the caller, and the
-- week-lock trigger from 0003 still rejects the delete inside a locked week.
-- The audit triggers fire per row as usual, so every removed shift is recorded.

create or replace function close_day(p_branch_id uuid, p_date date)
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_removed integer;
begin
  delete from assignments
   where branch_id = p_branch_id
     and date = p_date;

  get diagnostics v_removed = row_count;

  insert into day_overrides (branch_id, date, is_open)
  values (p_branch_id, p_date, false)
  on conflict (branch_id, date) do update
    set is_open    = false,
        -- ON CONFLICT keeps the existing row's updated_by, which the touch
        -- trigger then leaves alone (it only fills a null). Stamp it here so a
        -- reopen-then-close shows who closed it.
        updated_by = auth.uid(),
        updated_at = now();

  return v_removed;
end;
$$;

revoke all on function close_day(uuid, date) from public;
grant execute on function close_day(uuid, date) to authenticated;
