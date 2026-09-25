/**
 * Core domain types. Pure data — no I/O, no dependencies.
 * Repositories in src/services map Supabase rows to/from these shapes.
 */

export type Service = 'lunch' | 'dinner';
export type Department = 'FOH' | 'BOH';

/** ISO calendar date, always 'YYYY-MM-DD' (no time, no zone). */
export type ISODate = string;

/** 24-hour wall-clock time, always 'HH:MM' on a 30-minute increment. */
export type ClockTime = string;

export interface Branch {
  id: string;
  name: string;
}

export interface Employee {
  id: string;
  name: string;
  department: Department;
  active: boolean;
  /**
   * The branches this person is on the staff list of (employee_branches).
   * Decides whose Staff list and picker they appear in first — it is not a
   * permission: anyone active can be rostered anywhere as cover. Kept when
   * they are deactivated, so Reactivate restores them as they were.
   */
  branchIds: string[];
  /**
   * Has ever been on an assignment. Only someone who never has can be deleted
   * (CLAUDE.md ruling 2026-09-26); the server enforces the same line.
   */
  hasShifts: boolean;
}

/**
 * One employee, one branch, one date, one service. The start/end times ARE the
 * payable hours — there is no rostered-vs-actual distinction (see CLAUDE.md).
 */
export interface Assignment {
  id: string;
  branchId: string;
  employeeId: string;
  date: ISODate;
  service: Service;
  department: Department;
  startTime: ClockTime;
  endTime: ClockTime;
  /**
   * Shift note (M5.6) — a role like "cashier", or a short instruction for
   * this one shift. Never carried by copy-last-week; kept by Replace, since
   * it belongs to the shift rather than the person.
   */
  notes?: string | null;
}

/**
 * The editable fields of an employee — what the staff form collects and what
 * repositories accept. Lives here so the View layer can type its props without
 * importing anything from src/services.
 */
export type EmployeeDraft = Pick<Employee, 'name' | 'department' | 'branchIds'>;

/** A day_overrides row: an explicit open/closed decision for one branch+date. */
export interface DayOverride {
  branchId: string;
  date: ISODate;
  /** Overrides the default rule (Monday closed, Tue–Sun open). */
  isOpen: boolean;
}

/**
 * A day_notes row (M5.6): one note per branch per date, for everyone working
 * that day. Clearing a note deletes the row, so `note` is never blank.
 */
export interface DayNote {
  branchId: string;
  date: ISODate;
  note: string;
}

/** A week_locks row. `weekStart` is always the Monday of the pay week. */
export interface WeekLock {
  branchId: string;
  weekStart: ISODate;
  locked: boolean;
  /**
   * Who performed the last lock or unlock, and when — stamped by the database
   * (migration 0010), never by the client. `lockedBy` is a profile id; the
   * screen resolves it to a display name. Null only for a row written without
   * a signed-in user, which the app never does.
   */
  lockedBy: string | null;
  /** Timestamptz as the database returns it (ISO 8601, UTC). */
  lockedAt: string | null;
}

/**
 * An assignment that hasn't been written yet — everything except the id the
 * database assigns. What the repositories accept on insert.
 */
export type AssignmentDraft = Omit<Assignment, 'id'>;

/**
 * The fields the assignment editor can change on an existing row. Department
 * is never edited on its own — it only changes along with the employee on a
 * Replace, to the new person's default (CLAUDE.md ruling 2026-09-26). A
 * Replace leaves `notes` alone, so the note stays with the shift.
 */
export type AssignmentPatch = Partial<
  Pick<Assignment, 'employeeId' | 'department' | 'startTime' | 'endTime' | 'notes'>
>;
