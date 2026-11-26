import { sortEmployees, splitByMembership } from './employees';
import { formatDayHeading, weekdayLabel } from './format';
import { isDayOpen } from './schedule';
import { serviceTemplate, type ServiceTemplate } from './serviceTemplates';
import { isUnderstaffed } from './staffing';
import type {
  Assignment,
  AssignmentDraft,
  Department,
  DayNote,
  DayOverride,
  Employee,
  ISODate,
  Service,
} from './types';
import { weekDays } from './week';

/**
 * The roster grid view model: turns the week's raw rows into exactly what the
 * screen draws — seven days, Mon→Sun, each open day split into two services,
 * each service split FOH/BOH. Pure, so every rule the grid encodes
 * (understaffed badges, deviating times, cross-branch clashes) is unit tested
 * rather than buried in a component.
 */

/** Services in display order within a day. */
export const SERVICES: readonly Service[] = ['lunch', 'dinner'];

export const SERVICE_LABELS: Record<Service, string> = {
  lunch: 'Lunch',
  dinner: 'Dinner',
};

/**
 * Ids of optimistic rows that exist on screen but not yet in the database.
 * The hook mints them; the grid marks their chips as pending so they can't be
 * tapped before they are real.
 */
export const TEMP_ID_PREFIX = 'temp:';

export function isTempId(id: string): boolean {
  return id.startsWith(TEMP_ID_PREFIX);
}

/** True when an assignment's times differ from its service's template. */
export function hasCustomTimes(assignment: Assignment): boolean {
  const template = serviceTemplate(assignment.service, assignment.date);
  return (
    assignment.startTime !== template.start ||
    assignment.endTime !== template.end
  );
}

export interface ChipModel {
  assignment: Assignment;
  /** Falls back to a placeholder if the employee row is missing (never in practice). */
  employeeName: string;
  /** Times are shown on the chip only when this is true (CLAUDE.md). */
  hasCustomTimes: boolean;
  /**
   * The same person is on this date+service at the other branch — physically
   * impossible, so the chip carries a soft warning (BUILD_PLAN §1).
   */
  clashBranchName: string | null;
  /** Optimistic row, not yet confirmed by the server. */
  pending: boolean;
  /**
   * The shift has a note. The chip shows only a 📝 marker; the text is read
   * in the edit sheet, so a note's length never costs grid space.
   */
  hasNote: boolean;
}

export interface ServiceModel {
  service: Service;
  template: ServiceTemplate;
  /** Distinct people across both departments. */
  peopleCount: number;
  understaffed: boolean;
  byDepartment: Record<Department, ChipModel[]>;
}

export interface DayModel {
  date: ISODate;
  /** 'Tue' */
  weekday: string;
  /** 'TUE 16 SEP' */
  heading: string;
  isOpen: boolean;
  /** An explicit day_overrides row exists (vs. falling back to the default). */
  isOverridden: boolean;
  /** Shifts rostered on this day at this branch — drives the close-day confirm. */
  shiftCount: number;
  /** Empty when the day is closed: a closed day draws no services. */
  services: ServiceModel[];
  /**
   * This branch's day note, drawn in full on the card — open or closed. A
   * closed day keeps its note; it is edited once the day is reopened.
   */
  note: string | null;
}

export interface WeekGridInput {
  branchId: string;
  weekStartMonday: ISODate;
  /**
   * The week's assignments. May include other branches: rows outside
   * `branchId` are never drawn, and are used only to detect the cross-branch
   * clash above. Branch figures are never combined.
   */
  assignments: Assignment[];
  overrides: DayOverride[];
  /** The week's day notes; other branches' are ignored. */
  dayNotes?: DayNote[];
  employees: Employee[];
  /** Branch id → name, for the clash warning text. */
  branchNames?: Record<string, string>;
}

function employeeMap(employees: Employee[]): Map<string, Employee> {
  return new Map(employees.map((e) => [e.id, e]));
}

