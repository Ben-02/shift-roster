# BUILD_PLAN.md — Lantern Noodle House Shift Roster App

Read CLAUDE.md first. This file is the concrete build order.

## 1. Database schema (Supabase / Postgres)

```sql
-- Branches (seed: Riverside, Hillside)
create table branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

-- Manager/owner profiles (1:1 with auth.users)
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  role text not null default 'manager'  -- reserved for future use
);

-- Staff (no accounts)
create table employees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  department text not null check (department in ('FOH','BOH')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Per-branch staff lists (M5.5, migration 0011). Membership decides whose
-- staff list and picker an employee appears in first; it is not a permission.
-- An active employee always has at least one row (deferred constraint trigger).
-- Surrogate id so audit_log gets a meaningful row_id.
create table employee_branches (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees on delete cascade,
  branch_id uuid not null references branches,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  unique (employee_id, branch_id)
);

-- Day open/closed overrides. Absence of a row = default rule:
-- Monday closed, Tue–Sun open.
create table day_overrides (
  branch_id uuid not null references branches,
  date date not null,
  is_open boolean not null,
  primary key (branch_id, date)
);

-- Day notes (M5.6, migration 0013): one per branch per date, drawn in full
-- on the day card. Clearing deletes the row. Written via set_day_note().
-- Same lock / touch / audit triggers and RLS as day_overrides; realtime.
create table day_notes (
  branch_id uuid not null references branches,
  date date not null,
  note text not null check (note = btrim(note) and char_length(note) between 1 and 140),
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  primary key (branch_id, date)
);

-- One employee, one branch, one date, one service.
create table assignments (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches,
  employee_id uuid not null references employees,
  date date not null,
  service text not null check (service in ('lunch','dinner')),
  department text not null check (department in ('FOH','BOH')),
  start_time time not null,
  end_time time not null,
  notes text check (char_length(notes) <= 60),  -- shift note (M5.6, 0013)
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  -- one person can't be on the same service twice at the same branch
  unique (branch_id, employee_id, date, service),
  -- times on 30-min increments, end after start
  check (extract(minute from start_time)::int % 30 = 0),
  check (extract(minute from end_time)::int % 30 = 0),
  check (end_time > start_time)
);
-- NOTE: an employee assigned to the SAME service on the SAME date at BOTH
-- branches is physically impossible but not blocked by constraint — show a
-- soft warning in the UI instead (keeps edge-case flexibility).

-- Week lock, keyed by the Monday that starts the pay week (see CLAUDE.md
-- weekStart ruling: pay week runs Monday–Sunday).
create table week_locks (
  branch_id uuid not null references branches,
  week_start date not null,            -- always a Monday
  locked boolean not null default true,
  locked_by uuid references profiles,
  locked_at timestamptz not null default now(),
  primary key (branch_id, week_start)
);

-- Append-only audit trail (write via trigger on assignments,
-- day_overrides, week_locks, employees).
create table audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('insert','update','delete')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
```

Service time templates are small and static — keep them as app-side constants,
not a table:

| service | days    | default start | default end |
|---------|---------|---------------|-------------|
| lunch   | Tue–Fri | 10:00         | 14:30       |
| lunch   | Sat–Sun | 10:00         | 15:00       |
| dinner  | Tue–Sun | 17:00         | 20:30       |

Weekly hours = client-side or SQL view: for a given branch and week_start
(Monday), sum `end_time - start_time` per employee across that Mon–Sun week.
Never sum across branches.

RLS: enable on every table; policy = any authenticated user has full
select/insert/update/delete. Deletes on `assignments` allowed (removing someone
from a shift); deletes on `employees` allowed ONLY for an inactive employee
with no assignments (M5.5, migration 0012) — anyone with history is
deactivate-only, and the assignments foreign key backs the policy up.
Enforce week-lock server-side: reject writes to `assignments` AND to
`day_overrides` whose (branch, week) has an active lock (via trigger or RLS
policy), so the lock can't be bypassed by a buggy client. Day state decides
which shifts may exist, so a lock that covered only assignments would not be
a real boundary. `day_notes` is guarded the same way (M5.6). `week_locks`
itself stays writable — that is how a week is unlocked.

Server-side functions: `close_day(branch, date)` (0006), `save_employee`
(0011), `set_day_note(branch, date, note)` (0013) and
`reset_week(branch, week_start, expected)` (0014) — the last removes a
branch's whole week of assignments in one transaction, rejects a locked week,
and removes nothing if the count differs from `expected`.

## 2. Screen map

