# Shift Roster

A mobile-first shift-roster and hours-tracking app for a two-branch
restaurant. Managers build the weekly roster on their phones, adjust shift
times as the week happens, and read off each person's payable hours per
branch at the end of the week.

It was built to the real requirements of a two-branch restaurant in Perth
where I worked, as a replacement for the paper roster book: the domain rules
come from how that restaurant actually rosters and pays. The restaurant
decided not to adopt it, so it lives on as a personal and portfolio project.
The demo shows an invented restaurant, **Lantern Noodle House**, with
branches **Riverside** and **Hillside**, and invented staff.

**Try it:** <https://shift-roster.pages.dev> · Android APK on the
[Releases](../../releases) page

<!-- TODO before going public: replace both values with the demo account's login (supabase/README.md, step 3). -->
| Demo login | |
| --- | --- |
| Email | `TODO-demo-email` |
| Password | `TODO-demo-password` |

The demo account has full edit rights, so feel free to change things. The
data is reset whenever the demo seed is re-run, and the rosters are always
generated around the current week.

## Screenshots

<!-- TODO before going public: add the five PNGs to docs/screenshots/ (what each shows: docs/screenshots/README.md). -->
| Roster | Add shifts | Edit a shift | Hours report | Staff |
| --- | --- | --- | --- | --- |
| ![Roster week view](docs/screenshots/roster.png) | ![Add sheet](docs/screenshots/add-sheet.png) | ![Edit sheet](docs/screenshots/edit-sheet.png) | ![Hours report](docs/screenshots/hours.png) | ![Staff list](docs/screenshots/staff.png) |

## Features

- **Week roster, Mon–Sun, per branch.** Each open day has Lunch and Dinner,
  split front of house / back of house. Chips show just a name when the shift
  runs to the standard times, and show the times only when they differ, so any
  time you see on the grid means something.
- **Fast entry.** Tap an empty slot, tap names: each tap adds a person to the
  service with the template times, and the sheet stays open. "Whole day" adds
  lunch and dinner in one tap. Times step in 30-minute increments.
- **Open and close days.** Monday is closed by default and Tuesday–Sunday
  open, but any day can be flipped. Closing a day that already has shifts asks
  once, then removes them and closes the day in one atomic server call.
