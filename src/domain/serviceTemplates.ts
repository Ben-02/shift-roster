import type { ClockTime, ISODate, Service } from './types';
import { isWeekend } from './week';

/**
 * Static service time templates (CLAUDE.md / BUILD_PLAN). Kept as constants,
 * not a table.
 *
 *   lunch   Tue–Fri  10:00–14:30   (weekday)
 *   lunch   Sat–Sun  10:00–15:00   (weekend)
 *   dinner  all      17:00–20:30
 *
 * Monday is closed by default but may be explicitly opened; when it is, it
 * follows the weekday pattern (10:00–14:30 lunch), matching the Mon–Fri
 * weekday / Sat–Sun weekend split.
 */
export interface ServiceTemplate {
  start: ClockTime;
  end: ClockTime;
}

const DINNER: ServiceTemplate = { start: '17:00', end: '20:30' };
const LUNCH_WEEKDAY: ServiceTemplate = { start: '10:00', end: '14:30' };
const LUNCH_WEEKEND: ServiceTemplate = { start: '10:00', end: '15:00' };

/** Default start/end times for a service on a given date. */
export function serviceTemplate(
  service: Service,
  date: ISODate,
): ServiceTemplate {
  if (service === 'dinner') return { ...DINNER };
  return { ...(isWeekend(date) ? LUNCH_WEEKEND : LUNCH_WEEKDAY) };
}
