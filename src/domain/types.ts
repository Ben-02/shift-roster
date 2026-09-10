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
  notes?: string | null;
}

/**
 * The editable fields of an employee — what the staff form collects and what
 * repositories accept. Lives here so the View layer can type its props without
 * importing anything from src/services.
 */
export type EmployeeDraft = Pick<Employee, 'name' | 'department'>;
