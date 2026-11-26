import type { ClockTime, ISODate } from './types';
import { addDays, WEEKDAY_LABELS, weekdayIndex, weekStart } from './week';

/**
 * Display formatting for dates and times. Pure and dependency-free: no Intl,
 * no locale lookups, so a label renders identically on the Android APK, the web
 * build and in tests. Lives in the domain layer so components stay presentation
 * only and the strings can be unit tested.
 */

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Day-of-month as a number: '2026-09-06' → 6. */
function dayOfMonth(date: ISODate): number {
  return Number(date.slice(8, 10));
}

function monthLabel(date: ISODate): string {
  return MONTH_LABELS[Number(date.slice(5, 7)) - 1];
}

/** 'Tue' — the weekday of a date, in pay-week order terms. */
export function weekdayLabel(date: ISODate): string {
  return WEEKDAY_LABELS[weekdayIndex(date)];
}

/** 'TUE 16 SEP' — the day-card heading. */
export function formatDayHeading(date: ISODate): string {
  return `${weekdayLabel(date)} ${dayOfMonth(date)} ${monthLabel(
    date,
  )}`.toUpperCase();
}

/** '16 Sep' — compact date for sheet headings and summaries. */
export function formatShortDate(date: ISODate): string {
  return `${dayOfMonth(date)} ${monthLabel(date)}`;
}

/** 'Tue 16 Sep' — compact date with its weekday. */
export function formatDayAndDate(date: ISODate): string {
  return `${weekdayLabel(date)} ${formatShortDate(date)}`;
}

/**
 * The week navigator's title: 'Mon 15 – Sun 21 Sep', or
 * 'Mon 28 Sep – Sun 4 Oct' when the week straddles two months.
 */
export function formatWeekRange(date: ISODate): string {
  const monday = weekStart(date);
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  const start = sameMonth
    ? `Mon ${dayOfMonth(monday)}`
    : `Mon ${formatShortDate(monday)}`;
  return `${start} – Sun ${formatShortDate(sunday)}`;
}

/** '10:00–14:30'. En dash, no spaces — it has to fit on a chip. */
export function formatTimeRange(start: ClockTime, end: ClockTime): string {
  return `${start}–${end}`;
}

/** '3 people' / '1 person' / 'Empty' — the service headcount line. */
export function formatPeopleCount(count: number): string {
  if (count === 0) return 'Empty';
  return count === 1 ? '1 person' : `${count} people`;
}

/** '1 shift' / '4 shifts'. */
export function formatShiftCount(count: number): string {
  return count === 1 ? '1 shift' : `${count} shifts`;
}

/**
 * '28.5' / '28.0' / '0.0' — payable hours as a decimal (CLAUDE.md ruling
 * 2026-09-22: decimal hours, never '28h 30m'). Every time sits on a 30-minute
 * increment, so the fraction is always .0 or .5, and it is always shown, so
 * whole and half hours line up in a column the way a payroll sheet does.
 * Rounded to two places first as a guard against float drift from repeated
 * addition.
 */
export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  // Avoid '-0.0' for a zero that arrived as a negative zero.
  return (rounded === 0 ? 0 : rounded).toFixed(1);
}

/** '28.5 hours' / '1.0 hour' — spoken form, for accessibility labels. */
export function formatHoursLabel(hours: number): string {
  const text = formatHours(hours);
  return `${text} ${text === '1.0' ? 'hour' : 'hours'}`;
}