- **Copy last week**, as a merge that never overwrites. A summary lists
  exactly what will be added and what is skipped and why (day closed,
  duplicate, deactivated, not on this branch's staff list) before anything is
  written.
- **Shift notes and day notes.** A short note on a shift ("cashier",
  "barista") shows as a 📝 marker. A day note ("catering order at 12:30") is
  shown in full on the day card.
- **Understaffed warning** on any service with fewer than two people. It's a
  soft badge and never blocks anything.
- **Hours report** per branch and week, in decimal hours (`28.5 h`), with
  every shift listed with its times for checking line by line.
- **Finalise a week.** Locking a week makes it read-only for everyone until
  someone unlocks it. A database trigger enforces this, and both actions are
  stamped and audited.
- **Staff across branches.** Staff can belong to one branch or both. Pickers
  list the branch's own staff first, with an "Other staff" section for
  emergency cover. Staff who have worked shifts can be deactivated but not
  deleted, so their history stays.
- **Live sync.** Edits appear on every other signed-in device within a
  second or two (Supabase Realtime).
- **Audit trail.** Every insert, update and delete is written to an
  append-only `audit_log` by database triggers.

What it deliberately doesn't do: pay rates or dollar amounts (hours only),
staff accounts, clock-in, leave tracking, or any total that adds the two
branches together.

## Architecture

```mermaid
flowchart TB
  subgraph Client["Expo / React Native (TypeScript) — Android APK and web"]
    V["app/ + src/components/<br/>View: Expo Router screens, presentation only"]
    VM["src/hooks/<br/>ViewModels: screen state, optimistic updates,<br/>realtime subscriptions"]
    S["src/services/<br/>Supabase client + repositories<br/>(the only layer that talks to Supabase)"]
    D["src/domain/<br/>Pure TypeScript: week math, templates,<br/>hours, copy-week planning — unit-tested"]
    V --> VM --> S
    VM --> D
    S --> D
  end
  subgraph Supabase["Supabase (free tier)"]
    A[Auth]
    PG[("Postgres<br/>RLS · triggers · RPCs")]
    RT[Realtime]
  end
  S -- "anon key + user JWT" --> A
  S --> PG
  RT -- "row changes" --> VM
  PG --> RT
```

- **MVVM with strict layer boundaries.** Screens never import the Supabase
  client. Hooks own state and orchestration. Repositories map rows to domain
  types. `src/domain/` has no dependencies and no I/O, and holds every
  pay-affecting calculation, with 170 unit tests.
- **The database enforces the rules that matter.** Row Level Security is the
  security boundary, since only the anon key ships in the client. Triggers
  stamp `updated_by`/`updated_at`, write the audit log and reject writes into
  finalised weeks. Multi-row actions (close a day, reset a week, save an
  employee with their branches) are single-transaction Postgres functions, so
  they can never half-apply.
- **One codebase, two targets.** Android gets an APK built with EAS. iOS and
  desktop use the web build (react-native-web), which is deployed to
  Cloudflare Pages.
- **CI on every pull request:** `tsc --noEmit`, ESLint, the domain tests and a
  full web build. A push to `main` deploys only after all of them pass.

Schema and migrations: [`supabase/`](./supabase). Locked domain rules:
[CLAUDE.md](./CLAUDE.md). Build plan and milestones:
[BUILD_PLAN.md](./BUILD_PLAN.md).

## How it was built: an AI-assisted workflow

I built this with AI as the implementer and myself as product owner and
reviewer, using a deliberate split of roles:

1. **Planning in a separate chat.** Requirements, the data model, edge cases
   and every product decision were worked out in a planning conversation with
   Claude, outside the codebase.
2. **[CLAUDE.md](./CLAUDE.md) as the contract.** Each decision is written into
   CLAUDE.md as a dated **ruling** (for example, "Copy last week is a MERGE,
   never a replace. Ruling: 2026-09-10"). The file is checked in and is the
   single source of truth. The implementing agent is told to stop and ask when
   something isn't covered, never to decide on its own.
3. **Implementation with Claude Code**, one milestone at a time, on a feature
   branch (`feat/m3-roster-grid`, …), in small conventional commits. It
   proposes a plan in words first, and code only follows once I approve it.
4. **Human review of every pull request.** I read every diff before merging.
   CI must be green, and each milestone is tagged (`v0.1.0-foundation` …
   `v0.6.0-ship`).
5. **Verification against the real backend.** Milestones were smoke-tested
   against the live Supabase project. That caught two bugs unit tests couldn't
   see: PL/pgSQL's upper-case `TG_OP` meant the week-lock trigger and the
   audit payload had never worked. Both were fixed in migrations
   [0007](./supabase/migrations/0007_day_lock_enforcement.sql) and
   [0008](./supabase/migrations/0008_audit_payload_fix.sql), which document
   what went wrong.

The git history and the dated rulings in CLAUDE.md show the whole process,
including the decisions that changed along the way. The project began in a
private repository and moved here with its commit history. The pull requests
named in its merge commits ("Merge pull request #1" to "#6") lived in that
original repository, so they can't be opened from here.

## Running it yourself

```bash
npm install
cp .env.example .env        # your Supabase project URL + anon key
npm run web                 # or: npm start (Expo dev server)
```

Set up the database by following [supabase/README.md](./supabase/README.md):
apply the migrations in order, create an account, then optionally run
[`supabase/demo_seed.sql`](./supabase/demo_seed.sql) for the demo data.

| Script                | What it does                                |
| --------------------- | ------------------------------------------- |
| `npm start`           | Expo dev server (choose platform)           |
| `npm run web`         | Run on web                                  |
| `npm run typecheck`   | `tsc --noEmit`                              |
| `npm run lint`        | ESLint                                      |
| `npm test`            | All Jest tests                              |
| `npm run test:domain` | Domain-layer unit tests                     |
| `npm run build:web`   | Static web export to `dist/`                |

### Deploying

- **Web (Cloudflare Pages).** CI's `deploy` job runs on pushes to `main` once
  the repo variable `CLOUDFLARE_PAGES_PROJECT` is set. It needs the secrets
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `EXPO_PUBLIC_SUPABASE_URL`
  and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Create the Pages project once with
  `npx wrangler pages project create <name> --production-branch=main`.
  `public/_redirects` serves `index.html` for every path, so deep links
  survive a refresh.
- **Android APK (EAS Build, free tier).** Run `npx eas-cli login` and then
  `npx eas-cli init` once. Set both `EXPO_PUBLIC_SUPABASE_*` values as EAS
  environment variables for the `preview` environment (`.env` is gitignored,
  so EAS never sees it), then run
  `npx eas-cli build -p android --profile preview`.
- **Keep-alive.** Free Supabase projects pause after a week without traffic.
  [`keepalive.yml`](./.github/workflows/keepalive.yml) makes one REST request
  every 3 days once the repo variable `SUPABASE_KEEPALIVE` is `true`, using
  the same two Supabase secrets.
