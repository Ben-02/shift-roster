import { formatDayAndDate } from './format';
import { assignmentHours, weeklyHoursByEmployee } from './hours';
import { hasCustomTimes, SERVICES, SERVICE_LABELS } from './rosterGrid';
import type {
  Assignment,
  ClockTime,
  Department,
  Employee,
  ISODate,
  Service,
} from './types';

/**
 * The hours report view model: turns one branch's week into exactly what the
 * report screen draws — a row per employee who worked, each expandable into the
 * shifts behind its total, plus the week's own footer figures.
 *
 * The arithmetic itself is not repeated here: totals come from
 * weeklyHoursByEmployee (src/domain/hours.ts), which is the one place payable
 * hours are summed. This module only names, sorts and labels them.
 *
 * STRICTLY PER BRANCH (CLAUDE.md). Every figure below belongs to the single
 * branchId passed in; rows from other branches are dropped, never added. There
 * is deliberately no function here that totals across branches.
 */

/** One shift behind an employee's weekly total. */
export interface HoursBreakdownLine {
  assignmentId: string;
  date: ISODate;
  /** 'Tue 16 Sep' */
  dateLabel: string;
  service: Service;
  /** 'Lunch' */
  serviceLabel: string;
  startTime: ClockTime;
  endTime: ClockTime;
  /** Payable hours for this shift alone. */
  hours: number;
  /**
   * Times differ from the service template. Unlike a roster chip, the report
   * shows the times either way (CLAUDE.md ruling 2026-09-22) — this only marks
   * the line as edited.
   */
  hasCustomTimes: boolean;
  /**
   * Set only when the shift's department differs from the employee's default,
   * which is the only case worth the ink: everything else is their usual side.
   */
  department: Department | null;
}

/** One employee's week at one branch. */
export interface HoursReportRow {
  employeeId: string;
  /** Falls back to a placeholder if the employee row is missing (never in practice). */
  employeeName: string;
  department: Department;
  /**
   * Deactivated since working this week. Still listed — staff are deactivated,
   * never deleted, and their history stays (CLAUDE.md).
   */
  inactive: boolean;
  totalHours: number;
  shiftCount: number;
  /** The shifts behind the total, in the order the breakdown draws them. */
  lines: HoursBreakdownLine[];
}

export interface HoursReport {
  branchId: string;
  weekStartMonday: ISODate;
  /** One row per employee with at least one shift, sorted by name. */
  rows: HoursReportRow[];
  /** This branch's payable hours for the week. Never combined with another's. */
  totalHours: number;
  shiftCount: number;
  /** How many people worked — the footer's people count. */
  staffCount: number;
}

export interface HoursReportInput {
  branchId: string;
  weekStartMonday: ISODate;
  /**
   * The week's assignments. May include other branches (the roster fetch
   * returns both): rows outside `branchId` are dropped.
   */
  assignments: Assignment[];
  employees: Employee[];
}

/** Display order within a day: lunch before dinner. */
const SERVICE_ORDER: Record<Service, number> = {
  lunch: SERVICES.indexOf('lunch'),
  dinner: SERVICES.indexOf('dinner'),
};

/**
 * Chronological, then lunch before dinner, then a stable id tiebreak so two
 * shifts on the same service never swap places between renders.
 */
function compareLines(a: HoursBreakdownLine, b: HoursBreakdownLine): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const byService = SERVICE_ORDER[a.service] - SERVICE_ORDER[b.service];
  if (byService !== 0) return byService;
  return a.assignmentId.localeCompare(b.assignmentId);
}

function compareRows(a: HoursReportRow, b: HoursReportRow): number {
  const byName = a.employeeName.localeCompare(b.employeeName, undefined, {
    sensitivity: 'base',
  });
  return byName !== 0 ? byName : a.employeeId.localeCompare(b.employeeId);
}

function toLine(
  assignment: Assignment,
  employeeDepartment: Department,
): HoursBreakdownLine {
  return {
    assignmentId: assignment.id,
    date: assignment.date,
    dateLabel: formatDayAndDate(assignment.date),
    service: assignment.service,
    serviceLabel: SERVICE_LABELS[assignment.service],
    startTime: assignment.startTime,
    endTime: assignment.endTime,
    hours: assignmentHours(assignment),
    hasCustomTimes: hasCustomTimes(assignment),
    department:
      assignment.department === employeeDepartment
        ? null
        : assignment.department,
  };
}

/**
 * Build the report for one branch and one Mon–Sun pay week. Employees with no
 * shifts that week are not listed: this is a report of hours worked, not a
 * staff roll.
 */
export function buildHoursReport(input: HoursReportInput): HoursReport {
  const { branchId, weekStartMonday, assignments, employees } = input;
  const staff = new Map(employees.map((e) => [e.id, e]));

  const rows: HoursReportRow[] = weeklyHoursByEmployee(
    assignments,
    branchId,
    weekStartMonday,
  ).map((entry) => {
    const employee = staff.get(entry.employeeId);
    // With no employee row there is no default department to compare against,
    // so fall back to the shift's own and every line reads as usual.
    const department = employee?.department ?? entry.assignments[0].department;

    return {
      employeeId: entry.employeeId,
      employeeName: employee?.name ?? 'Unknown staff',
      department,
      inactive: employee ? !employee.active : false,
      totalHours: entry.totalHours,
      shiftCount: entry.assignments.length,
      lines: entry.assignments
        .map((a) => toLine(a, department))
        .sort(compareLines),
    };
  });

  rows.sort(compareRows);

  return {
    branchId,
    weekStartMonday,
    rows,
    totalHours: rows.reduce((sum, row) => sum + row.totalHours, 0),
    shiftCount: rows.reduce((sum, row) => sum + row.shiftCount, 0),
    staffCount: rows.length,
  };
}
