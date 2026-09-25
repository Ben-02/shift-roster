import type { ISODate } from './types';

/**
 * Week math. The pay week runs Monday–Sunday (CLAUDE.md ruling 2026-09-10):
 * every date maps to exactly one week, identified by the Monday that starts it.
 *
 * All arithmetic is done in UTC so it never shifts under the user's local
 * timezone or DST — this is pay-affecting and must be deterministic.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days of the week in grid order: Monday first, Sunday last. */
export const WEEKDAY_LABELS = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

/** Parse an ISO date string to a UTC Date at midnight. Throws if malformed. */
function toUTCDate(date: ISODate): Date {
  const m = ISO_DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid ISO date (expected YYYY-MM-DD): ${date}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  // Reject impossible dates that JS would silently roll over (e.g. 2026-02-31).
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${date}`);
  }
  return d;
}

function toISO(d: Date): ISODate {
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(
    d.getUTCMonth() + 1,
  ).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Day index within the pay week: 0 = Monday … 6 = Sunday.
 * (JS getUTCDay is 0 = Sunday … 6 = Saturday.)
 */
export function weekdayIndex(date: ISODate): number {
  return (toUTCDate(date).getUTCDay() + 6) % 7;
}

export function isMonday(date: ISODate): boolean {
  return weekdayIndex(date) === 0;
}

export function isWeekend(date: ISODate): boolean {
  const i = weekdayIndex(date);
  return i === 5 || i === 6; // Sat or Sun
}

/**
 * The Monday that starts the pay week containing `date`. A Monday maps to
 * itself; a Sunday maps back to the Monday six days earlier.
 */
export function weekStart(date: ISODate): ISODate {
  const d = toUTCDate(date);
  d.setUTCDate(d.getUTCDate() - weekdayIndex(date));
  return toISO(d);
}

/** Add `n` whole days to a date (n may be negative). */
export function addDays(date: ISODate, n: number): ISODate {
  const d = toUTCDate(date);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

/** Shift a week-start Monday by `n` weeks (n may be negative). */
export function addWeeks(weekStartMonday: ISODate, n: number): ISODate {
  return addDays(weekStart(weekStartMonday), n * 7);
}

/** The 7 dates of a pay week, Monday → Sunday, given any date in that week. */
export function weekDays(date: ISODate): ISODate[] {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** True when both dates fall in the same Monday–Sunday pay week. */
export function isSameWeek(a: ISODate, b: ISODate): boolean {
  return weekStart(a) === weekStart(b);
}

/** True when `date` falls within the pay week starting at `weekStartMonday`. */
export function isInWeek(date: ISODate, weekStartMonday: ISODate): boolean {
  return weekStart(date) === weekStart(weekStartMonday);
}

/** The Sunday that ends the pay week containing `date`. */
export function weekEnd(date: ISODate): ISODate {
  return addDays(weekStart(date), 6);
}

/**
 * True when the pay week has reached its last day — `today` is that week's
 * Sunday or later.
 *
 * Finalizing normally happens on Sunday night, after dinner service (CLAUDE.md),
 * so Sunday itself counts as reached: the hours screen's "this week isn't over
 * yet" note must not fire on the most common path. ISO dates compare correctly
 * as strings, which keeps this free of any clock or timezone.
 */
export function hasWeekEnded(weekStartMonday: ISODate, today: ISODate): boolean {
  return today >= weekEnd(weekStartMonday);
}
