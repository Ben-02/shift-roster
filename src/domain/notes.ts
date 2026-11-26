/**
 * Shift notes and day notes (M5.6, CLAUDE.md ruling 2026-09-26). Pure — no I/O.
 *
 * A shift note lives on its assignment (`assignments.notes`) — a role like
 * "cashier", or any short instruction for that one person on that one
 * service. The chip shows only a 📝 marker, so its length costs no grid space.
 *
 * A day note is one per branch per date (`day_notes`) — something everyone
 * working that day needs to know. It is drawn in full on the day card, so its
 * cap is what keeps the card from sprawling: 140 characters is about three
 * lines on a phone, with nothing to expand.
 *
 * Both are single paragraphs: line breaks and runs of spaces collapse to one
 * space, so what is saved is exactly what the card or sheet shows. The server
 * checks the same caps (migration 0013).
 */

export const MAX_SHIFT_NOTE_LENGTH = 60;
export const MAX_DAY_NOTE_LENGTH = 140;

/** Trim and collapse whitespace; blank becomes null (no note). */
function normalizeNote(raw: string | null | undefined): string | null {
  const note = (raw ?? '').trim().replace(/\s+/g, ' ');
  return note.length > 0 ? note : null;
}

export function normalizeShiftNote(raw: string | null | undefined): string | null {
  return normalizeNote(raw);
}

export function normalizeDayNote(raw: string | null | undefined): string | null {
  return normalizeNote(raw);
}

/** Blank is valid — it clears the note. Only an over-long note is not. */
export function isValidShiftNote(raw: string | null | undefined): boolean {
  return (normalizeShiftNote(raw)?.length ?? 0) <= MAX_SHIFT_NOTE_LENGTH;
}

export function isValidDayNote(raw: string | null | undefined): boolean {
  return (normalizeDayNote(raw)?.length ?? 0) <= MAX_DAY_NOTE_LENGTH;
}

/** True when a note field's text would save something different from `saved`. */
export function noteChanged(
  raw: string | null | undefined,
  saved: string | null | undefined,
): boolean {
  return normalizeNote(raw) !== normalizeNote(saved);
}
