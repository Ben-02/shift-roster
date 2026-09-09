import {
  countServiceStaff,
  isServiceUnderstaffed,
  isUnderstaffed,
  MIN_STAFF_PER_SERVICE,
} from '../staffing';
import type { Assignment } from '../types';

function mk(partial: Partial<Assignment> & Pick<Assignment, 'id'>): Assignment {
  return {
    branchId: 'riverside',
    employeeId: 'e1',
    date: '2026-09-08',
    service: 'lunch',
    department: 'FOH',
    startTime: '10:00',
    endTime: '14:30',
    ...partial,
  };
}

describe('isUnderstaffed', () => {
  it('flags fewer than 2 people', () => {
    expect(MIN_STAFF_PER_SERVICE).toBe(2);
    expect(isUnderstaffed(0)).toBe(true);
    expect(isUnderstaffed(1)).toBe(true);
    expect(isUnderstaffed(2)).toBe(false);
    expect(isUnderstaffed(3)).toBe(false);
  });
});

describe('countServiceStaff', () => {
  it('counts FOH + BOH together for one branch/date/service', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'e1', department: 'FOH' }),
      mk({ id: '2', employeeId: 'e2', department: 'BOH' }),
    ];
    expect(countServiceStaff(assignments, 'riverside', '2026-09-08', 'lunch')).toBe(2);
  });

  it('counts distinct employees only', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'e1' }),
      mk({ id: '2', employeeId: 'e1' }), // duplicate person on same service
    ];
    expect(countServiceStaff(assignments, 'riverside', '2026-09-08', 'lunch')).toBe(1);
  });

  it('ignores other branches, dates and services', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'e1' }),
      mk({ id: '2', employeeId: 'e2', branchId: 'hillside' }),
      mk({ id: '3', employeeId: 'e3', date: '2026-09-09' }),
      mk({ id: '4', employeeId: 'e4', service: 'dinner' }),
    ];
    expect(countServiceStaff(assignments, 'riverside', '2026-09-08', 'lunch')).toBe(1);
  });
});

describe('isServiceUnderstaffed', () => {
  it('is true with one person, false with two', () => {
    const one = [mk({ id: '1', employeeId: 'e1' })];
    const two = [mk({ id: '1', employeeId: 'e1' }), mk({ id: '2', employeeId: 'e2' })];
    expect(isServiceUnderstaffed(one, 'riverside', '2026-09-08', 'lunch')).toBe(true);
    expect(isServiceUnderstaffed(two, 'riverside', '2026-09-08', 'lunch')).toBe(false);
  });
});
