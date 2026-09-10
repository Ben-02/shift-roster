import {
  addSlots,
  durationMinutes,
  formatTime,
  isOnSlot,
  parseTime,
  snapToSlot,
} from '../time';

describe('parseTime / formatTime', () => {
  it('round-trips valid times', () => {
    expect(parseTime('00:00')).toBe(0);
    expect(parseTime('10:00')).toBe(600);
    expect(parseTime('14:30')).toBe(870);
    expect(parseTime('23:30')).toBe(1410);
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(600)).toBe('10:00');
    expect(formatTime(870)).toBe('14:30');
  });

  it('rejects malformed or out-of-range times', () => {
    expect(() => parseTime('9:00')).toThrow();
    expect(() => parseTime('24:00')).toThrow();
    expect(() => parseTime('10:60')).toThrow();
    expect(() => parseTime('abc')).toThrow();
    expect(() => formatTime(-1)).toThrow();
    expect(() => formatTime(24 * 60)).toThrow();
  });
});

describe('30-minute slots', () => {
  it('detects on-slot times', () => {
    expect(isOnSlot('10:00')).toBe(true);
    expect(isOnSlot('10:30')).toBe(true);
    expect(isOnSlot('10:15')).toBe(false);
    expect(isOnSlot('10:45')).toBe(false);
  });

  it('snaps to the nearest slot, ties rounding up', () => {
    expect(snapToSlot('10:00')).toBe('10:00');
    expect(snapToSlot('10:07')).toBe('10:00');
    expect(snapToSlot('10:15')).toBe('10:30'); // tie rounds up
    expect(snapToSlot('10:22')).toBe('10:30');
    expect(snapToSlot('10:44')).toBe('10:30');
    expect(snapToSlot('10:46')).toBe('11:00');
  });

  it('never snaps past the end of the day', () => {
    expect(snapToSlot('23:59')).toBe('23:30');
  });
});

describe('durationMinutes', () => {
  it('computes positive durations', () => {
    expect(durationMinutes('10:00', '14:30')).toBe(270);
    expect(durationMinutes('17:00', '20:30')).toBe(210);
  });

  it('rejects zero or negative durations (no overnight services)', () => {
    expect(() => durationMinutes('14:30', '14:30')).toThrow();
    expect(() => durationMinutes('20:30', '17:00')).toThrow();
  });
});

describe('addSlots (the 30-minute time stepper)', () => {
  it('steps forward and back in half hours', () => {
    expect(addSlots('10:00', 1)).toBe('10:30');
    expect(addSlots('10:00', -1)).toBe('09:30');
    expect(addSlots('14:30', 5)).toBe('17:00');
    expect(addSlots('10:00', 0)).toBe('10:00');
  });

  it('clamps at the ends of the day instead of wrapping', () => {
    expect(addSlots('00:30', -1)).toBe('00:00');
    expect(addSlots('00:00', -1)).toBe('00:00');
    expect(addSlots('23:00', 1)).toBe('23:30');
    expect(addSlots('23:30', 1)).toBe('23:30');
  });
});
