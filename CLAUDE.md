# CLAUDE.md — Lantern Noodle House Shift Roster App

## What this project is

A shift-roster and hours-tracking app for Lantern Noodle House, a restaurant with two
branches in Perth (Riverside and Hillside). It replaces a physical roster book. Managers
build weekly rosters, adjust shift times, and the app computes each employee's
weekly payable hours per branch. **The app tracks hours only — it never computes
salary, pay rates, or dollar amounts.**

Users: 4 people max (owner + 3 managers), ~5 concurrent at peak. All users have
identical full permissions (view, edit, export). Staff do NOT have accounts.

## Stack (locked)

- **Client:** React Native with Expo (TypeScript). Must also compile to a working
  **web build** — iOS users access the app via Safari / add-to-home-screen, so
  every dependency must be react-native-web compatible. Do not add native-only
  modules without flagging it first.
- **Backend:** Supabase (Postgres, Auth, Realtime). Free tier only.
- **Auth:** Supabase Auth, 4 individual accounts (email/password). No roles logic
  beyond a `role` column reserved for the future. RLS: authenticated users only.
- **Distribution:** Android = APK. iOS = web build. No App Store / Play Store for v1.

## Domain rules (locked — do not reinterpret)

- The **pay week runs Monday–Sunday** (7 days, Monday first). Trading days are
  **Tuesday–Sunday**; **Monday is closed by default** and has never been used, but
  any day (including Monday) can be explicitly marked open or closed (public
  holidays etc.). The roster grid shows all 7 days in **Mon–Sun** order.
- **Week identity / `weekStart(date)`:** every date maps to exactly one pay week,
  identified by the **Monday** that starts it. `weekStart(date)` = the Monday of
  the Mon–Sun week containing that date (a Monday maps to itself, i.e. the week
  ending the upcoming Sunday; a Sunday maps back to the Monday 6 days earlier).
  `week_locks.week_start` and all week keys store this **Monday**. Hours are
  counted and the week is finalized after Sunday dinner. (Ruling: 2026-09-10 —
  supersedes any earlier "week starts Tuesday" wording. Do not re-decide.)
- Two services per open day:
  - Lunch: 10:00–14:30 (Tue–Fri) or 10:00–15:00 (Sat–Sun)
  - Dinner: 17:00–20:30 (all open days)
- An **assignment** = one employee, one branch, one date, one service, with a
  single editable start/end time pair prefilled from the service template.
  **These times ARE the payable hours.** There is no separate actual-vs-rostered
  distinction: no overtime (stay past end = paid to end), no early-leave deduction
  (times are edited if reality differs, and the edited times are authoritative).
- All times snap to **30-minute increments**.
- **Whole-day = two assignment rows** (lunch + dinner). The 14:30/15:00→17:00 gap
  is unpaid and must never be counted. There are no other break deductions —
  services are paid start-to-end. No `break_minutes` field.
- Departments: **FOH** and **BOH**. Each employee has a default department; each
  assignment stores a department (prefilled from the employee, overridable).
  Same time templates for both. BOH sections may be empty — that is normal.
- Staffing warning: flag any service with fewer than 2 people total (soft warning
  badge, never blocking).
- Employees can work at **both branches**, including in the same week. Hours
  reports are **strictly per-branch and never combined** — an employee working at
  both branches appears in both branch reports independently. Do not build any
  merged/total-across-branches figure.
- Pay period = the Mon–Sun week (see `weekStart` ruling above). Hours are counted
  after Sunday dinner service, summed over all assignments dated within that week.
- **Week finalize:** a week can be locked per branch after hours are counted.
  Locked weeks reject edits unless explicitly unlocked; lock/unlock is audited.
- Replacing a staff member on a shift = simple reassignment (edit the row).
  No absence statuses, no swap workflow.
- Employees are **deactivated, never deleted** (hidden from pickers, history kept).
- Roster building usually happens Sunday night for the next week. A
  **"copy last week"** action per branch is a first-class feature.

## Architecture (locked)

MVVM-style layered architecture. Respect the layer boundaries strictly:

- `app/` — Expo Router screens + `src/components/` (View). Presentation only.
  Never import the Supabase client or repositories directly in a component.
- `src/hooks/` — custom hooks as ViewModels (e.g. `useRoster`, `useHoursReport`).
  Own screen state, orchestration, optimistic updates, realtime subscriptions.
- `src/services/` — Supabase client + repository modules
  (`assignmentsRepo`, `employeesRepo`, `weekLocksRepo`, ...). The ONLY layer
  that talks to Supabase.
- `src/domain/` — pure TypeScript, zero dependencies: types, week math
  (date → Tuesday week-start), hours summation, service time templates,
  understaffed check. **All pay-affecting arithmetic lives here and MUST have
  unit tests.** No I/O in this layer, ever.

## Git workflow (locked)

- GitHub repo; `main` is always working. One branch per feature/milestone
  (`feat/m3-roster-grid`), merged via pull request — never commit to main
  directly. The human reviews every PR diff before merge.
- Conventional commits (`feat:`, `fix:`, `refactor:`, `chore:`). Commit at
  every working checkpoint; keep commits small.
- `.env` is gitignored from the first commit. The Supabase service-role key
  must never appear in the repo or in client code; only the anon key ships,
  with RLS as the security boundary.
- CI (GitHub Actions) on every PR: `tsc --noEmit`, ESLint, domain-layer tests.
- Tag a release at each completed milestone.
- Web build auto-deploys from `main` (GitHub Pages or Vercel) — this deploy IS
  the iOS distribution channel, so a broken web build is a broken release.

## Conventions

- TypeScript everywhere, strict mode.
- Expo Router for navigation.
- Keep the dependency list minimal; ask before adding any new dependency.
- Every table row that users edit carries `updated_by` and `updated_at`.
- All mutations also write to the append-only `audit_log` table.
- UI priority: speed of entry on a phone. Assigning one person to one shift must
  take fewer taps than writing a name in a book. Big touch targets, tap-lists
  (5–10 staff per branch — no search needed), no free-text where a picker works.
- Hours report lives **in-app** (per branch, per week, per employee). No email /
  export pipeline required for v1.

## Workflow

Planning and architectural decisions happen in a separate Claude chat (the
planner). This file is the source of truth for decisions already made. If an
architectural or domain question arises during implementation that this file does
not answer, STOP and ask the human rather than deciding unilaterally — the answer
will be added here.

See BUILD_PLAN.md for schema DDL, screen map, and milestone order.
