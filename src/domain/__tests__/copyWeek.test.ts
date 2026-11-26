import { copyWeekPlan, isEmptyPlan } from '../copyWeek';
import type { Assignment, DayOverride, Employee } from '../types';

const RIVERSIDE = 'branch-riverside';
const HILLSIDE = 'branch-hillside';

// Source week: Mon 2026-09-07 … Sun 2026-09-13.
// Target week: Mon 2026-09-14 … Sun 2026-09-20.
const SOURCE = '2026-09-07';
const TARGET = '2026-09-14';

function emp(
  id: string,
  name: string,
  department: Employee['department'],
  active = true,
  branchIds = [RIVERSIDE],
): Employee {
  return { id, name, department, active, branchIds, hasShifts: true };
}

const staff: Employee[] = [
  emp('e-ben', 'Ben', 'FOH'),
  emp('e-mei', 'Mei', 'FOH'),
  emp('e-ken', 'Kenji', 'BOH'),
  emp('e-zar', 'Zara', 'FOH', false),
  // Hillside only — covered at Riverside last week, not on Riverside's staff list.
  emp('e-lin', 'Lin', 'FOH', true, [HILLSIDE]),
  emp('e-ivy', 'Ivy', 'BOH', true, [HILLSIDE]),
  // Deactivated AND not at Riverside: reported as deactivated, once.
  emp('e-old', 'Oda', 'FOH', false, [HILLSIDE]),
];

function mk(partial: Partial<Assignment> & Pick<Assignment, 'id'>): Assignment {
  return {
    branchId: RIVERSIDE,
    employeeId: 'e-ben',
    date: '2026-09-08', // Tue of the source week
    service: 'lunch',
    department: 'FOH',
    startTime: '10:00',
    endTime: '14:30',
    ...partial,
  };
}

function plan(
  sourceAssignments: Assignment[],
  targetAssignments: Assignment[] = [],
  targetOverrides: DayOverride[] = [],
) {
  return copyWeekPlan({
    branchId: RIVERSIDE,
    sourceWeekStart: SOURCE,
    targetWeekStart: TARGET,
    sourceAssignments,
    targetAssignments,
    targetOverrides,
    employees: staff,
  });
}

describe('copyWeekPlan — the happy path', () => {
  it('lands every row on the same weekday of the target week', () => {
    const result = plan([
      mk({ id: 'a1', date: '2026-09-08' }), // Tue
      mk({ id: 'a2', date: '2026-09-13', service: 'dinner', startTime: '17:00', endTime: '20:30' }), // Sun
    ]);
    expect(result.rows.map((r) => r.date)).toEqual([
      '2026-09-15', // Tue
      '2026-09-20', // Sun
    ]);
    expect(result.sourceCount).toBe(2);
    expect(isEmptyPlan(result)).toBe(false);
  });

  it('carries hand-edited times verbatim', () => {
    const result = plan([mk({ id: 'a1', startTime: '11:30', endTime: '14:00' })]);
    expect(result.rows[0]).toEqual({
      branchId: RIVERSIDE,
      employeeId: 'e-ben',
      date: '2026-09-15',
      service: 'lunch',
      department: 'FOH',
      startTime: '11:30',
      endTime: '14:00',
    });
  });

  it('never carries a shift note (ruling 2026-09-26)', () => {
    const result = plan([
      mk({ id: 'a1', notes: 'cashier' }),
      mk({ id: 'a2', employeeId: 'e-mei', notes: 'barista' }),
    ]);
    expect(result.rows).toHaveLength(2);
    for (const row of result.rows) {
      expect(row).not.toHaveProperty('notes');
    }
  });

  it('takes the employee’s CURRENT default department, not last week’s row', () => {
    // Last week's row says BOH (an old override, or a default since changed);
    // Ben's default is FOH, so the new row is FOH.
    const result = plan([mk({ id: 'a1', department: 'BOH' })]);
    expect(result.rows[0].department).toBe('FOH');

    const ken = plan([mk({ id: 'a2', employeeId: 'e-ken', department: 'FOH' })]);
    expect(ken.rows[0].department).toBe('BOH');
  });

  it('orders rows Mon→Sun, lunch before dinner', () => {
    const result = plan([
      mk({ id: 'a1', date: '2026-09-12', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'a2', date: '2026-09-08', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'a3', date: '2026-09-08', service: 'lunch' }),
    ]);
    expect(result.rows.map((r) => `${r.date} ${r.service}`)).toEqual([
      '2026-09-15 lunch',
      '2026-09-15 dinner',
      '2026-09-19 dinner',
    ]);
  });

  it('ignores rows from another branch or another week', () => {
    const result = plan([
      mk({ id: 'a1', branchId: HILLSIDE }),
      mk({ id: 'a2', date: '2026-09-01' }), // the week before the source
      mk({ id: 'a3' }),
    ]);
    expect(result.sourceCount).toBe(1);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].branchId).toBe(RIVERSIDE);
  });
});

