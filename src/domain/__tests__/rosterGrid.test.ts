import {
  buildAssignPicker,
  buildWeekGrid,
  hasCustomTimes,
  isTempId,
  newAssignmentDraft,
  TEMP_ID_PREFIX,
  weekShiftCount,
  wholeDayDrafts,
} from '../rosterGrid';
import type { Assignment, DayNote, DayOverride, Employee } from '../types';

const RIVERSIDE = 'branch-riverside';
const HILLSIDE = 'branch-hillside';
const BRANCH_NAMES = { [RIVERSIDE]: 'Riverside', [HILLSIDE]: 'Hillside' };

// Week of Mon 2026-09-14 … Sun 2026-09-20.
const MONDAY = '2026-09-14';
const TUE = '2026-09-15';
const SAT = '2026-09-19';

function emp(
  id: string,
  name: string,
  department: Employee['department'],
  active = true,
  branchIds = [RIVERSIDE, HILLSIDE],
): Employee {
  return { id, name, department, active, branchIds, hasShifts: true };
}

const staff: Employee[] = [
  emp('e-ben', 'Ben', 'FOH'),
  emp('e-mei', 'Mei', 'FOH'),
  emp('e-amy', 'Amy', 'FOH'),
  emp('e-ken', 'Kenji', 'BOH'),
  emp('e-old', 'Zara', 'FOH', false),
];

function mk(partial: Partial<Assignment> & Pick<Assignment, 'id'>): Assignment {
  return {
    branchId: RIVERSIDE,
    employeeId: 'e-ben',
    date: TUE,
    service: 'lunch',
    department: 'FOH',
    startTime: '10:00',
    endTime: '14:30',
    ...partial,
  };
}

function grid(
  assignments: Assignment[],
  overrides: DayOverride[] = [],
  dayNotes: DayNote[] = [],
) {
  return buildWeekGrid({
    branchId: RIVERSIDE,
    weekStartMonday: MONDAY,
    assignments,
    overrides,
    dayNotes,
    employees: staff,
    branchNames: BRANCH_NAMES,
  });
}

describe('buildWeekGrid — week shape', () => {
  it('always renders seven days, Monday first', () => {
    const days = grid([]);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.date)).toEqual([
      '2026-09-14',
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
      '2026-09-18',
      '2026-09-19',
      '2026-09-20',
    ]);
    expect(days[0].weekday).toBe('Mon');
    expect(days[6].weekday).toBe('Sun');
  });

  it('closes Monday by default and draws no services on it', () => {
    const days = grid([]);
    expect(days[0].isOpen).toBe(false);
    expect(days[0].isOverridden).toBe(false);
    expect(days[0].services).toEqual([]);
    expect(days[1].isOpen).toBe(true);
    expect(days[1].services.map((s) => s.service)).toEqual(['lunch', 'dinner']);
  });

  it('lets an override open a Monday or close a trading day', () => {
    const days = buildWeekGrid({
      branchId: RIVERSIDE,
      weekStartMonday: MONDAY,
      assignments: [],
      overrides: [
        { branchId: RIVERSIDE, date: MONDAY, isOpen: true },
        { branchId: RIVERSIDE, date: TUE, isOpen: false },
      ],
      employees: staff,
    });
    expect(days[0].isOpen).toBe(true);
    expect(days[0].isOverridden).toBe(true);
    expect(days[0].services).toHaveLength(2);
    expect(days[1].isOpen).toBe(false);
    expect(days[1].isOverridden).toBe(true);
  });

  it('ignores another branch’s overrides', () => {
    const days = buildWeekGrid({
      branchId: RIVERSIDE,
      weekStartMonday: MONDAY,
      assignments: [],
      overrides: [{ branchId: HILLSIDE, date: TUE, isOpen: false }],
      employees: staff,
    });
    expect(days[1].isOpen).toBe(true);
  });

  it('uses the weekend lunch template on Saturday', () => {
    const days = grid([]);
    const satLunch = days[5].services[0];
    expect(satLunch.template).toEqual({ start: '10:00', end: '15:00' });
    expect(days[1].services[0].template).toEqual({
      start: '10:00',
      end: '14:30',
    });
  });
});

