# CLAUDE.md — Shift Roster (portfolio project)

## What this project is

A shift-roster and hours-tracking app, built to the real requirements of a
two-branch restaurant in Perth where the author worked, as a replacement for
its physical roster book. Managers build weekly rosters, adjust shift times,
and the app computes each employee's weekly payable hours per branch. **The app
tracks hours only — it never computes salary, pay rates, or dollar amounts.**

**Status: personal and portfolio project.** The restaurant decided not to adopt
the app, so there is no production deployment, no live roster data and no
go-live. The real restaurant is **never named** in the repo, the app or the
demo: the app is shown as **Lantern Noodle House** with two invented branches,
**Riverside** and **Hillside**, populated by an invented demo dataset
(`supabase/demo_seed.sql`). The domain rules below were gathered from the real
restaurant and stay locked — they are the spec the app is built to, and still
govern every change. (Ruling: 2026-11-26.)

Users: the owner's own account plus one public **demo account** whose
credentials are in the README; demo data resets whenever the seed is re-run.
The design still targets the original shape — 4 manager accounts max, ~5
concurrent. All users have identical full permissions (view, edit, export).
Staff do NOT have accounts.

## Stack (locked)

- **Client:** React Native with Expo (TypeScript). Must also compile to a working
  **web build** — iOS users access the app via Safari / add-to-home-screen, so
  every dependency must be react-native-web compatible. Do not add native-only
  modules without flagging it first.
- **Backend:** Supabase (Postgres, Auth, Realtime). Free tier only.
- **Auth:** Supabase Auth, 4 individual accounts (email/password). No roles logic
  beyond a `role` column reserved for the future. RLS: authenticated users only.
- **Distribution:** Android = APK built with **EAS Build** (free tier,
  `preview` profile, triggered by hand — not from CI). iOS and desktop = the
  web build on **Cloudflare Pages**. No App Store / Play Store.
  App display name **Shift Roster**, Android package `com.ben02.shiftroster`.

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
  assignment stores a department, which is **always the employee's default at
  the moment the row is written** — on add, on Replace (the new person's
  default) and on copy-last-week (the employee's *current* default). There is
  no per-shift department control. Changing an employee's default leaves
  existing assignments untouched. The `department` column stays.
  Same time templates for both. BOH sections may be empty — that is normal.
  (Ruling: 2026-09-26.)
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
  **Finalizing a week that is not over yet is allowed, never blocked** — the
  confirm adds a soft note ("This week isn't over yet.") and nothing more.
  Unlock sets `locked = false`; it never deletes the `week_locks` row, so the
  row keeps its own history alongside the `audit_log` trail.
  (Ruling: 2026-09-22.)
- Replacing a staff member on a shift = simple reassignment (edit the row).
  No absence statuses, no swap workflow.
- **Delete an employee only if they have no assignments; otherwise deactivate.**
  Delete is offered only for deactivated staff who were never rostered, and
  only on the Deactivated staff screen. The server enforces the same line: an
  RLS delete policy (inactive, no assignments) backed by the assignments
  foreign key. Deactivated staff are hidden from pickers; history is kept.
  (Ruling: 2026-09-26 — supersedes "deactivated, never deleted".)
- **Per-branch staff membership** (`employee_branches`). An employee belongs to
  one or both branches; existing staff were backfilled into both. An **active
  employee always belongs to at least one branch**, enforced server-side (the
  form disables the last ticked box and points at Deactivate). Membership
  decides lists, not permission:
  - The Staff screen shows one branch's staff (opened on the roster's branch,
    switchable), with per-branch checkboxes; new staff default to the current
    branch.
  - The assign picker (add and Replace) lists this branch's staff first, with
    a collapsed **"Other staff"** section for emergency cover — covering needs
    no membership change. Someone already covering that day is lifted into the
    main list, labelled "cover", so their tick is never hidden.
  - Deactivating leaves memberships intact; Reactivate restores them as they
    were.
  - The hours report is unaffected: it reports every assignment at the branch
    regardless of current membership.
  (Ruling: 2026-09-26.)
- Roster building usually happens Sunday night for the next week. A
  **"copy last week"** action per branch is a first-class feature.
- **Closing a day that has assignments is never blocked.** Closing shows an
  inline confirm ("Closing will remove N rostered shifts."); on confirm the app
  deletes those assignment rows and writes the `day_overrides` row in one
  atomic server-side action, audited like any other mutation. Sudden closures
  are the real use case and must be fast. Reopening a closed day is a single
  tap with no confirm — it destroys nothing. (Ruling: 2026-09-10.)
- **"Copy last week" is a MERGE, never a replace.** It only ever *inserts* into
  the target week; it never deletes or overwrites an existing assignment. Rows
  land on the same weekday of the target week, skipping (a) days closed in the
  **target** week, (b) rows that would duplicate an existing assignment (same
  employee + date + service), (c) staff deactivated since, and (d) staff not on
  the branch's staff list — including someone who only covered there last
  week, which is intended; the summary names them ("not on Riverside's staff list
  (Amy, Bo)"). Copied rows take the employee's current default department
  (ruling 2026-09-26). It copies **assignments only** — never the source
  week's open/closed overrides, and never either kind of note (shift notes
  and day notes stay behind; ruling 2026-09-26); the target week's own day
  state always governs. A summary sheet states exactly what will be added,
  and what is skipped and why, before anything is written.
  (Ruling: 2026-09-10.)
