-- 0004_rls.sql — Row Level Security.
-- Security model (CLAUDE.md): only the anon key ships; RLS is the boundary.
-- All 4 users are managers with identical full permissions. Policies therefore
-- grant authenticated users broad access, with two hard limits:
--   * employees can never be DELETEd (deactivate instead)
--   * audit_log is append-only (no client writes; only the SECURITY DEFINER
--     trigger inserts)

alter table branches      enable row level security;
alter table profiles      enable row level security;
alter table employees     enable row level security;
alter table day_overrides enable row level security;
alter table assignments   enable row level security;
alter table week_locks    enable row level security;
alter table audit_log     enable row level security;

-- Branches: read-only for the app (seeded, not user-managed in v1).
create policy branches_select on branches
  for select to authenticated using (true);

-- Profiles: everyone can read display names; you may edit only your own row.
create policy profiles_select on profiles
  for select to authenticated using (true);
create policy profiles_insert_self on profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update_self on profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Employees: full access EXCEPT delete (no delete policy => deletes blocked).
create policy employees_select on employees
  for select to authenticated using (true);
create policy employees_insert on employees
  for insert to authenticated with check (true);
create policy employees_update on employees
  for update to authenticated using (true) with check (true);

-- Day overrides: full CRUD.
create policy day_overrides_all on day_overrides
  for all to authenticated using (true) with check (true);

-- Assignments: full CRUD (delete = remove someone from a shift). The week-lock
-- trigger (0003) still rejects writes into locked weeks.
create policy assignments_all on assignments
  for all to authenticated using (true) with check (true);

-- Week locks: full CRUD (lock = insert/update locked=true, unlock => false).
create policy week_locks_all on week_locks
  for all to authenticated using (true) with check (true);

-- Audit log: readable by authenticated users; no client writes at all.
create policy audit_log_select on audit_log
  for select to authenticated using (true);
