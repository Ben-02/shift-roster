# Shift Roster

Shift-roster and hours-tracking app for Lantern Noodle House (Riverside + Hillside,
Perth). Replaces the physical roster book. Tracks **hours only** — never salary
or pay rates. See [CLAUDE.md](./CLAUDE.md) for the locked domain rules and
[BUILD_PLAN.md](./BUILD_PLAN.md) for the schema and milestone order.

## Stack

- **Client:** Expo + React Native (TypeScript), Expo Router. Compiles to a web
  SPA — the iOS distribution channel is the web build, so every dependency is
  react-native-web compatible.
- **Backend:** Supabase (Postgres, Auth, Realtime), free tier. Anon key only;
  RLS is the security boundary.

## Getting started

```bash
npm install
cp .env.example .env        # fill in Supabase URL + anon key
npm run web                 # or: npm start
```

Set up the database and accounts by following [supabase/README.md](./supabase/README.md).
Without `.env` filled in, the app still boots and shows a setup hint on the
login screen.

## Scripts

| Script                | What it does                                  |
| --------------------- | --------------------------------------------- |
| `npm start`           | Expo dev server (choose platform)             |
| `npm run web`         | Run on web                                     |
| `npm run android`     | Run on Android                                 |
| `npm run typecheck`   | `tsc --noEmit`                                 |
| `npm run lint`        | ESLint                                         |
| `npm test`            | All Jest tests                                 |
| `npm run test:domain` | Domain-layer unit tests (pay-critical math)   |
| `npm run build:web`   | Static web export to `dist/`                   |

CI (GitHub Actions) runs typecheck, lint, domain tests, and the web build on
every PR.

## Architecture (MVVM, layered — boundaries are strict)

- **`app/`** — Expo Router screens + `src/components/` (View). Presentation only;
  never imports the Supabase client or repositories directly.
- **`src/hooks/`** — ViewModels (`useAuth`, `useBranches`, …): screen state,
  orchestration, realtime subscriptions.
- **`src/services/`** — Supabase client + repositories. The **only** layer that
  talks to Supabase; maps rows to/from domain types.
- **`src/domain/`** — pure TypeScript, zero dependencies: week math, service
  templates, hours summation, staffing checks. All pay-affecting arithmetic
  lives here and is unit-tested.

## Domain quick reference

- Pay week runs **Monday–Sunday**; `weekStart(date)` = the Monday of that week.
  Monday is closed by default (Tue–Sun trade); any day can be overridden.
- Services: lunch 10:00–14:30 (weekday) / 10:00–15:00 (weekend), dinner
  17:00–20:30. Times snap to 30 minutes and **are** the payable hours.
- Hours are **strictly per-branch, never combined**.
- A pay week is **finalized per branch** from the hours screen. A locked week is
  read-only for everyone until it is unlocked, enforced by a database trigger,
  and both directions are stamped and audited.
- Staff belong to **one or both branches**. Each branch's pickers list its own
  staff first; anyone else can still cover from "Other staff". Staff with shift
  history are deactivated, never deleted; only a deactivated employee who was
  never rostered can be deleted.