- **Shift notes** use `assignments.notes`: at most **60 characters**
  (server check), trimmed to one paragraph, blank saved as `null`. Meant for
  roles ("cashier", "barista", "runner") but not limited to them. Edited in
  the assignment edit sheet; the chip shows only a **📝 marker**, never the
  text, so length costs no grid space — the text is read in the sheet.
  **Replace keeps the note**: it belongs to the shift, not the person.
  (Ruling: 2026-09-26.)
- **Day notes** (`day_notes`): one note per branch per date, for everyone
  working that day ("catering order during lunch, be aware"). At most **140
  characters**, one paragraph, and **always shown in full** on the day card —
  never truncated behind a "more"; the cap is what keeps the card from
  sprawling. Edited inline on an open day's card; a **closed day shows its
  note read-only** and it is edited after reopening; a finalised week shows
  every note read-only. Closing a day keeps its
  note. Clearing a note deletes its row. Writes go through `set_day_note`,
  under the same week-lock guard, touch and audit triggers and RLS as
  `day_overrides`. (Ruling: 2026-09-26.)
- **Both note kinds sync live** (`day_notes` is in the realtime publication;
  shift notes ride on `assignments`), are **never carried by copy-last-week**,
  and **never appear in the hours report**. (Ruling: 2026-09-26.)
- **Reset week** removes every assignment — and so every shift note — for the
  selected branch and week, in one server-side transaction (`reset_week`,
  like `close_day`). It **keeps** open/closed days and day notes, and touches
  no other branch or week. It lives in a muted **"Reset this week…"** link
  below Sunday's card, away from Copy last week, and is not offered for a
  finalised week or an empty one. The confirm states branch, week and the
  exact shift count, says open/closed days and day notes are kept and that it
  can't be undone; for a week that has ended (Sunday reached) it adds "This
  week has ended — these shifts may be hours still to be paid." The server
  **rejects a finalised week** (even an empty one) and **removes nothing if
  the count no longer matches** the one the confirm showed (frozen when it
  opened). Every removed shift is audited. (Ruling: 2026-09-26.)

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
  (date → Monday week-start), hours summation, service time templates,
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
- Web build auto-deploys from `main` to **Cloudflare Pages** via GitHub
  Actions, only after the CI checks pass — this deploy IS the public demo and
  the iOS channel, so a broken web build is a broken release.
- A scheduled GitHub Action pings Supabase every 3 days so the free-tier
  project is never paused for inactivity.
- **Before the repo is made public:** `.env` must never have been committed
  (`git log --all -- .env` is empty), and no real staff names, the real
  restaurant's name, or any secret may appear in the repo or its history.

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
- **Assignment chips show the employee name; times appear on a chip only when
  they deviate from that service's template.** The service header carries the
  standard times, so a bare name reads as "standard shift" and any time text on
  a chip is a real signal. (Ruling: 2026-09-10.)
- **"Remove from branch", "deactivate" and "delete" are three different
  actions and their wording must never blur.** Remove from branch = untick a
  branch in the staff form; the save button itself reads "Save & remove from
  Riverside" and the note says past shifts at that branch are kept. Deactivate =
  off every branch's list, memberships and history kept, reversible.
  Delete = permanent, never-rostered deactivated staff only, confirm says so.
  (Ruling: 2026-09-26.)
- **Deactivated staff live on their own screen** (`/deactivated-staff`),
  reached by a muted "Deactivated staff (N) ›" link at the bottom of Staff. It
  covers both branches and shows name, department and former branches, with
  Reactivate on every row and Delete only for those who never had a shift.
  (Ruling: 2026-09-26.)
- **The assignment edit sheet** holds times, the shift note, Replace and
  Remove — nothing else. No department toggle, no "+ Add lunch/dinner too";
  whole day lives in the add sheet. The note is the one free-text field on a
  shift; roles vary too much for a fixed picker. In a finalised week the note
  shows as text. (Ruling: 2026-09-26.)
- **The roster is the landing screen** (`/roster`) — there is no separate home
  screen. Account and sign-out live in `/settings`; Staff is reached from the
  roster header. (Ruling: 2026-09-10.)
- **Hours are displayed as decimal hours** — `28.5 h`, never `28h 30m`. Every
  time sits on a 30-minute increment, so the fraction is always `.0` or `.5`,
  and decimal hours is the form a payroll sheet wants. (Ruling: 2026-09-22.)
- **The hours report is reached from the roster** (`/hours`): a `Σ Hours`
  button in the roster toolbar, and the `🔒 Finalised` pill is tappable to
  the same place — "why is this read-only" and "show me the numbers" are one
  question. It opens on the roster's current branch and week; opened cold it
  defaults to the **current** week, like the roster. (Ruling: 2026-09-22.)
- **The hours breakdown shows times on every line**, template or not. The
  chip rule above is a roster-grid rule, for scannability; the report exists to
  be checked line by line against the book, so every number is visible.
  (Ruling: 2026-09-22.)

## Workflow

Planning and architectural decisions happen in a separate Claude chat (the
planner). This file is the source of truth for decisions already made. If an
architectural or domain question arises during implementation that this file does
not answer, STOP and ask the human rather than deciding unilaterally — the answer
will be added here.

See BUILD_PLAN.md for schema DDL, screen map, and milestone order.
