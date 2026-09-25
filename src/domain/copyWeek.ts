import { isDayOpen } from './schedule';
import type {
  Assignment,
  AssignmentDraft,
  DayOverride,
  Employee,
  ISODate,
  Service,
} from './types';
import { addDays, weekdayIndex, weekStart } from './week';

/**
 * "Copy last week" — a MERGE, never a replace (CLAUDE.md ruling 2026-09-10).
 *
 * This module only ever produces rows to INSERT. It never deletes or
 * overwrites an existing assignment, and it never touches day open/closed
 * state: the target week's own day state governs, so a public holiday closed
 * last week doesn't close this week and vice versa.
 *
 * Rows land on the same weekday of the target week. Four things are skipped,
 * and each is reported so the summary sheet can say exactly what happened
 * before anything is written. Checked in this order, so each row is reported
 * under one reason only:
 *   1. days closed in the TARGET week
 *   2. staff deactivated (or removed) since
 *   3. staff not on this branch's staff list — including someone who only
 *      covered here last week, which is intended (ruling 2026-09-26)
 *   4. rows that would duplicate an existing assignment
 *
 * It copies assignments only: never day overrides, never day notes, never
 * shift notes (M5.6).
 *
 * Pay-affecting, so it is pure and unit tested.
 */

export interface CopyWeekInput {
  branchId: string;
  /** Monday of the week being copied FROM. */
  sourceWeekStart: ISODate;
  /** Monday of the week being copied INTO. */
  targetWeekStart: ISODate;
  /** Candidate rows; anything outside branch+source week is ignored. */
  sourceAssignments: Assignment[];
  /** Rows already in the target week, for duplicate detection. */
  targetAssignments: Assignment[];
  /** The TARGET week's day_overrides. The source week's are irrelevant. */
  targetOverrides: DayOverride[];
  employees: Employee[];
}

export interface CopyWeekPlan {
  /** What will be inserted, in Mon→Sun, lunch-before-dinner order. */
  rows: AssignmentDraft[];
  /** Source rows considered (branch + source week). */
  sourceCount: number;
  skippedClosed: number;
  /** Target dates that were closed, Mon→Sun — named in the summary. */
  closedDates: ISODate[];
  skippedDuplicate: number;
  skippedInactive: number;
  /** Deactivated/unknown staff that were skipped, de-duplicated, sorted. */
  inactiveNames: string[];
  skippedNotMember: number;
  /** Active staff not on this branch's list, de-duplicated, sorted. */
  notMemberNames: string[];
}

const SERVICE_ORDER: Record<Service, number> = { lunch: 0, dinner: 1 };

function key(employeeId: string, date: ISODate, service: Service): string {
  return `${employeeId}|${date}|${service}`;
}

function sortNames(names: Set<string>): string[] {
  return [...names].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' }),
  );
}

export function copyWeekPlan(input: CopyWeekInput): CopyWeekPlan {
  const {
    branchId,
    sourceAssignments,
    targetAssignments,
    targetOverrides,
    employees,
  } = input;
  const sourceWeek = weekStart(input.sourceWeekStart);
  const targetWeek = weekStart(input.targetWeekStart);

  const staff = new Map(employees.map((e) => [e.id, e]));

  const overrideFor = new Map<ISODate, boolean>();
  for (const o of targetOverrides) {
    if (o.branchId === branchId) overrideFor.set(o.date, o.isOpen);
  }
  const openOn = (date: ISODate) => isDayOpen(date, overrideFor.get(date));

  // Existing rows in the target week block duplicates; so do rows already
  // added to this plan, in case the source somehow holds two of the same.
  const taken = new Set<string>();
  for (const a of targetAssignments) {
    if (a.branchId !== branchId) continue;
    taken.add(key(a.employeeId, a.date, a.service));
  }

  const source = sourceAssignments
    .filter((a) => a.branchId === branchId && weekStart(a.date) === sourceWeek)
    .sort((a, b) => {
      const byDay = weekdayIndex(a.date) - weekdayIndex(b.date);
      if (byDay !== 0) return byDay;
      const byService = SERVICE_ORDER[a.service] - SERVICE_ORDER[b.service];
      return byService !== 0 ? byService : a.employeeId.localeCompare(b.employeeId);
    });

  const rows: AssignmentDraft[] = [];
  const closedDates = new Set<ISODate>();
  const inactiveNames = new Set<string>();
  const notMemberNames = new Set<string>();
  let skippedClosed = 0;
  let skippedNotMember = 0;
  let skippedDuplicate = 0;
  let skippedInactive = 0;

  for (const a of source) {
    const date = addDays(targetWeek, weekdayIndex(a.date));

    if (!openOn(date)) {
      skippedClosed += 1;
      closedDates.add(date);
      continue;
    }

    const employee = staff.get(a.employeeId);
    if (!employee || !employee.active) {
      skippedInactive += 1;
      inactiveNames.add(employee?.name ?? 'Unknown staff');
      continue;
    }

    if (!employee.branchIds.includes(branchId)) {
      skippedNotMember += 1;
      notMemberNames.add(employee.name);
      continue;
    }

    const k = key(a.employeeId, date, a.service);
    if (taken.has(k)) {
      skippedDuplicate += 1;
      continue;
    }
    taken.add(k);

    // Times carry over verbatim: the row lands on the SAME weekday, so a
    // weekend lunch stays a weekend lunch and any hand-edited time is
    // deliberate. Department does NOT: a new row always takes the employee's
    // current default (ruling 2026-09-26), whatever last week's row says.
    // Nor do shift notes: neither kind of note is carried by copy-last-week
    // (ruling 2026-09-26), so the draft has no `notes` at all.
    rows.push({
      branchId,
      employeeId: a.employeeId,
      date,
      service: a.service,
      department: employee.department,
      startTime: a.startTime,
      endTime: a.endTime,
    });
  }

  return {
    rows,
    sourceCount: source.length,
    skippedClosed,
    closedDates: [...closedDates].sort(),
    skippedDuplicate,
    skippedInactive,
    inactiveNames: sortNames(inactiveNames),
    skippedNotMember,
    notMemberNames: sortNames(notMemberNames),
  };
}

/** True when running the plan would change nothing. */
export function isEmptyPlan(plan: CopyWeekPlan): boolean {
  return plan.rows.length === 0;
}
