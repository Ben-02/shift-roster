import {
  addDays,
  addWeeks,
  hasWeekEnded,
  isInWeek,
  isMonday,
  isSameWeek,
  isWeekend,
  weekDays,
  weekEnd,
  weekStart,
  weekdayIndex,
} from '../week';

describe('weekdayIndex (Monday = 0 … Sunday = 6)', () => {
  it('indexes each day of the anchor week', () => {
    expect(weekdayIndex('2026-09-07')).toBe(0); // Mon
    expect(weekdayIndex('2026-09-08')).toBe(1); // Tue
    expect(weekdayIndex('2026-09-12')).toBe(5); // Sat
    expect(weekdayIndex('2026-09-13')).toBe(6); // Sun
  });
});

describe('isMonday / isWeekend', () => {
  it('classifies days', () => {
    expect(isMonday('2026-09-07')).toBe(true);
    expect(isMonday('2026-09-08')).toBe(false);
    expect(isWeekend('2026-09-12')).toBe(true); // Sat
    expect(isWeekend('2026-09-13')).toBe(true); // Sun
    expect(isWeekend('2026-09-11')).toBe(false); // Fri
    expect(isWeekend('2026-09-07')).toBe(false); // Mon
  });
});

describe('weekStart (Monday that starts the Mon–Sun pay week)', () => {
  it('maps a Monday to itself', () => {
    expect(weekStart('2026-09-07')).toBe('2026-09-07');
    expect(weekStart('2026-09-14')).toBe('2026-09-14');
  });

  it('maps mid-week and Sunday back to that Monday', () => {
    expect(weekStart('2026-09-10')).toBe('2026-09-07'); // Thu
    expect(weekStart('2026-09-13')).toBe('2026-09-07'); // Sun
  });

  it('handles year boundaries', () => {
    // Thu 2026-01-01 belongs to the week starting Mon 2025-12-29.
    expect(weekStart('2026-01-01')).toBe('2025-12-29');
    // Sun 2027-01-03 belongs to the week starting Mon 2026-12-28.
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
  });

  it('handles leap day', () => {
    expect(weekStart('2024-02-29')).toBe('2024-02-26'); // Thu -> Mon
  });
});

describe('addDays / addWeeks', () => {
  it('adds and subtracts days across month boundaries', () => {
    expect(addDays('2026-09-07', 7)).toBe('2026-09-14');
    expect(addDays('2026-09-07', -1)).toBe('2026-09-06');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29'); // leap
  });

  it('shifts whole pay weeks, normalizing to the Monday', () => {
    expect(addWeeks('2026-09-07', 1)).toBe('2026-09-14');
    expect(addWeeks('2026-09-07', -1)).toBe('2026-08-31');
    // Non-Monday input is normalized to its week-start first.
    expect(addWeeks('2026-09-10', 1)).toBe('2026-09-14');
  });
});

describe('weekDays', () => {
  it('returns 7 dates Monday → Sunday', () => {
    expect(weekDays('2026-09-10')).toEqual([
      '2026-09-07',
      '2026-09-08',
      '2026-09-09',
      '2026-09-10',
      '2026-09-11',
      '2026-09-12',
      '2026-09-13',
    ]);
  });

  it('crosses a year boundary correctly', () => {
    expect(weekDays('2026-01-01')).toEqual([
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
  });
});

describe('isSameWeek / isInWeek', () => {
  it('groups dates by pay week', () => {
    expect(isSameWeek('2026-09-07', '2026-09-13')).toBe(true);
    expect(isSameWeek('2026-09-13', '2026-09-14')).toBe(false);
    expect(isInWeek('2026-09-10', '2026-09-07')).toBe(true);
    // isInWeek normalizes the week key, so any in-week date works as the key.
    expect(isInWeek('2026-09-10', '2026-09-13')).toBe(true);
    expect(isInWeek('2026-09-14', '2026-09-07')).toBe(false);
  });
});

describe('malformed input', () => {
  it('throws on non-ISO and impossible dates', () => {
    expect(() => weekStart('2026-9-7')).toThrow();
    expect(() => weekStart('not-a-date')).toThrow();
    expect(() => weekStart('2026-02-31')).toThrow();
    expect(() => weekStart('2026-13-01')).toThrow();
  });
});

describe('weekEnd / hasWeekEnded', () => {
  it('ends the pay week on the Sunday six days after its Monday', () => {
    expect(weekEnd('2026-09-14')).toBe('2026-09-20');
    // Any date in the week gives the same Sunday.
    expect(weekEnd('2026-09-17')).toBe('2026-09-20');
    expect(weekEnd('2026-09-20')).toBe('2026-09-20');
  });

  it('counts Sunday itself as reached — finalizing happens Sunday night', () => {
    expect(hasWeekEnded('2026-09-14', '2026-09-20')).toBe(true);
  });

  it('is false while the week is still running', () => {
    expect(hasWeekEnded('2026-09-14', '2026-09-19')).toBe(false);
    expect(hasWeekEnded('2026-09-14', '2026-09-14')).toBe(false);
    // A future week has plainly not ended.
    expect(hasWeekEnded('2026-09-21', '2026-09-19')).toBe(false);
  });

  it('is true for any week already past', () => {
    expect(hasWeekEnded('2026-09-07', '2026-09-16')).toBe(true);
  });
});
