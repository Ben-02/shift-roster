-- 0001_schema.sql — Shift Roster core schema
-- See BUILD_PLAN.md §1 and CLAUDE.md domain rules.
--
-- Notes on deviations from BUILD_PLAN's DDL, applied to satisfy CLAUDE.md
-- conventions (source of truth for cross-cutting rules):
--   * week_locks.week_start is a MONDAY (Mon–Sun pay week ruling 2026-09-10),
--     enforced by a check constraint. BUILD_PLAN's "always a Tuesday" is
--     superseded.
--   * updated_by / updated_at added to employees and day_overrides — CLAUDE.md
--     requires every user-edited row to carry them; BUILD_PLAN's DDL omitted
--     these two tables.

-- Branches (seed: Riverside, Hillside)
create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

-- Manager/owner profiles (1:1 with auth.users)
create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  role text not null default 'manager'  -- reserved for future use
);

-- Staff (no accounts). Deactivated, never deleted.
create table if not exists employees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  department text not null check (department in ('FOH','BOH')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_by uuid references profiles,
  updated_at timestamptz not null default now()
);

-- Day open/closed overrides. Absence of a row = default rule:
-- Monday closed, Tue–Sun open.
create table if not exists day_overrides (
  branch_id uuid not null references branches,
  date date not null,
  is_open boolean not null,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  primary key (branch_id, date)
);

-- One employee, one branch, one date, one service.
create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches,
  employee_id uuid not null references employees,
  date date not null,
  service text not null check (service in ('lunch','dinner')),
  department text not null check (department in ('FOH','BOH')),
  start_time time not null,
  end_time time not null,
  notes text,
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
-- branches is physically impossible but not blocked by constraint — the UI
-- shows a soft warning instead (keeps edge-case flexibility).

create index if not exists assignments_branch_date_idx
  on assignments (branch_id, date);

-- Week lock, keyed by the Monday that starts the pay week.
create table if not exists week_locks (
  branch_id uuid not null references branches,
  week_start date not null,            -- always a Monday (isodow = 1)
  locked boolean not null default true,
  locked_by uuid references profiles,
  locked_at timestamptz not null default now(),
  primary key (branch_id, week_start),
  check (extract(isodow from week_start) = 1)
);

-- Append-only audit trail (written via trigger; see 0003_audit.sql).
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('insert','update','delete')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