describe('buildWeekGrid — chips', () => {
  it('splits chips by department and sorts them by name', () => {
    const days = grid([
      mk({ id: 'a1', employeeId: 'e-mei' }),
      mk({ id: 'a2', employeeId: 'e-amy' }),
      mk({ id: 'a3', employeeId: 'e-ken', department: 'BOH' }),
    ]);
    const lunch = days[1].services[0];
    expect(lunch.byDepartment.FOH.map((c) => c.employeeName)).toEqual([
      'Amy',
      'Mei',
    ]);
    expect(lunch.byDepartment.BOH.map((c) => c.employeeName)).toEqual(['Kenji']);
  });

  it('shows times only when they deviate from the template', () => {
    const days = grid([
      mk({ id: 'a1' }),
      mk({ id: 'a2', employeeId: 'e-mei', startTime: '11:00' }),
    ]);
    const chips = days[1].services[0].byDepartment.FOH;
    expect(chips.find((c) => c.employeeName === 'Ben')!.hasCustomTimes).toBe(
      false,
    );
    expect(chips.find((c) => c.employeeName === 'Mei')!.hasCustomTimes).toBe(
      true,
    );
  });

  it('respects the per-date template when judging deviation', () => {
    // 10:00–15:00 is standard on Saturday but a deviation on Tuesday.
    expect(hasCustomTimes(mk({ id: 'a', date: SAT, endTime: '15:00' }))).toBe(
      false,
    );
    expect(hasCustomTimes(mk({ id: 'a', date: TUE, endTime: '15:00' }))).toBe(
      true,
    );
  });

  it('warns when the same person is on this service at the other branch', () => {
    const days = grid([
      mk({ id: 'a1' }),
      mk({ id: 'a2', branchId: HILLSIDE }),
      mk({ id: 'a3', employeeId: 'e-mei' }),
    ]);
    const chips = days[1].services[0].byDepartment.FOH;
    expect(chips.find((c) => c.employeeName === 'Ben')!.clashBranchName).toBe(
      'Hillside',
    );
    expect(chips.find((c) => c.employeeName === 'Mei')!.clashBranchName).toBe(
      null,
    );
  });

  it('never draws another branch’s rows', () => {
    const days = grid([mk({ id: 'a1', branchId: HILLSIDE })]);
    expect(days[1].services[0].peopleCount).toBe(0);
    expect(days[1].shiftCount).toBe(0);
  });

  it('marks optimistic rows as pending', () => {
    const days = grid([mk({ id: `${TEMP_ID_PREFIX}1` })]);
    expect(days[1].services[0].byDepartment.FOH[0].pending).toBe(true);
    expect(isTempId('a-real-uuid')).toBe(false);
  });
});

describe('buildWeekGrid — notes', () => {
  it('marks a chip that has a shift note, and only that chip', () => {
    const days = grid([
      mk({ id: 'a1', notes: 'cashier' }),
      mk({ id: 'a2', employeeId: 'e-mei' }),
      mk({ id: 'a3', employeeId: 'e-amy', notes: null }),
    ]);
    const chips = days[1].services[0].byDepartment.FOH;
    expect(chips.map((c) => [c.employeeName, c.hasNote])).toEqual([
      ['Amy', false],
      ['Ben', true],
      ['Mei', false],
    ]);
  });

  it('puts this branch’s day note on its day, and null elsewhere', () => {
    const days = grid(
      [],
      [],
      [
        { branchId: RIVERSIDE, date: TUE, note: 'Catering order during lunch' },
        { branchId: HILLSIDE, date: SAT, note: 'Not ours' },
      ],
    );
    expect(days[1].note).toBe('Catering order during lunch');
    expect(days[5].note).toBeNull();
    expect(days.filter((d) => d.note !== null)).toHaveLength(1);
  });

  it('keeps a day note on a closed day', () => {
    const days = grid(
      [],
      [{ branchId: RIVERSIDE, date: TUE, isOpen: false }],
      [{ branchId: RIVERSIDE, date: TUE, note: 'Public holiday' }],
    );
    expect(days[1].isOpen).toBe(false);
    expect(days[1].note).toBe('Public holiday');
  });
});

