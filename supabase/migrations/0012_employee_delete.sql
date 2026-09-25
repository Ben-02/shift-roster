-- 0012_employee_delete.sql
-- Allow deleting an employee who has never been rostered (M5.5, CLAUDE.md
-- ruling 2026-09-26: "delete only if the employee has no assignments;
-- otherwise deactivate").
--
-- 0004 gave employees no delete policy at all. This adds one that admits a
-- row only when:
--   * it is already deactivated — Delete lives on the Deactivated staff
--     screen only, and the server holds the same line; and
--   * no assignment has ever referenced it. History is pay-relevant and is
--     never lost to a delete.
--
-- Backstop: assignments.employee_id is a plain (NO ACTION) foreign key, so a
-- shift created between the policy's check and the delete still makes the
-- delete fail rather than orphan the shift.
--
-- Note for clients: a row the policy filters out is silently NOT deleted —
-- zero rows, no error. The repository asks for the deleted row back and treats
-- "none returned" as the refusal.
--
-- The employee_branches rows go with it (ON DELETE CASCADE, 0011); each is
-- audited, and the at-least-one-branch check ignores an employee that no
-- longer exists.

create policy employees_delete on employees
  for delete to authenticated
  using (
    not active
    and not exists (
      select 1 from assignments a where a.employee_id = employees.id
    )
  );