/** Sort chips by employee name so a service reads the same on every render. */
function sortChips(chips: ChipModel[]): ChipModel[] {
  return [...chips].sort((a, b) => {
    const byName = a.employeeName.localeCompare(b.employeeName, undefined, {
      sensitivity: 'base',
    });
    return byName !== 0 ? byName : a.assignment.id.localeCompare(b.assignment.id);
  });
}

export function buildWeekGrid(input: WeekGridInput): DayModel[] {
  const { branchId, weekStartMonday, assignments, overrides, employees } = input;
  const branchNames = input.branchNames ?? {};
  const staff = employeeMap(employees);

  const overrideFor = new Map<ISODate, boolean>();
  for (const o of overrides) {
    if (o.branchId === branchId) overrideFor.set(o.date, o.isOpen);
  }

  const noteFor = new Map<ISODate, string>();
  for (const n of input.dayNotes ?? []) {
    if (n.branchId === branchId) noteFor.set(n.date, n.note);
  }

  // date|service → assignments at OTHER branches, for the clash warning.
  const elsewhere = new Map<string, Assignment[]>();
  for (const a of assignments) {
    if (a.branchId === branchId) continue;
    const key = `${a.date}|${a.service}`;
    const list = elsewhere.get(key);
    if (list) list.push(a);
    else elsewhere.set(key, [a]);
  }

  const mine = assignments.filter((a) => a.branchId === branchId);

  return weekDays(weekStartMonday).map((date) => {
    const override = overrideFor.get(date);
    const open = isDayOpen(date, override);
    const onDay = mine.filter((a) => a.date === date);

    const services: ServiceModel[] = open
      ? SERVICES.map((service) => {
          const rows = onDay.filter((a) => a.service === service);
          const byDepartment: Record<Department, ChipModel[]> = {
            FOH: [],
            BOH: [],
          };

          for (const assignment of rows) {
            const employee = staff.get(assignment.employeeId);
            const clash = (elsewhere.get(`${date}|${service}`) ?? []).find(
              (other) => other.employeeId === assignment.employeeId,
            );
            byDepartment[assignment.department].push({
              assignment,
              employeeName: employee?.name ?? 'Unknown staff',
              hasCustomTimes: hasCustomTimes(assignment),
              clashBranchName: clash
                ? (branchNames[clash.branchId] ?? 'another branch')
                : null,
              pending: isTempId(assignment.id),
              hasNote: Boolean(assignment.notes),
            });
          }

          const peopleCount = new Set(rows.map((a) => a.employeeId)).size;

          return {
            service,
            template: serviceTemplate(service, date),
            peopleCount,
            understaffed: isUnderstaffed(peopleCount),
            byDepartment: {
              FOH: sortChips(byDepartment.FOH),
              BOH: sortChips(byDepartment.BOH),
            },
          };
        })
      : [];

    return {
      date,
      weekday: weekdayLabel(date),
      heading: formatDayHeading(date),
      isOpen: open,
      isOverridden: override !== undefined,
      shiftCount: onDay.length,
      services,
      note: noteFor.get(date) ?? null,
    };
  });
}

/** Total shifts drawn in the week — the header's "34 shifts". */
export function weekShiftCount(days: DayModel[]): number {
  return days.reduce((sum, day) => sum + day.shiftCount, 0);
}

/**
 * One row of the assign sheet's tap-list. `assignmentId` being set is what
 * makes a second tap a removal rather than a duplicate.
 */
export interface AssignOption {
  employee: Employee;
  /** Set when this person is already on the service being filled. */
  assignmentId: string | null;
  /** Already on the day's other service at this branch. */
  onOtherService: boolean;
  /** Already on this date+service at another branch. */
  clashBranchName: string | null;
  /** Not on this branch's staff list — rostered here as cover. */
  isCover: boolean;
}

