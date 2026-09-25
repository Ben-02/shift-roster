import type { Branch, Department, Employee } from './types';

/**
 * Employee helpers. Pure — no I/O. Covers the name normalisation the staff
 * form relies on, the sorting/grouping the staff list and the assignment
 * tap-list share, and branch membership (CLAUDE.md ruling 2026-09-26).
 */

/** The two departments, in display order (CLAUDE.md). */
export const DEPARTMENTS: readonly Department[] = ['FOH', 'BOH'];

/** Generous cap — names are typed on a phone, not free-form notes. */
export const MAX_EMPLOYEE_NAME_LENGTH = 60;

/** Trim and collapse internal whitespace so ' Amy  Lee ' === 'Amy Lee'. */
export function normalizeEmployeeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** A name is usable once it has at least one non-space character. */
export function isValidEmployeeName(raw: string): boolean {
  const name = normalizeEmployeeName(raw);
  return name.length > 0 && name.length <= MAX_EMPLOYEE_NAME_LENGTH;
}

export function isDepartment(value: string): value is Department {
  return DEPARTMENTS.includes(value as Department);
}

/**
 * Display order: by name, case-insensitive, with a stable id tiebreak so two
 * people with the same name never swap places between renders.
 */
export function compareEmployees(a: Employee, b: Employee): number {
  const byName = a.name.localeCompare(b.name, undefined, {
    sensitivity: 'base',
  });
  return byName !== 0 ? byName : a.id.localeCompare(b.id);
}

/** Sorted copy — never mutates the input. */
export function sortEmployees(employees: Employee[]): Employee[] {
  return [...employees].sort(compareEmployees);
}

/** Only staff who still work here. Pickers must never offer the rest. */
export function activeEmployees(employees: Employee[]): Employee[] {
  return employees.filter((e) => e.active);
}

/**
 * Split into FOH / BOH, each sorted. A department with no staff yields an
 * empty array — a normal state for BOH (CLAUDE.md).
 */
export function groupByDepartment(
  employees: Employee[],
): Record<Department, Employee[]> {
  const sorted = sortEmployees(employees);
  return {
    FOH: sorted.filter((e) => e.department === 'FOH'),
    BOH: sorted.filter((e) => e.department === 'BOH'),
  };
}

/** Deactivated staff — the Deactivated staff screen, across both branches. */
export function inactiveEmployees(employees: Employee[]): Employee[] {
  return sortEmployees(employees.filter((e) => !e.active));
}

/** On this branch's staff list. Says nothing about where they may be rostered. */
export function isMemberOf(employee: Employee, branchId: string): boolean {
  return employee.branchIds.includes(branchId);
}

/** Active staff on one branch's list, sorted — the Staff screen's rows. */
export function staffForBranch(
  employees: Employee[],
  branchId: string,
): Employee[] {
  return sortEmployees(
    employees.filter((e) => e.active && isMemberOf(e, branchId)),
  );
}

/**
 * Active staff split into this branch's own and everyone else, each sorted.
 * The pickers list `members` first and keep `others` in a collapsed section
 * for emergency cover, so covering never needs a membership change.
 */
export function splitByMembership(
  employees: Employee[],
  branchId: string,
): { members: Employee[]; others: Employee[] } {
  const active = sortEmployees(activeEmployees(employees));
  return {
    members: active.filter((e) => isMemberOf(e, branchId)),
    others: active.filter((e) => !isMemberOf(e, branchId)),
  };
}

/**
 * The names of the branches someone belongs to, in the app's branch order
 * (not the order the rows happen to arrive in). For a deactivated person these
 * are their former branches.
 */
export function branchNamesOf(employee: Employee, branches: Branch[]): string[] {
  return branches
    .filter((b) => employee.branchIds.includes(b.id))
    .map((b) => b.name);
}

/**
 * Delete is offered only for deactivated staff who were never rostered; anyone
 * with history is deactivate-only (CLAUDE.md ruling 2026-09-26). RLS on the
 * server holds the same line.
 */
export function canDeleteEmployee(employee: Employee): boolean {
  return !employee.active && !employee.hasShifts;
}

/**
 * The branches a save would take someone off — what the staff form must spell
 * out as "remove from branch" before saving.
 */
export function removedBranchIds(before: string[], after: string[]): string[] {
  return before.filter((id) => !after.includes(id));
}
