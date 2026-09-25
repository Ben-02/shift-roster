import { buildHoursReport } from '../hoursReport';
import type { Assignment, Employee } from '../types';

// Week Mon 2026-09-14 … Sun 2026-09-20.
const weekMon = '2026-09-14';

function mk(partial: Partial<Assignment> & Pick<Assignment, 'id'>): Assignment {
  return {
    branchId: 'riverside',
    employeeId: 'amy',
    date: '2026-09-15', // Tue
    service: 'lunch',
    department: 'FOH',
    startTime: '10:00',
    endTime: '14:30',
    ...partial,
  };
}

function emp(partial: Partial<Employee> & Pick<Employee, 'id' | 'name'>): Employee {
  return { department: 'FOH', active: true, branchIds: [], hasShifts: true, ...partial };
}

const amy = emp({ id: 'amy', name: 'Amy Lee' });
const bo = emp({ id: 'bo', name: 'Bo Chen', department: 'BOH' });

function build(assignments: Assignment[], employees: Employee[] = [amy, bo]) {
  return buildHoursReport({
    branchId: 'riverside',
    weekStartMonday: weekMon,
    assignments,
    employees,
  });
}

describe('buildHoursReport', () => {
  it('totals an employee’s week and counts their shifts', () => {
    const report = build([
      mk({ id: '1', date: '2026-09-15', service: 'lunch' }), // 4.5
      mk({ id: '2', date: '2026-09-15', service: 'dinner', startTime: '17:00', endTime: '20:30' }), // 3.5
      mk({ id: '3', date: '2026-09-19', service: 'lunch', endTime: '15:00' }), // Sat, 5
    ]);

    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].employeeName).toBe('Amy Lee');
    expect(report.rows[0].totalHours).toBe(13);
    expect(report.rows[0].shiftCount).toBe(3);
    expect(report.totalHours).toBe(13);
    expect(report.shiftCount).toBe(3);
    expect(report.staffCount).toBe(1);
  });

  it('never combines branches — each branch reports the same person separately', () => {
    const assignments = [
      mk({ id: '1', branchId: 'riverside' }),
      mk({ id: '2', branchId: 'hillside', date: '2026-09-16' }),
    ];
    const riverside = build(assignments);
    const hillside = buildHoursReport({
      branchId: 'hillside',
      weekStartMonday: weekMon,
      assignments,
      employees: [amy],
    });

    expect(riverside.totalHours).toBe(4.5);
    expect(hillside.totalHours).toBe(4.5);
    expect(riverside.rows[0].lines.map((l) => l.assignmentId)).toEqual(['1']);
    expect(hillside.rows[0].lines.map((l) => l.assignmentId)).toEqual(['2']);
  });

  it('ignores shifts dated outside the pay week', () => {
    const report = build([
      mk({ id: 'sun', date: '2026-09-20' }), // Sun, last day in week
      mk({ id: 'mon', date: '2026-09-21' }), // next Monday
      mk({ id: 'before', date: '2026-09-13' }), // previous Sunday
    ]);
    expect(report.rows[0].lines.map((l) => l.assignmentId)).toEqual(['sun']);
    expect(report.shiftCount).toBe(1);
  });

  it('sorts rows by name, case-insensitively', () => {
    const report = build(
      [
        mk({ id: '1', employeeId: 'zed' }),
        mk({ id: '2', employeeId: 'amy' }),
        mk({ id: '3', employeeId: 'bo' }),
      ],
      [amy, bo, emp({ id: 'zed', name: 'ada zhang' })],
    );
    expect(report.rows.map((r) => r.employeeName)).toEqual([
      'ada zhang',
      'Amy Lee',
      'Bo Chen',
    ]);
  });

  it('sorts the breakdown chronologically, lunch before dinner', () => {
    const report = build([
      mk({ id: 'wed-dinner', date: '2026-09-16', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'tue-dinner', date: '2026-09-15', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'wed-lunch', date: '2026-09-16', service: 'lunch' }),
      mk({ id: 'tue-lunch', date: '2026-09-15', service: 'lunch' }),
    ]);
    expect(report.rows[0].lines.map((l) => l.assignmentId)).toEqual([
      'tue-lunch',
      'tue-dinner',
      'wed-lunch',
      'wed-dinner',
    ]);
  });

  it('labels each line with its date, service and payable hours', () => {
    const report = build([
      mk({ id: '1', date: '2026-09-15', service: 'lunch' }),
    ]);
    const line = report.rows[0].lines[0];
    expect(line.dateLabel).toBe('Tue 15 Sep');
    expect(line.serviceLabel).toBe('Lunch');
    expect(line.startTime).toBe('10:00');
    expect(line.endTime).toBe('14:30');
    expect(line.hours).toBe(4.5);
  });

  it('marks only the lines whose times deviate from the template', () => {
    const report = build([
      mk({ id: 'standard', date: '2026-09-15' }),
      mk({ id: 'edited', date: '2026-09-16', endTime: '14:00' }),
    ]);
    const [standard, edited] = report.rows[0].lines;
    expect(standard.hasCustomTimes).toBe(false);
    expect(edited.hasCustomTimes).toBe(true);
    expect(edited.hours).toBe(4);
  });

  it('names a line’s department only when it differs from the employee’s default', () => {
    const report = build([
      mk({ id: 'usual', date: '2026-09-15', department: 'FOH' }),
      mk({ id: 'covering', date: '2026-09-16', department: 'BOH' }),
    ]);
    const [usual, covering] = report.rows[0].lines;
    expect(usual.department).toBeNull();
    expect(covering.department).toBe('BOH');
  });

  it('still reports staff deactivated since they worked, flagged inactive', () => {
    const report = build(
      [mk({ id: '1', employeeId: 'gone' })],
      [emp({ id: 'gone', name: 'Pat Ng', active: false })],
    );
    expect(report.rows[0].employeeName).toBe('Pat Ng');
    expect(report.rows[0].inactive).toBe(true);
    expect(report.rows[0].totalHours).toBe(4.5);
  });

  it('omits employees with no shifts this week', () => {
    const report = build([mk({ id: '1', employeeId: 'amy' })]);
    expect(report.rows.map((r) => r.employeeId)).toEqual(['amy']);
  });

  it('falls back to a placeholder when the employee row is missing', () => {
    const report = build([mk({ id: '1', employeeId: 'ghost', department: 'BOH' })], []);
    expect(report.rows[0].employeeName).toBe('Unknown staff');
    expect(report.rows[0].department).toBe('BOH');
    expect(report.rows[0].inactive).toBe(false);
    // No default to compare against, so the line reads as their usual side.
    expect(report.rows[0].lines[0].department).toBeNull();
  });

  it('returns an empty, zeroed report for a week with nothing rostered', () => {
    const report = build([]);
    expect(report.rows).toEqual([]);
    expect(report.totalHours).toBe(0);
    expect(report.shiftCount).toBe(0);
    expect(report.staffCount).toBe(0);
  });

  it('carries the branch and week it was built for', () => {
    const report = build([]);
    expect(report.branchId).toBe('riverside');
    expect(report.weekStartMonday).toBe(weekMon);
  });
});