export interface AssignGroup {
  department: Department;
  options: AssignOption[];
}

/**
 * The assign sheet's list: this branch's staff grouped FOH/BOH, then everyone
 * else, which the sheet keeps collapsed under "Other staff" for emergency
 * cover (CLAUDE.md ruling 2026-09-26).
 */
export interface AssignPicker {
  groups: AssignGroup[];
  others: AssignOption[];
}

export interface AssignOptionsInput {
  branchId: string;
  date: ISODate;
  /** The service being filled. 'whole-day' fills lunch and dinner together. */
  service: Service;
  assignments: Assignment[];
  employees: Employee[];
  /** The department whose "+" was tapped — its group is listed first. */
  preferredDepartment?: Department;
  branchNames?: Record<string, string>;
}

/**
 * Active staff for the assign sheet, annotated with everything the manager
 * would otherwise have to scroll away to find out.
 *
 * This branch's members come first, grouped FOH/BOH with the tapped
 * department first. Non-members go to `others` — EXCEPT anyone already
 * rostered at this branch on this day: they are covering, and are lifted into
 * their department's group so their tick is never hidden inside a collapsed
 * section where it could not be undone.
 */
export function buildAssignPicker(input: AssignOptionsInput): AssignPicker {
  const { branchId, date, service, assignments, employees } = input;
  const branchNames = input.branchNames ?? {};
  const otherService: Service = service === 'lunch' ? 'dinner' : 'lunch';

  const onDay = assignments.filter((a) => a.date === date);
  const hereToday = new Set(
    onDay.filter((a) => a.branchId === branchId).map((a) => a.employeeId),
  );

  const toOption = (employee: Employee): AssignOption => {
    const here = onDay.find(
      (a) =>
        a.branchId === branchId &&
        a.service === service &&
        a.employeeId === employee.id,
    );
    const clash = onDay.find(
      (a) =>
        a.branchId !== branchId &&
        a.service === service &&
        a.employeeId === employee.id,
    );
    return {
      employee,
      assignmentId: here ? here.id : null,
      onOtherService: onDay.some(
        (a) =>
          a.branchId === branchId &&
          a.service === otherService &&
          a.employeeId === employee.id,
      ),
      clashBranchName: clash
        ? (branchNames[clash.branchId] ?? 'another branch')
        : null,
      isCover: !employee.branchIds.includes(branchId),
    };
  };

  const { members, others } = splitByMembership(employees, branchId);
  const covering = others.filter((e) => hereToday.has(e.id));
  const listed = sortEmployees([...members, ...covering]);

  const departments =
    input.preferredDepartment === 'BOH'
      ? (['BOH', 'FOH'] as const)
      : (['FOH', 'BOH'] as const);

  return {
    groups: departments.map((department) => ({
      department,
      options: listed
        .filter((e) => e.department === department)
        .map(toOption),
    })),
    others: others.filter((e) => !hereToday.has(e.id)).map(toOption),
  };
}

/**
 * A new assignment for one employee on one service, with the service's
 * template times and the employee's own default department — always, since
 * department is not edited per shift (CLAUDE.md ruling 2026-09-26).
 */
export function newAssignmentDraft(
  branchId: string,
  employee: Employee,
  date: ISODate,
  service: Service,
): AssignmentDraft {
  const template = serviceTemplate(service, date);
  return {
    branchId,
    employeeId: employee.id,
    date,
    service,
    department: employee.department,
    startTime: template.start,
    endTime: template.end,
  };
}

/**
 * Whole day = two rows, lunch + dinner (CLAUDE.md). The unpaid afternoon gap
 * between them is simply not a row, so it can never be counted.
 */
export function wholeDayDrafts(
  branchId: string,
  employee: Employee,
  date: ISODate,
): AssignmentDraft[] {
  return SERVICES.map((service) =>
    newAssignmentDraft(branchId, employee, date, service),
  );
}
