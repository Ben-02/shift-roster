-- 0010_week_lock_metadata.sql
-- Stamp who finalized a week, and when, on every lock and unlock.
--
-- `week_locks` was the one user-editable table with no touch trigger. Its
-- `locked_by` was therefore NEVER SET by anything — no client writes it, and
-- nothing filled it in — while `locked_at` only ever took its insert default.
-- So a week unlocked and re-finalized kept the timestamp of the first lock,
-- and no row has ever recorded who did it.
--
-- CLAUDE.md requires lock/unlock to be audited, and M5's hours screen shows
-- "Finalised by <name> · <date>" in the finalize bar. `audit_log` already
-- carries the full trail (0002 + the 0008 payload fix), but reading the
-- current state should not mean replaying an audit table, so the row keeps its
-- own attribution.
--
-- Separate function from set_updated_metadata(): these are different columns,
-- and the semantics differ too. The touch trigger only FILLS A NULL
-- `updated_by`, because a client may legitimately pass one; here every write
-- re-stamps, since the point is who performed *this* lock or unlock. An
-- upsert that hits ON CONFLICT DO UPDATE otherwise keeps the previous row's
-- `locked_by`, which would name the wrong manager.

create or replace function set_lock_metadata()
returns trigger
language plpgsql
as $$
begin
  -- now() is the TRANSACTION timestamp, matching set_updated_metadata(). Each
  -- lock or unlock is its own statement from the client, so each gets its own.
  new.locked_at := now();
  -- coalesce, not a plain assignment: a write with no JWT (a migration, or a
  -- service-role fix-up) must not blank out an existing attribution.
  new.locked_by := coalesce(auth.uid(), new.locked_by);
  return new;
end;
$$;

-- BEFORE, so the stamped values are what lands in the row AND what the AFTER
-- audit trigger records as new_data.
drop trigger if exists touch_week_locks on week_locks;

create trigger touch_week_locks
  before insert or update on week_locks
  for each row execute function set_lock_metadata();
