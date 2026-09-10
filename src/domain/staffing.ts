import type { Assignment, ISODate, Service } from './types';

/**
 * Understaffing warning: flag any service with fewer than 2 people total
 * (FOH + BOH combined). Soft warning only — never blocking (CLAUDE.md).
 */
export const MIN_STAFF_PER_SERVICE = 2;

/**
 * Distinct employees assigned to one branch/date/service. Counts unique
 * employees so a duplicated row can't inflate the count.
 */
export function countServiceStaff(
  assignments: Assignment[],
  branchId: string,
  date: ISODate,
  service: Service,
): number {
  const employees = new Set<string>();
  for (const a of assignments) {
    if (a.branchId === branchId && a.date === date && a.service === service) {
      employees.add(a.employeeId);
    }
  }
  return employees.size;
}

/** True when a headcount is below the soft minimum. */
export function isUnderstaffed(peopleCount: number): boolean {
  return peopleCount < MIN_STAFF_PER_SERVICE;
}

/** Convenience: is a specific branch/date/service understaffed? */
export function isServiceUnderstaffed(
  assignments: Assignment[],
  branchId: string,
  date: ISODate,
  service: Service,
): boolean {
  return isUnderstaffed(
    countServiceStaff(assignments, branchId, date, service),
  );
}
