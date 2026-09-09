import type { Assignment, ISODate } from './types';
import { durationMinutes } from './time';
import { isInWeek } from './week';

/**
 * Payable-hours arithmetic. The assignment's start/end times ARE the payable
 * hours — services are paid start-to-end with no break deductions, no overtime,
 * no early-leave adjustment (CLAUDE.md).
 *
 * Hours reports are STRICTLY per-branch and never combined. Every function here
 * therefore takes a branchId and never merges across branches.
 */

/** Payable hours for a single assignment (e.g. 4.5). */
export function assignmentHours(assignment: Assignment): number {
  return durationMinutes(assignment.startTime, assignment.endTime) / 60;
}

export interface EmployeeWeekHours {
  employeeId: string;
  /** Total payable hours for this employee at this branch this week. */
  totalHours: number;
  /** The contributing assignments, for the per-employee breakdown view. */
  assignments: Assignment[];
}

/**
 * Weekly payable hours per employee, for ONE branch and ONE Mon–Sun pay week.
 * Assignments outside the branch or the week are ignored. Result is sorted by
 * employeeId for deterministic output.
 */
export function weeklyHoursByEmployee(
  assignments: Assignment[],
  branchId: string,
  weekStartMonday: ISODate,
): EmployeeWeekHours[] {
  const byEmployee = new Map<string, EmployeeWeekHours>();

  for (const a of assignments) {
    if (a.branchId !== branchId) continue;
    if (!isInWeek(a.date, weekStartMonday)) continue;

    let entry = byEmployee.get(a.employeeId);
    if (!entry) {
      entry = { employeeId: a.employeeId, totalHours: 0, assignments: [] };
      byEmployee.set(a.employeeId, entry);
    }
    entry.totalHours += assignmentHours(a);
    entry.assignments.push(a);
  }

  return [...byEmployee.values()].sort((x, y) =>
    x.employeeId < y.employeeId ? -1 : x.employeeId > y.employeeId ? 1 : 0,
  );
}