describe('copyWeekPlan — it is a merge, never a replace', () => {
  it('never emits anything but inserts, leaving existing rows untouched', () => {
    const existing = mk({ id: 'x1', date: '2026-09-15', startTime: '12:00' });
    const result = plan([mk({ id: 'a1' })], [existing]);
    // Same person/date/service already there: skipped, not overwritten.
    expect(result.rows).toHaveLength(0);
    expect(result.skippedDuplicate).toBe(1);
    expect(isEmptyPlan(result)).toBe(true);
  });

  it('adds around existing rows rather than replacing the week', () => {
    const result = plan(
      [mk({ id: 'a1', employeeId: 'e-ben' }), mk({ id: 'a2', employeeId: 'e-mei' })],
      [mk({ id: 'x1', employeeId: 'e-ben', date: '2026-09-15' })],
    );
    expect(result.rows.map((r) => r.employeeId)).toEqual(['e-mei']);
    expect(result.skippedDuplicate).toBe(1);
  });

  it('treats the same service at the other branch as no duplicate', () => {
    const result = plan(
      [mk({ id: 'a1' })],
      [mk({ id: 'x1', date: '2026-09-15', branchId: HILLSIDE })],
    );
    expect(result.rows).toHaveLength(1);
    expect(result.skippedDuplicate).toBe(0);
  });

  it('does not duplicate within the plan itself', () => {
    const result = plan([mk({ id: 'a1' }), mk({ id: 'a2' })]);
    expect(result.rows).toHaveLength(1);
    expect(result.skippedDuplicate).toBe(1);
  });
});