1. **Login** — email/password.
2. **Roster** — the landing screen after login. Branch switcher (Riverside/Hillside)
   · week navigator (Mon–Sun, defaults to current week) · per day: open/closed
   state with toggle (closing a day that has shifts confirms inline, then
   removes them — see CLAUDE.md) · per open day: Lunch and Dinner sections,
   each split FOH/BOH · each assignment chip shows the employee name, with
   times shown **only when they deviate** from that service's template ·
   understaffed badge (<2 people on a service) · "Copy last week" button — a
   **MERGE, never a replace**: inserts the previous week's assignments for this
   branch onto the same weekdays, skipping days closed in the target week,
   duplicates, deactivated staff and staff not on this branch's staff list,
   taking each employee's current default department, and never deleting or overwriting an
   existing row; a summary sheet shows what will be added and what was skipped
   before committing · lock indicator if week finalized · per day, a day note
   drawn in full under the heading (140 chars; "+ Note" to add, tap to edit
   inline; read-only on closed days and finalised weeks) · chips with a shift
   note show a 📝 marker · a muted "Reset this week…" link below Sunday's
   card (not for finalised or empty weeks) opening a confirm with branch,
   week and exact shift count (M5.6).
3. **Assignment sheet** (modal/sheet, two modes). *Add* — from an empty `+`
   slot: an "Add to" segment (Lunch / Dinner / Whole day) above an employee
   tap-list (active only; this branch's staff, tapped department first, then a
   collapsed "Other staff" section for cover); tapping a name assigns
   immediately with template times and the employee's default department, and
   the sheet stays open so a service fills at one tap per person ("Whole day"
   creates the lunch + dinner rows together). *Edit* — from a chip: start/end
   steppers snapped to 30 min · shift note (60 chars, M5.6) · "Replace" (swap employee, keep times, take the
   new person's department, and the note; same members-first list) · remove. No department
   toggle and no "Add dinner too" (M5.5).
4. **Hours report** — branch picker + week picker · table: employee → total
   hours (sum of that branch's assignments only) · per-assignment breakdown on
   tap · "Finalize week" button (locks; unlock behind a confirm dialog) ·
   unlocked-week banner so it's obvious when viewing unfinalized numbers.
5. **Staff** — one branch's staff (branch switcher, opens on the roster's
   branch) with FOH/BOH grouping · add employee (name + department + branch
   checkboxes, current branch ticked) · edit, including remove from branch ·
   deactivate · muted "Deactivated staff (N) ›" link at the bottom.
5a. **Deactivated staff** (M5.5) — both branches · name, department, former
   branches · Reactivate on every row · Delete only for staff never rostered.
6. **Settings** — account, sign out. Nothing else in v1.

## 3. Milestones (build in this order, each one shippable)

- **M1 — Foundation.** GitHub repo with `.gitignore` (incl. `.env`) as the very
  first commit; Expo (TypeScript, Expo Router) project scaffolded with the
  layered structure from CLAUDE.md (`app/`, `src/hooks|services|domain`);
  Supabase project; schema + RLS + audit triggers; auth flow; 4 users seeded;
  branches seeded; GitHub Actions CI (typecheck, lint, domain tests); domain
  layer started with week-math + template functions and their unit tests.
  Verify the web build runs from day one, not as an afterthought.
- **M2 — Staff management.** Screen 5 complete. First end-to-end write path.
- **M3 — Roster.** Screens 2 + 3: week grid, day open/close, assignment CRUD,
  whole-day, replace, understaffed badge, copy-last-week. This is the bulk of
  the UI work — the tap-count target in CLAUDE.md is the acceptance test.
- **M4 — Live sync.** Supabase Realtime subscription on `assignments` (and
  `day_overrides`, `week_locks`) so both managers see edits within seconds.
  Last-write-wins at row level is acceptable; just refetch/patch on events.
- **M5 — Hours + finalize.** Screen 4: per-branch weekly totals, breakdown,
  finalize/unlock with server-side enforcement.
- **M5.5 — Adjustments.** Per-branch staff membership (`employee_branches`),
  members-first pickers with "Other staff" for cover, copy-week skips
  non-members; department always from the employee's default (edit-sheet
  toggle and "Add … too" removed); delete for never-rostered staff; the
  Deactivated staff screen.
- **M5.6 — Notes + reset week.** Shift notes on `assignments.notes` (edit
  sheet field, 📝 chip marker); `day_notes` shown in full on the day card;
  "Reset this week…" via `reset_week`. Neither note kind is copied by
  copy-last-week or shown in the hours report; both sync live.
- **M6 — Ship + parallel run.** Android APK build; web build auto-deployed from
  `main` via GitHub Actions to GitHub Pages or Vercel (managers add to home
  screen on iOS). Then run alongside the physical book for TWO full
  pay weeks; totals must match the book both weeks before the book is retired.

## 4. Things NOT to build (v1)

Salary/pay-rate math · staff accounts or staff-facing views · notifications ·
clock-in/out · availability or leave tracking · combined cross-branch totals ·
CSV/email export · app-store distribution.
