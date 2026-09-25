import {
  isValidDayNote,
  isValidShiftNote,
  MAX_DAY_NOTE_LENGTH,
  MAX_SHIFT_NOTE_LENGTH,
  normalizeDayNote,
  normalizeShiftNote,
  noteChanged,
} from '../notes';

describe('note caps', () => {
  it('allows 60 characters on a shift and 140 on a day', () => {
    expect(MAX_SHIFT_NOTE_LENGTH).toBe(60);
    expect(MAX_DAY_NOTE_LENGTH).toBe(140);
  });
});

describe('normalizeShiftNote / normalizeDayNote', () => {
  it.each([normalizeShiftNote, normalizeDayNote])(
    'trims and collapses whitespace, including line breaks',
    (normalize) => {
      expect(normalize('  cashier  ')).toBe('cashier');
      expect(normalize('catering\n order   at\t12')).toBe('catering order at 12');
    },
  );

  it.each([normalizeShiftNote, normalizeDayNote])(
    'turns blank into null — no note, never an empty one',
    (normalize) => {
      expect(normalize('')).toBeNull();
      expect(normalize('   \n ')).toBeNull();
      expect(normalize(null)).toBeNull();
      expect(normalize(undefined)).toBeNull();
    },
  );
});

describe('isValidShiftNote', () => {
  it('accepts blank (clears the note) and up to 60 characters', () => {
    expect(isValidShiftNote('')).toBe(true);
    expect(isValidShiftNote(null)).toBe(true);
    expect(isValidShiftNote('x'.repeat(60))).toBe(true);
  });

  it('rejects 61 characters', () => {
    expect(isValidShiftNote('x'.repeat(61))).toBe(false);
  });

  it('measures the normalized text, not the raw input', () => {
    expect(isValidShiftNote(`  ${'x'.repeat(60)}  `)).toBe(true);
  });
});

describe('isValidDayNote', () => {
  it('accepts up to 140 characters and rejects 141', () => {
    expect(isValidDayNote('x'.repeat(140))).toBe(true);
    expect(isValidDayNote('x'.repeat(141))).toBe(false);
    expect(isValidDayNote('')).toBe(true);
  });
});

describe('noteChanged', () => {
  it('ignores differences that normalize away', () => {
    expect(noteChanged(' cashier ', 'cashier')).toBe(false);
    expect(noteChanged('', null)).toBe(false);
    expect(noteChanged('   ', undefined)).toBe(false);
  });

  it('sees a real edit, an addition and a clear', () => {
    expect(noteChanged('barista', 'cashier')).toBe(true);
    expect(noteChanged('runner', null)).toBe(true);
    expect(noteChanged('', 'runner')).toBe(true);
  });
});