describe('copyWeekPlan — skips', () => {
  it('skips days closed in the TARGET week and names them', () => {
    const result = plan(
      [
        mk({ id: 'a1', date: '2026-09-08' }), // Tue
        mk({ id: 'a2', date: '2026-09-09' }), // Wed
      ],
      [],
      [{ branchId: RIVERSIDE, date: '2026-09-15', isOpen: false }], // target Tue closed
    );
    expect(result.rows.map((r) => r.date)).toEqual(['2026-09-16']);
    expect(result.skippedClosed).toBe(1);
    expect(result.closedDates).toEqual(['2026-09-15']);
  });

  it('skips Monday by default but copies it when the target Monday is open', () => {
    const monday = mk({ id: 'a1', date: '2026-09-07' });
    const closed = plan([monday]);
    expect(closed.rows).toHaveLength(0);
    expect(closed.skippedClosed).toBe(1);
    expect(closed.closedDates).toEqual(['2026-09-14']);

    const opened = plan([monday], [], [
      { branchId: RIVERSIDE, date: '2026-09-14', isOpen: true },
    ]);
    expect(opened.rows.map((r) => r.date)).toEqual(['2026-09-14']);
  });

  it('ignores the SOURCE week’s day state — only the target week governs', () => {
    // Source Tuesday was closed, but the row exists; target Tuesday is open,
    // so it copies. The source week's overrides are never even passed in.
    const result = plan([mk({ id: 'a1', date: '2026-09-08' })]);
    expect(result.rows).toHaveLength(1);
  });

  it('ignores another branch’s day overrides', () => {
    const result = plan([mk({ id: 'a1' })], [], [
      { branchId: HILLSIDE, date: '2026-09-15', isOpen: false },
    ]);
    expect(result.rows).toHaveLength(1);
    expect(result.skippedClosed).toBe(0);
  });

  it('skips staff deactivated since, and names them once', () => {
    const result = plan([
      mk({ id: 'a1', employeeId: 'e-zar' }),
      mk({ id: 'a2', employeeId: 'e-zar', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'a3', employeeId: 'e-ben' }),
    ]);
    expect(result.rows.map((r) => r.employeeId)).toEqual(['e-ben']);
    expect(result.skippedInactive).toBe(2);
    expect(result.inactiveNames).toEqual(['Zara']);
  });

  it('skips staff that no longer exist at all', () => {
    const result = plan([mk({ id: 'a1', employeeId: 'e-gone' })]);
    expect(result.rows).toHaveLength(0);
    expect(result.skippedInactive).toBe(1);
    expect(result.inactiveNames).toEqual(['Unknown staff']);
  });

  it('skips staff not on this branch’s list — cover shifts included — and names them', () => {
    const result = plan([
      mk({ id: 'a1', employeeId: 'e-lin' }),
      mk({ id: 'a2', employeeId: 'e-lin', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
      mk({ id: 'a3', employeeId: 'e-ivy' }),
      mk({ id: 'a4', employeeId: 'e-ben' }),
    ]);
    expect(result.rows.map((r) => r.employeeId)).toEqual(['e-ben']);
    expect(result.skippedNotMember).toBe(3);
    expect(result.notMemberNames).toEqual(['Ivy', 'Lin']);
    expect(result.skippedInactive).toBe(0);
  });

  it('copies a member of both branches', () => {
    const both = [...staff, emp('e-dua', 'Dua', 'FOH', true, [HILLSIDE, RIVERSIDE])];
    const result = copyWeekPlan({
      branchId: RIVERSIDE,
      sourceWeekStart: SOURCE,
      targetWeekStart: TARGET,
      sourceAssignments: [mk({ id: 'a1', employeeId: 'e-dua' })],
      targetAssignments: [],
      targetOverrides: [],
      employees: both,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.skippedNotMember).toBe(0);
  });

  it('reports someone deactivated AND off the list as deactivated only', () => {
    const result = plan([mk({ id: 'a1', employeeId: 'e-old' })]);
    expect(result.skippedInactive).toBe(1);
    expect(result.inactiveNames).toEqual(['Oda']);
    expect(result.skippedNotMember).toBe(0);
    expect(result.notMemberNames).toEqual([]);
  });

  it('reports every skip reason together for the summary sheet', () => {
    const result = plan(
      [
        mk({ id: 'a1', date: '2026-09-07' }), // target Monday: closed
        mk({ id: 'a2', employeeId: 'e-zar' }), // deactivated
        mk({ id: 'a3', employeeId: 'e-ben' }), // duplicate of existing
        mk({ id: 'a4', employeeId: 'e-mei' }), // copies
        mk({ id: 'a5', employeeId: 'e-lin' }), // not on Riverside's list
      ],
      [mk({ id: 'x1', employeeId: 'e-ben', date: '2026-09-15' })],
    );
    expect(result.sourceCount).toBe(5);
    expect(result.rows).toHaveLength(1);
    expect(result.skippedClosed).toBe(1);
    expect(result.skippedInactive).toBe(1);
    expect(result.skippedNotMember).toBe(1);
    expect(result.skippedDuplicate).toBe(1);
  });
});

describe('copyWeekPlan — week identity', () => {
  it('accepts any date in the source or target week, not just the Monday', () => {
    const result = copyWeekPlan({
      branchId: RIVERSIDE,
      sourceWeekStart: '2026-09-13', // the Sunday
      targetWeekStart: '2026-09-17', // the Thursday
      sourceAssignments: [mk({ id: 'a1', date: '2026-09-08' })],
      targetAssignments: [],
      targetOverrides: [],
      employees: staff,
    });
    expect(result.rows.map((r) => r.date)).toEqual(['2026-09-15']);
  });
});
