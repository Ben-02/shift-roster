import {
  formatDayAndDate,
  formatDayHeading,
  formatPeopleCount,
  formatShiftCount,
  formatShortDate,
  formatTimeRange,
  formatWeekRange,
  weekdayLabel,
} from '../format';

describe('day labels', () => {
  it('labels weekdays in pay-week terms', () => {
    expect(weekdayLabel('2026-09-14')).toBe('Mon');
    expect(weekdayLabel('2026-09-20')).toBe('Sun');
  });

  it('formats the day-card heading', () => {
    expect(formatDayHeading('2026-09-15')).toBe('TUE 15 SEP');
    // No zero padding — '5 Sep', not '05 Sep'.
    expect(formatDayHeading('2026-09-05')).toBe('SAT 5 SEP');
  });

  it('formats compact dates', () => {
    expect(formatShortDate('2026-09-15')).toBe('15 Sep');
    expect(formatShortDate('2026-01-01')).toBe('1 Jan');
    expect(formatShortDate('2026-12-31')).toBe('31 Dec');
    expect(formatDayAndDate('2026-09-15')).toBe('Tue 15 Sep');
  });
});

describe('formatWeekRange', () => {
  it('names the month once when the week sits inside one month', () => {
    expect(formatWeekRange('2026-09-14')).toBe('Mon 14 – Sun 20 Sep');
  });

  it('names both months when the week straddles them', () => {
    expect(formatWeekRange('2026-09-28')).toBe('Mon 28 Sep – Sun 4 Oct');
  });

  it('accepts any date in the week, not just the Monday', () => {
    expect(formatWeekRange('2026-09-20')).toBe('Mon 14 – Sun 20 Sep');
  });

  it('handles a week crossing the new year', () => {
    expect(formatWeekRange('2026-12-28')).toBe('Mon 28 Dec – Sun 3 Jan');
  });
});

describe('counts and time ranges', () => {
  it('formats a time range for a chip', () => {
    expect(formatTimeRange('10:00', '14:30')).toBe('10:00–14:30');
  });

  it('singularises counts', () => {
    expect(formatPeopleCount(0)).toBe('Empty');
    expect(formatPeopleCount(1)).toBe('1 person');
    expect(formatPeopleCount(3)).toBe('3 people');
    expect(formatShiftCount(1)).toBe('1 shift');
    expect(formatShiftCount(34)).toBe('34 shifts');
  });
});
