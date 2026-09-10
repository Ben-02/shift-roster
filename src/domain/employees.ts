import type { Department, Employee } from './types';

/**
 * Employee helpers. Pure — no I/O. Covers the name normalisation the staff
 * form relies on, plus the sorting/grouping the staff list and (later) the
 * assignment tap-list share.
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
