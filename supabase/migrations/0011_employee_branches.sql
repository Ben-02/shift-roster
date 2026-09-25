-- 0011_employee_branches.sql
-- Per-branch staff membership (M5.5, CLAUDE.md ruling 2026-09-26).
--
-- An employee belongs to one or both branches. Membership decides whose staff
-- list and picker they appear in first — it is NOT a permission: anyone active
-- can still be rostered anywhere as emergency cover, and the hours report
-- counts every assignment at a branch regardless of current membership.
--
-- Shape:
--   * A surrogate `id` rather than a composite primary key. write_audit_log()
--     derives row_id from `id`, else from branch_id + date/week_start; with
--     neither, every membership row would be audited under its bare branch id.
--   * ON DELETE CASCADE from employees, so deleting an employee who has never
--     been rostered (0012) takes their memberships with them. The cascade's
--     deletes fire the audit trigger per row like any other delete.
--   * Deactivating an employee leaves their rows alone. They are the "former
--     branches" on the Deactivated staff screen, and Reactivate restores them
--     simply by setting active = true again.
--
-- Invariant, enforced here rather than trusted to the client: an ACTIVE
-- employee always belongs to at least one branch. Otherwise someone could drop
-- off every staff list while still active. Checked by deferred constraint
-- triggers, so a save that removes one branch and adds another in the same
-- transaction is fine; only the state at commit counts.
--
-- Not added to the realtime publication, for the same reason as employees
-- (0009): the picker refreshes when the roster regains focus.

create table if not exists employee_branches (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees on delete cascade,
  branch_id uuid not null references branches,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  unique (employee_id, branch_id)
);

create index if not exists employee_branches_branch_idx
  on employee_branches (branch_id);

-- Backfill: until now every employee could be rostered at both branches, so
-- everyone starts as a member of both. Idempotent.
insert into employee_branches (employee_id, branch_id)
select e.id, b.id
  from employees e
 cross join branches b
on conflict (employee_id, branch_id) do nothing;

create trigger touch_employee_branches
  before insert or update on employee_branches
  for each row execute function set_updated_metadata();

create trigger audit_employee_branches
  after insert or update or delete on employee_branches
  for each row execute function write_audit_log();

alter table employee_branches enable row level security;

create policy employee_branches_all on employee_branches
  for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- At least one branch per active employee.
-- ---------------------------------------------------------------------------
create or replace function ensure_employee_has_branch()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_active boolean;
begin
  -- TG_OP is upper case in PL/pgSQL (the 0007/0008 lesson).
  if tg_table_name = 'employees' then
    v_employee_id := new.id;
  else
    v_employee_id := old.employee_id;
  end if;

  -- Row lock first: two managers each unticking a different branch at once
  -- would otherwise both see the other's row still present and both commit,
  -- leaving no branch at all. Serialising on the employee row makes the second
  -- check re-read after the first commits. NO KEY UPDATE so it does not block
  -- assignment inserts, whose FK check only takes KEY SHARE.
  select e.active into v_active
    from employees e
   where e.id = v_employee_id
     for no key update;

  -- Gone (deleted — the cascade from 0012's delete lands here) or
  -- deactivated: nothing to enforce.
  if not found or not v_active then
    return null;
  end if;

  if not exists (
    select 1 from employee_branches eb where eb.employee_id = v_employee_id
  ) then
    raise exception
      'An active staff member must belong to at least one branch; deactivate them instead.'
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;

-- Losing a membership (delete, or an update that moves it elsewhere).
create constraint trigger employee_branches_keep_one
  after delete or update of employee_id, branch_id on employee_branches
  deferrable initially deferred
  for each row execute function ensure_employee_has_branch();

-- Becoming active with no membership: a new employee inserted on its own, or
-- a reactivation. save_employee() inserts both in one transaction, and the
-- deferred check runs at commit, after the memberships exist.
create constraint trigger employees_need_a_branch
  after insert or update of active on employees
  deferrable initially deferred
  for each row execute function ensure_employee_has_branch();

-- ---------------------------------------------------------------------------
-- save_employee: add or edit one staff member and set their branches, in one
-- transaction. Separate calls could half-apply — a new employee whose
-- membership insert failed would belong to no branch.
--
-- p_id null = add. Returns the employee id. SECURITY INVOKER (the default):
-- RLS, the touch and audit triggers and the invariant above all still apply.
-- ---------------------------------------------------------------------------
create or replace function save_employee(
  p_id uuid,
  p_name text,
  p_department text,
  p_branch_ids uuid[]
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_branch_ids uuid[] := coalesce(p_branch_ids, '{}');
begin
  if p_id is null then
    insert into employees (name, department)
    values (p_name, p_department)
    returning id into v_id;
  else
    update employees
       set name = p_name,
           department = p_department,
           -- The touch trigger only fills a null updated_by; stamp the editor.
           updated_by = auth.uid()
     where id = p_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Staff member not found.' using errcode = 'no_data_found';
    end if;
  end if;

  delete from employee_branches
   where employee_id = v_id
     and branch_id <> all (v_branch_ids);

  insert into employee_branches (employee_id, branch_id)
  select v_id, b
    from unnest(v_branch_ids) as b
  on conflict (employee_id, branch_id) do nothing;

  return v_id;
end;
$$;

revoke all on function save_employee(uuid, text, text, uuid[]) from public;
grant execute on function save_employee(uuid, text, text, uuid[]) to authenticated;
