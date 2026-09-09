-- 0003_week_lock_enforcement.sql
-- Enforce week locks server-side so a buggy/malicious client can't edit a
-- finalized week (CLAUDE.md: locked weeks reject edits unless unlocked).
--
-- date_trunc('week', d) returns the Monday of d's ISO week — this matches the
-- Mon–Sun pay-week / weekStart ruling exactly.

create or replace function reject_locked_week_writes()
returns trigger
language plpgsql
as $$
begin
  -- New location (insert / update target).
  if tg_op in ('insert', 'update') then
    if exists (
      select 1 from week_locks wl
      where wl.branch_id = new.branch_id
        and wl.week_start = date_trunc('week', new.date)::date
        and wl.locked
    ) then
      raise exception
        'Week starting % is locked for this branch; unlock it before editing.',
        date_trunc('week', new.date)::date
        using errcode = 'check_violation';
    end if;
  end if;

  -- Old location (update source / delete). Guards moving a row OUT of, or
  -- deleting a row from, a locked week.
  if tg_op in ('update', 'delete') then
    if exists (
      select 1 from week_locks wl
      where wl.branch_id = old.branch_id
        and wl.week_start = date_trunc('week', old.date)::date
        and wl.locked
    ) then
      raise exception
        'Week starting % is locked for this branch; unlock it before editing.',
        date_trunc('week', old.date)::date
        using errcode = 'check_violation';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

-- Name sorts before touch_/audit_ triggers so the lock check runs first.
create trigger enforce_week_lock
  before insert or update or delete on assignments
  for each row execute function reject_locked_week_writes();
