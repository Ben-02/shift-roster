-- 0007_day_lock_enforcement.sql
-- Make the week lock a real server-side boundary. Two defects, one migration:
--
-- 1. reject_locked_week_writes() NEVER REJECTED ANYTHING. PL/pgSQL sets TG_OP
--    to 'INSERT' / 'UPDATE' / 'DELETE' in UPPER CASE, and 0003 compared it
--    against lower-case literals. Both branches were therefore unreachable and
--    the function fell straight through to `return coalesce(new, old)`. Every
--    write into a finalized week has been accepted since M1; the lock has only
--    ever been enforced by the client hiding its buttons.
--
-- 2. The trigger was attached to `assignments` only, so even once it works,
--    a day inside a locked week could still be opened or closed. Whether a day
--    trades is exactly what decides which shifts may exist on it, so the lock
--    has to cover day_overrides too.
--
-- CLAUDE.md: locked weeks reject edits unless explicitly unlocked, and the
-- server is the boundary so a buggy client cannot bypass it. M5 builds
-- finalize on top of this, so it must hold before M5, not after.
--
-- week_locks itself stays deliberately unguarded: that is how a week is
-- unlocked. date_trunc('week', d) is the Monday of d's ISO week, which matches
-- the Mon–Sun pay-week / weekStart ruling exactly.

create or replace function reject_locked_week_writes()
returns trigger
language plpgsql
as $$
begin
  -- New location (insert / update target). TG_OP is upper case.
  if tg_op in ('INSERT', 'UPDATE') then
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
  if tg_op in ('UPDATE', 'DELETE') then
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

-- The assignments trigger from 0003 already points at this function and picks
-- the fixed body up automatically. day_overrides needs its own; the function
-- reads branch_id and date off new/old, and day_overrides carries both.
-- Named to sort before touch_day_overrides so the lock check runs first; the
-- audit trigger is AFTER, so a rejected write is never stamped or audited.
drop trigger if exists enforce_week_lock on day_overrides;

create trigger enforce_week_lock
  before insert or update or delete on day_overrides
  for each row execute function reject_locked_week_writes();
