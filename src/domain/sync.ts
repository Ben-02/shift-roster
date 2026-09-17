import type { Assignment, DayOverride, ISODate, WeekLock } from './types';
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
export type WeekLockChange = RowChange<
  WeekLock,
  { branchId: string; weekStart: ISODate }
>;

/** The (branch, pay week) a screen is showing. */
export interface WeekScope {
  branchId: string;
  weekStartMonday: ISODate;
}

/**
 * Assignments are held for BOTH branches across one week (the other branch's
 * rows feed the cross-branch clash warning), so only the week is checked.
 */
export function applyAssignmentChange(
  rows: Assignment[],
  change: AssignmentChange,
  weekStartMonday: ISODate,
): Assignment[] {
  const id = change.kind === 'upsert' ? change.row.id : change.key.id;
  const index = rows.findIndex((a) => a.id === id);
  const keep =
    change.kind === 'upsert' && isInWeek(change.row.date, weekStartMonday);

  if (!keep) return index === -1 ? rows : rows.filter((a) => a.id !== id);
  if (index === -1) return [...rows, change.row];
  return rows.map((a, i) => (i === index ? change.row : a));
}

/** Day overrides are held for one branch and one week. */
export function applyDayOverrideChange(
  rows: DayOverride[],
  change: DayOverrideChange,
  scope: WeekScope,
): DayOverride[] {
  const key = change.kind === 'upsert' ? change.row : change.key;
  const matches = (o: DayOverride) =>
    o.branchId === key.branchId && o.date === key.date;
  const index = rows.findIndex(matches);
  const keep =
    change.kind === 'upsert' &&
    change.row.branchId === scope.branchId &&
    isInWeek(change.row.date, scope.weekStartMonday);

  if (!keep) return index === -1 ? rows : rows.filter((o) => !matches(o));
  if (index === -1) return [...rows, change.row];
  return rows.map((o, i) => (i === index ? change.row : o));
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
