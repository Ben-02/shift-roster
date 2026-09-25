-- 0013_notes.sql
-- Shift notes and day notes (M5.6, CLAUDE.md ruling 2026-09-26).
--
-- Shift notes use the existing assignments.notes column; the only change is a
-- length cap. The chip shows just a 📝 marker, so 60 characters costs no grid
-- space. Every row has notes = null today, so the check cannot fail on apply.
-- The client trims and saves blank as null (src/domain/notes.ts).
--
-- Day notes are a new table: one note per branch per date, drawn in full on
-- the day card, which is why the cap (140) is tight. Why not a column on
-- day_overrides: a missing override row means "default rule", and a note
-- would have to create override rows just to hold text, conflating two facts.
-- Clearing a note deletes its row, so a stored note is never blank.
--
-- day_notes gets the same treatment as day_overrides:
--   * enforce_week_lock — reject_locked_week_writes() (0007) reads only
--     branch_id and date, which this table carries. Named to sort before
--     touch_, so a rejected write is never stamped; the audit trigger is AFTER.
--   * touch_ / audit_ — updated_by/updated_at and the append-only audit_log.
--     The composite key gives a `branch_id:date` row_id, as for day_overrides.
--   * RLS — any signed-in manager, full CRUD.
--   * Realtime — added to supabase_realtime so a note reaches every phone
--     within seconds. Default replica identity: a delete carries the key only,
--     which is all the client needs.
--
-- Writes go through set_day_note() below rather than a client upsert: the
-- touch trigger only fills a NULL updated_by, and ON CONFLICT keeps the
-- existing row's, so an edit would otherwise still name the note's first
-- author (the same reason close_day stamps it, 0006). It also makes "blank
-- clears the note" one server-side rule instead of a client branch.
--
-- Not copied by copy-last-week and not shown in the hours report (the client
-- never reads it there). Reset week (0014) keeps day notes.

alter table assignments
  add constraint assignments_notes_length
  check (char_length(notes) <= 60);

create table if not exists day_notes (
  branch_id uuid not null references branches,
  date date not null,
  note text not null,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  primary key (branch_id, date),
  -- Saved as the client normalizes it: trimmed, 1–140 characters.
  constraint day_notes_note_length check (
    note = btrim(note) and char_length(note) between 1 and 140
  )
);

create trigger enforce_week_lock
  before insert or update or delete on day_notes
  for each row execute function reject_locked_week_writes();

create trigger touch_day_notes
  before insert or update on day_notes
  for each row execute function set_updated_metadata();

create trigger audit_day_notes
  after insert or update or delete on day_notes
  for each row execute function write_audit_log();

alter table day_notes enable row level security;

create policy day_notes_all on day_notes
  for all to authenticated using (true) with check (true);

-- Save or clear one day's note. Blank (or null) deletes the row; otherwise
-- the trimmed text is upserted. SECURITY INVOKER: RLS applies to the caller,
-- the week-lock trigger rejects either write inside a finalized week, and the
-- audit trigger records it. Returns the stored note, or null when cleared.
create or replace function set_day_note(p_branch_id uuid, p_date date, p_note text)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_note text := nullif(btrim(p_note), '');
begin
  if v_note is null then
    delete from day_notes
     where branch_id = p_branch_id
       and date = p_date;
    return null;
  end if;

  insert into day_notes (branch_id, date, note)
  values (p_branch_id, p_date, v_note)
  on conflict (branch_id, date) do update
    set note       = excluded.note,
        updated_by = auth.uid(),
        updated_at = now();

  return v_note;
end;
$$;

revoke all on function set_day_note(uuid, date, text) from public;
grant execute on function set_day_note(uuid, date, text) to authenticated;

-- Idempotent, and runnable on a plain Postgres, like 0009.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  if not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'day_notes'
  ) then
    alter publication supabase_realtime add table public.day_notes;
  end if;
end
$$;
