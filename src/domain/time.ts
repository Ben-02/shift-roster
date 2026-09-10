import type { ClockTime } from './types';

/** Times snap to 30-minute increments everywhere (CLAUDE.md domain rule). */
export const SLOT_MINUTES = 30;

const TIME_RE = /^(\d{2}):(\d{2})$/;

/** Parse 'HH:MM' to minutes since midnight. Throws on malformed input. */
export function parseTime(time: ClockTime): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Invalid time (expected HH:MM): ${time}`);
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) {
    throw new Error(`Time out of range: ${time}`);
  }
  return hours * 60 + minutes;
}

/** Format minutes-since-midnight back to 'HH:MM'. */
export function formatTime(minutesSinceMidnight: number): ClockTime {
  if (
    !Number.isInteger(minutesSinceMidnight) ||
    minutesSinceMidnight < 0 ||
    minutesSinceMidnight > 23 * 60 + 59
  ) {
    throw new Error(`Minutes out of range: ${minutesSinceMidnight}`);
  }
  const hours = Math.floor(minutesSinceMidnight / 60);
  const minutes = minutesSinceMidnight % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** True when a time lands exactly on a 30-minute slot boundary. */
export function isOnSlot(time: ClockTime): boolean {
  return parseTime(time) % SLOT_MINUTES === 0;
}

/** Snap a time to the nearest 30-minute slot (ties round up). */
export function snapToSlot(time: ClockTime): ClockTime {
  const snapped = Math.round(parseTime(time) / SLOT_MINUTES) * SLOT_MINUTES;
  // Never roll past the end of the day.
  return formatTime(Math.min(snapped, 23 * 60 + 30));
}

/**
 * Duration between two times, in minutes. End must be strictly after start —
 * there are no overnight services in this domain.
 */
export function durationMinutes(start: ClockTime, end: ClockTime): number {
  const startMin = parseTime(start);
  const endMin = parseTime(end);
  if (endMin <= startMin) {
    throw new Error(`End time ${end} must be after start time ${start}`);
  }
  return endMin - startMin;
}

/**
 * Move a time by whole 30-minute slots (negative moves earlier). Clamped to
 * the day — the time editor steps with these, so it must never wrap past
 * midnight into a nonsense shift.
 */
export function addSlots(time: ClockTime, slots: number): ClockTime {
  const minutes = parseTime(time) + slots * SLOT_MINUTES;
  return formatTime(Math.min(Math.max(minutes, 0), 23 * 60 + SLOT_MINUTES));
}
