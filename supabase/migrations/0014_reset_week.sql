-- 0014_reset_week.sql
-- "Reset this week" (M5.6, CLAUDE.md ruling 2026-09-26): remove every
-- assignment — and with it every shift note — for one branch and one pay week,
-- in one transaction, like close_day (0006).
--
-- What it keeps: day_overrides (open/closed days) and day_notes. It touches
-- neither table. It never touches the other branch or any other week.
--
-- Three guards, all server-side:
--   1. p_week_start must be a Monday — every week key is (weekStart ruling).
--   2. A finalized week is rejected up front. The per-row lock trigger (0007)
--      would also reject every delete, but an EMPTY locked week has no rows
--      for it to fire on, and a reset must never "succeed" on a finalized
--      week. Same errcode and message as the trigger.
--   3. p_expected — the shift count the confirm showed the manager. The
--      action cannot be undone, so it must remove exactly what was promised:
--      if another manager added or removed a shift in between, the count
--      differs, the function raises, and the whole delete rolls back (audit
--      rows included). SQLSTATE 'TH409' lets the client say "the roster
--      changed" instead of showing a raw error.
--
-- SECURITY INVOKER (the default): RLS applies to the caller, the lock trigger
-- still guards each row, and the audit trigger records every removed shift
-- with its full old data — times and note. That is the only trace left.

create or replace function reset_week(
  p_branch_id uuid,
  p_week_start date,
  p_expected integer
)
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_removed integer;
begin
  if p_week_start is null or extract(isodow from p_week_start) <> 1 then
    raise exception 'Week start % is not a Monday.', p_week_start
      using errcode = 'invalid_parameter_value';
  end if;

  if p_expected is null or p_expected < 0 then
    raise exception 'Expected shift count is required.'
      using errcode = 'invalid_parameter_value';
  end if;

  if exists (
    select 1 from week_locks wl
     where wl.branch_id = p_branch_id
       and wl.week_start = p_week_start
       and wl.locked
  ) then
    raise exception
      'Week starting % is locked for this branch; unlock it before editing.',
      p_week_start
      using errcode = 'check_violation';
  end if;

  delete from assignments
   where branch_id = p_branch_id
     and date between p_week_start and p_week_start + 6;

  get diagnostics v_removed = row_count;

  if v_removed <> p_expected then
    raise exception
      'The roster changed: expected % shifts, found %. Nothing was removed.',
      p_expected, v_removed
      using errcode = 'TH409';
  end if;

  return v_removed;
end;
$$;

revoke all on function reset_week(uuid, date, integer) from public;
grant execute on function reset_week(uuid, date, integer) to authenticated;
