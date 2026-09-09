import { assignmentHours, weeklyHoursByEmployee } from '../hours';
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

describe('assignmentHours', () => {
  it('returns fractional hours from the time pair', () => {
    expect(assignmentHours(mk({ id: 'a', startTime: '10:00', endTime: '14:30' }))).toBe(4.5);
    expect(assignmentHours(mk({ id: 'b', startTime: '17:00', endTime: '20:30' }))).toBe(3.5);
  });
});

describe('weeklyHoursByEmployee', () => {
  const weekMon = '2026-09-07'; // week Mon 09-07 … Sun 09-13

  it('sums an employee’s lunch + dinner across the week', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'e1', date: '2026-09-08', service: 'lunch', startTime: '10:00', endTime: '14:30' }),
      mk({ id: '2', employeeId: 'e1', date: '2026-09-08', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: '3', employeeId: 'e1', date: '2026-09-13', service: 'lunch', startTime: '10:00', endTime: '15:00' }),
    ];
    const result = weeklyHoursByEmployee(assignments, 'riverside', weekMon);
    expect(result).toHaveLength(1);
    expect(result[0].employeeId).toBe('e1');
    expect(result[0].totalHours).toBe(4.5 + 3.5 + 5);
    expect(result[0].assignments).toHaveLength(3);
  });

  it('never combines across branches (per-branch totals only)', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'e1', branchId: 'riverside', startTime: '10:00', endTime: '14:30' }),
      mk({ id: '2', employeeId: 'e1', branchId: 'hillside', startTime: '10:00', endTime: '14:30' }),
    ];
    const riverside = weeklyHoursByEmployee(assignments, 'riverside', weekMon);
    const hillside = weeklyHoursByEmployee(assignments, 'hillside', weekMon);
    expect(riverside[0].totalHours).toBe(4.5);
    expect(hillside[0].totalHours).toBe(4.5);
    // The same employee appears independently in each branch report.
    expect(riverside[0].assignments).toHaveLength(1);
    expect(hillside[0].assignments).toHaveLength(1);
  });

  it('excludes assignments outside the pay week', () => {
    const assignments = [
      mk({ id: 'in', date: '2026-09-13' }), // Sun, in week
      mk({ id: 'out', date: '2026-09-14' }), // next Mon, out of week
    ];
    const result = weeklyHoursByEmployee(assignments, 'riverside', weekMon);
    expect(result[0].assignments.map((a) => a.id)).toEqual(['in']);
  });

  it('groups multiple employees and sorts by employeeId', () => {
    const assignments = [
      mk({ id: '1', employeeId: 'zoe' }),
      mk({ id: '2', employeeId: 'ada' }),
      mk({ id: '3', employeeId: 'ada' }),
    ];
    const result = weeklyHoursByEmployee(assignments, 'riverside', weekMon);
    expect(result.map((r) => r.employeeId)).toEqual(['ada', 'zoe']);
    expect(result[0].totalHours).toBe(9); // ada: two 4.5h lunches
  });

  it('returns empty when nothing matches', () => {
    expect(weeklyHoursByEmployee([], 'riverside', weekMon)).toEqual([]);
  });
});
