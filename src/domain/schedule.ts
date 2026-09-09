import type { ISODate } from './types';
import { isMonday } from './week';

/**
 * Day open/closed resolution. Default rule: Monday closed, Tue–Sun open.
 * A day_overrides row (if present) wins over the default.
 */

/** Whether a day trades by default (no override present). */
export function isOpenByDefault(date: ISODate): boolean {
  return !isMonday(date);
}

/**
 * Resolve whether a day is open. `override` is the `is_open` value from a
 * day_overrides row, or undefined/null when no override exists.
 */
export function isDayOpen(
  date: ISODate,
  override?: boolean | null,
): boolean {
  return override ?? isOpenByDefault(date);
}
