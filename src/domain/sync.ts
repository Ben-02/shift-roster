import { isTempId } from './rosterGrid';
import type {
  Assignment,
  DayNote,
  DayOverride,
  ISODate,
  WeekLock,
} from './types';
import { isInWeek } from './week';

/**
 * Live sync (M4). Another manager's edit arrives as a row change streamed from
 * the database; these functions fold one change into the week the screen is
 * holding. Pure and order-independent per row — last write wins at row level
 * (BUILD_PLAN §3), so a change is applied by replacing whatever is held for
 * that key, and a change to a row outside the displayed week only ever removes
 * it. Each function returns its input untouched when nothing changed, so the
 * grid is not rebuilt for events that do not concern it.
 */

/** A streamed row change, already mapped to domain shapes by the service. */
export type RowChange<Row, Key> =
  | { kind: 'upsert'; row: Row }
  /** Deletes carry only the primary key (default replica identity). */
  | { kind: 'delete'; key: Key };

export type AssignmentChange = RowChange<Assignment, { id: string }>;
export type DayOverrideChange = RowChange<
  DayOverride,
  { branchId: string; date: ISODate }
>;
export type DayNoteChange = RowChange<
  DayNote,
  { branchId: string; date: ISODate }
>;
export type WeekLockChange = RowChange<
  WeekLock,
  { branchId: string; weekStart: ISODate }
>;

/** The (branch, pay week) a screen is showing. */
export interface WeekScope {
  branchId: string;
  weekStartMonday: ISODate;
}

/** Same shift (the unique key on assignments), regardless of row id. */
function sameShift(a: Assignment, b: Assignment): boolean {
  return (
    a.branchId === b.branchId &&
    a.employeeId === b.employeeId &&
    a.date === b.date &&
    a.service === b.service
  );
}

/**
 * Assignments are held for BOTH branches across one week (the other branch's
 * rows feed the cross-branch clash warning), so only the week is checked.
 *
 * A manager's own insert can be streamed back before its REST response
 * arrives, while the screen still shows the optimistic (temp-id) chip for
 * that shift. The real row supersedes such a twin, so the chip is never
 * doubled; the response's reconcile then finds nothing left to replace.
 */
export function applyAssignmentChange(
  rows: Assignment[],
  change: AssignmentChange,
  weekStartMonday: ISODate,
): Assignment[] {
  if (change.kind === 'delete') {
    const { id } = change.key;
    return rows.some((a) => a.id === id) ? rows.filter((a) => a.id !== id) : rows;
  }

  const { row } = change;
  const index = rows.findIndex((a) => a.id === row.id);
  if (!isInWeek(row.date, weekStartMonday)) {
    return index === -1 ? rows : rows.filter((a) => a.id !== row.id);
  }
  const rest = rows.filter((a) => !(isTempId(a.id) && sameShift(a, row)));
  if (index === -1) return [...rest, row];
  return rest.map((a) => (a.id === row.id ? row : a));
}

/** A row keyed by (branch, date) — day overrides and day notes. */
type DayKeyed = { branchId: string; date: ISODate };

/**
 * Day-keyed rows are held for one branch and one week. A change to a row
 * outside that scope only ever removes it.
 */
function applyDayKeyedChange<Row extends DayKeyed>(
  rows: Row[],
  change: RowChange<Row, DayKeyed>,
  scope: WeekScope,
): Row[] {
  const key = change.kind === 'upsert' ? change.row : change.key;
  const matches = (o: Row) => o.branchId === key.branchId && o.date === key.date;
  const index = rows.findIndex(matches);
  const keep =
    change.kind === 'upsert' &&
    change.row.branchId === scope.branchId &&
    isInWeek(change.row.date, scope.weekStartMonday);

  if (!keep) return index === -1 ? rows : rows.filter((o) => !matches(o));
  if (index === -1) return [...rows, change.row];
  return rows.map((o, i) => (i === index ? change.row : o));
}

/** Day overrides are held for one branch and one week. */
export function applyDayOverrideChange(
  rows: DayOverride[],
  change: DayOverrideChange,
  scope: WeekScope,
): DayOverride[] {
  return applyDayKeyedChange(rows, change, scope);
}

/**
 * Day notes (M5.6) are held for one branch and one week. Clearing a note
 * deletes its row, so a delete event is how a cleared note arrives.
 */
export function applyDayNoteChange(
  rows: DayNote[],
  change: DayNoteChange,
  scope: WeekScope,
): DayNote[] {
  return applyDayKeyedChange(rows, change, scope);
}

/** At most one lock row is held: the displayed branch's, for the displayed week. */
export function applyWeekLockChange(
  lock: WeekLock | null,
  change: WeekLockChange,
  scope: WeekScope,
): WeekLock | null {
  const key = change.kind === 'upsert' ? change.row : change.key;
  const inScope =
    key.branchId === scope.branchId && key.weekStart === scope.weekStartMonday;
  if (!inScope) return lock;
  return change.kind === 'upsert' ? change.row : null;
}
