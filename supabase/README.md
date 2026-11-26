# Supabase setup

The app ships only the **anon** key; **RLS is the security boundary**. The
service-role key must never be committed or bundled into the client.

## 1. Create the project

1. Create a new project at https://supabase.com (free tier).
2. Project Settings → API: copy the **Project URL** and the **anon public** key.
3. In the repo root, copy `.env.example` to `.env` and fill both values:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   ```

   `.env` is gitignored. Never put the service-role key here — it would ship to
   the client.

## 2. Apply the schema

Run the SQL in order. Either paste each file into the Supabase **SQL Editor**,
or use the Supabase CLI (`supabase db push` / `psql`):

```
supabase/migrations/0001_schema.sql
supabase/migrations/0002_audit_and_touch.sql
supabase/migrations/0003_week_lock_enforcement.sql
supabase/migrations/0004_rls.sql
supabase/migrations/0005_profile_on_signup.sql
supabase/migrations/0006_close_day.sql
supabase/migrations/0007_day_lock_enforcement.sql
supabase/migrations/0008_audit_payload_fix.sql
supabase/migrations/0009_realtime_publication.sql
supabase/migrations/0010_week_lock_metadata.sql
supabase/migrations/0011_employee_branches.sql
supabase/migrations/0012_employee_delete.sql
supabase/migrations/0013_notes.sql
supabase/migrations/0014_reset_week.sql
supabase/seed.sql
```

(`demo_seed.sql` is separate and optional — see step 4.)

## 3. Create accounts

Authentication → Users → **Add user**. Create your own account and, for the
public demo, one **demo account** (email/password; its credentials go in the
top-level README). Set `display_name` in user metadata (e.g. `Demo manager`),
otherwise the email is used as the display name. The design allows up to 4
manager accounts, all with identical full permissions.

The `on_auth_user_created` trigger (migration 0005) creates each user's
`profiles` row automatically. If you added users *before* running 0005, use the
backfill query documented in `seed.sql`.

Disable public sign-ups (Authentication → Providers → Email → turn off
"Enable sign-ups") so only these accounts exist.

## 4. Demo data (optional, destructive)

`demo_seed.sql` resets the database to the demo dataset: invented staff for
Riverside and Hillside and three weeks of rosters around the current week
(last week finalised at Riverside), with notes, a closed day and an
understaffed service. **It deletes every staff member, shift, day override,
day note and week lock, renames the two branches, and clears `audit_log`.**
Auth accounts and profiles are kept. It runs in one transaction, so a failure
changes nothing. Paste it into the SQL Editor and run it; re-run it any time
to reset the demo.

## What the migrations do

- **0001** — tables from BUILD_PLAN §1. `week_locks.week_start` is the **Monday**
  that starts the Mon–Sun pay week (check constraint enforces `isodow = 1`).
  `updated_by`/`updated_at` added to `employees` and `day_overrides` per the
  CLAUDE.md convention.
- **0002** — stamps `updated_at`/`updated_by` on write; writes the append-only
  `audit_log` for every mutation of assignments, employees, day_overrides and
  week_locks.
- **0003** — server-side week-lock enforcement: rejects any assignment
  insert/update/delete inside a locked (branch, week).
- **0004** — RLS. Authenticated managers get full access, except: `employees`
  can't be deleted (relaxed by 0012), and `audit_log` is append-only (no
  client writes).
- **0005** — auto-creates a `profiles` row on new auth user.
- **0006** — `close_day(branch, date)`: deletes that day's assignments and
  writes the `day_overrides` row in one transaction, so closing a day that has
  shifts can never half-apply. Returns the number of shifts removed.
- **0007** — makes the week lock real. `reject_locked_week_writes()` compared
  `TG_OP` against lower-case literals, but PL/pgSQL sets it upper case, so the
  0003 trigger never rejected anything: every write into a finalized week has
  been accepted since M1. Fixes the comparison and also attaches the trigger to
  `day_overrides`, so a day inside a locked week can't be opened or closed.
- **0008** — same casing bug in `write_audit_log()`: `old_data` and `new_data`
  were always null, so the audit trail recorded that a row changed but never
  what it was. Fixed going forward; existing rows can't be repaired.
- **0009** — live sync. Adds `assignments`, `day_overrides` and `week_locks`
  to the `supabase_realtime` publication so Realtime streams their changes to
  every signed-in manager. Replica identity stays at the default (delete events
  carry the primary key, which is all the client uses). Idempotent.
- **0010** — stamps `week_locks.locked_by` / `locked_at` on every lock and
  unlock. `week_locks` was the one user-editable table with no touch trigger,
  so `locked_by` was never set by anything and `locked_at` only took its insert
  default — a re-finalized week kept the first lock's timestamp. Unlike the
  `updated_by` touch, this re-stamps on every write (including an upsert's ON
  CONFLICT path), because the point is who performed *this* lock or unlock.
- **0011** — per-branch staff membership. `employee_branches` (backfilled so
  every existing employee is on both branches), with the touch and audit
  triggers and RLS. `save_employee(id, name, department, branch_ids)` adds or
  edits an employee and sets their branches in one transaction. Deferred
  constraint triggers keep every ACTIVE employee on at least one branch; the
  check row-locks the employee, so two managers unticking different branches
  at the same moment cannot both succeed. Not in the realtime publication
  (same as `employees`).
- **0012** — lets an employee be deleted only when they are inactive and have
  never had an assignment (RLS delete policy; the assignments FK is the
  backstop). A refused delete is silently zero rows, not an error — the app
  checks for that. Their `employee_branches` rows cascade, each audited.
- **0013** — notes (M5.6). A 60-character check on `assignments.notes` (shift
  notes). New `day_notes` table, one note per branch per date, trimmed and
  1–140 characters, with the week-lock, touch and audit triggers, RLS, and
  membership of `supabase_realtime`. Writes go through
  `set_day_note(branch, date, note)`: blank deletes the row, otherwise it
  upserts and stamps `updated_by` (the touch trigger alone would keep the first
  author on an edit).
- **0014** — `reset_week(branch, week_start, expected)`: removes every
  assignment (and so every shift note) for one branch and Mon–Sun week in one
  transaction, keeping day overrides and day notes. Rejects a non-Monday, a
  finalized week (even an empty one), and — rolling everything back — a
  removed count different from `expected`, the number the confirm showed
  (SQLSTATE `TH409`). Every removed shift is audited with its full row.