describe('buildWeekGrid — understaffing and counts', () => {
  it('flags a service with fewer than two people, counting FOH + BOH', () => {
    const days = grid([
      mk({ id: 'a1' }),
      mk({ id: 'a2', employeeId: 'e-ken', department: 'BOH' }),
      mk({ id: 'a3', employeeId: 'e-mei', service: 'dinner', startTime: '17:00', endTime: '20:30' }),
    ]);
    const [lunch, dinner] = days[1].services;
    expect(lunch.peopleCount).toBe(2);
    expect(lunch.understaffed).toBe(false);
    expect(dinner.peopleCount).toBe(1);
    expect(dinner.understaffed).toBe(true);
  });

  it('flags an empty service', () => {
    expect(grid([])[1].services[0].understaffed).toBe(true);
  });

  it('counts shifts per day and per week', () => {
    const days = grid([
      mk({ id: 'a1' }),
      mk({ id: 'a2', employeeId: 'e-mei' }),
      mk({ id: 'a3', date: SAT }),
    ]);
    expect(days[1].shiftCount).toBe(2);
    expect(days[5].shiftCount).toBe(1);
    expect(weekShiftCount(days)).toBe(3);
  });

  it('counts a day’s shifts even when the day is closed by override', () => {
    // Drives the "closing will remove N shifts" confirm.
    const days = buildWeekGrid({
      branchId: RIVERSIDE,
      weekStartMonday: MONDAY,
      assignments: [mk({ id: 'a1' }), mk({ id: 'a2', employeeId: 'e-mei' })],
      overrides: [{ branchId: RIVERSIDE, date: TUE, isOpen: false }],
      employees: staff,
    });
    expect(days[1].isOpen).toBe(false);
    expect(days[1].shiftCount).toBe(2);
  });
});

describe('buildAssignPicker', () => {
  const base = {
    branchId: RIVERSIDE,
    date: TUE,
    service: 'lunch' as const,
    employees: staff,
    branchNames: BRANCH_NAMES,
  };

  it('offers active staff only, sorted by name, tapped department first', () => {
    const { groups, others } = buildAssignPicker({
      ...base,
      assignments: [],
      preferredDepartment: 'BOH',
    });
    expect(groups.map((g) => g.department)).toEqual(['BOH', 'FOH']);
    expect(groups[1].options.map((o) => o.employee.name)).toEqual([
      'Amy',
      'Ben',
      'Mei',
    ]);
    expect(others).toEqual([]);
  });

  it('marks who is already on this service, so a second tap removes', () => {
    const { groups } = buildAssignPicker({
      ...base,
      assignments: [mk({ id: 'a1', employeeId: 'e-ben' })],
    });
    const foh = groups[0].options;
    expect(foh.find((o) => o.employee.name === 'Ben')!.assignmentId).toBe('a1');
    expect(foh.find((o) => o.employee.name === 'Mei')!.assignmentId).toBe(null);
  });

  it('notes who is already on the day’s other service', () => {
    const { groups } = buildAssignPicker({
      ...base,
      assignments: [mk({ id: 'a1', employeeId: 'e-mei', service: 'dinner' })],
    });
    const mei = groups[0].options.find((o) => o.employee.name === 'Mei')!;
    expect(mei.onOtherService).toBe(true);
    expect(mei.assignmentId).toBe(null);
  });

  it('notes who is on this service at the other branch', () => {
    const { groups } = buildAssignPicker({
      ...base,
      assignments: [mk({ id: 'a1', employeeId: 'e-amy', branchId: HILLSIDE })],
    });
    const amy = groups[0].options.find((o) => o.employee.name === 'Amy')!;
    expect(amy.clashBranchName).toBe('Hillside');
    expect(amy.assignmentId).toBe(null);
  });

  describe('membership', () => {
    const mixed: Employee[] = [
      emp('e-ben', 'Ben', 'FOH', true, [RIVERSIDE]),
      emp('e-kit', 'Kit', 'BOH', true, [RIVERSIDE, HILLSIDE]),
      emp('e-lin', 'Lin', 'FOH', true, [HILLSIDE]),
      emp('e-ivy', 'Ivy', 'BOH', true, [HILLSIDE]),
      emp('e-old', 'Oda', 'FOH', false, [HILLSIDE]),
    ];
    const pick = (assignments: Assignment[]) =>
      buildAssignPicker({ ...base, employees: mixed, assignments });

    it('lists this branch’s staff in the groups and everyone else under others', () => {
      const { groups, others } = pick([]);
      expect(groups[0].options.map((o) => o.employee.name)).toEqual(['Ben']);
      expect(groups[1].options.map((o) => o.employee.name)).toEqual(['Kit']);
      // Sorted, flat, never the deactivated.
      expect(others.map((o) => o.employee.name)).toEqual(['Ivy', 'Lin']);
      expect(others.every((o) => o.isCover)).toBe(true);
      expect(groups.flatMap((g) => g.options).some((o) => o.isCover)).toBe(false);
    });

    it('lifts someone already covering today into their group, so the tick stays visible', () => {
      const { groups, others } = pick([mk({ id: 'a1', employeeId: 'e-lin' })]);
      const lin = groups[0].options.find((o) => o.employee.name === 'Lin')!;
      expect(lin.isCover).toBe(true);
      expect(lin.assignmentId).toBe('a1');
      expect(groups[0].options.map((o) => o.employee.name)).toEqual(['Ben', 'Lin']);
      expect(others.map((o) => o.employee.name)).toEqual(['Ivy']);
    });

    it('lifts a cover on the day’s OTHER service too', () => {
      const { groups } = pick([
        mk({ id: 'a1', employeeId: 'e-ivy', service: 'dinner' }),
      ]);
      const ivy = groups[1].options.find((o) => o.employee.name === 'Ivy')!;
      expect(ivy.onOtherService).toBe(true);
      expect(ivy.assignmentId).toBe(null);
    });

    it('does not lift someone rostered at the OTHER branch', () => {
      const { others } = pick([
        mk({ id: 'a1', employeeId: 'e-lin', branchId: HILLSIDE }),
      ]);
      const lin = others.find((o) => o.employee.name === 'Lin')!;
      expect(lin.clashBranchName).toBe('Hillside');
    });
  });
});

describe('drafts', () => {
  it('prefills template times and the employee’s own default department', () => {
    const ken = staff[3];
    expect(newAssignmentDraft(RIVERSIDE, ken, TUE, 'lunch')).toEqual({
      branchId: RIVERSIDE,
      employeeId: 'e-ken',
      date: TUE,
      service: 'lunch',
      department: 'BOH',
      startTime: '10:00',
      endTime: '14:30',
    });
  });

  it('makes a whole day two rows with the unpaid gap between them', () => {
    const drafts = wholeDayDrafts(RIVERSIDE, staff[0], SAT);
    expect(drafts).toHaveLength(2);
    expect(drafts.map((d) => d.service)).toEqual(['lunch', 'dinner']);
    expect(drafts[0].endTime).toBe('15:00'); // weekend lunch
    expect(drafts[1].startTime).toBe('17:00');
    // The 15:00→17:00 gap is not a row and can never be counted.
  });
});
