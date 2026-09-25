import {
  activeEmployees,
  branchNamesOf,
  canDeleteEmployee,
  compareEmployees,
  DEPARTMENTS,
  groupByDepartment,
  inactiveEmployees,
  isDepartment,
  isMemberOf,
  isValidEmployeeName,
  MAX_EMPLOYEE_NAME_LENGTH,
  normalizeEmployeeName,
  removedBranchIds,
  sortEmployees,
  splitByMembership,
  staffForBranch,
} from '../employees';
import type { Employee } from '../types';

function mk(partial: Partial<Employee> & Pick<Employee, 'id'>): Employee {
  return {
    name: 'Amy Lee',
    department: 'FOH',
    active: true,
    branchIds: [],
    hasShifts: false,
    ...partial,
  };
}

describe('normalizeEmployeeName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeEmployeeName('  Amy   Lee ')).toBe('Amy Lee');
    expect(normalizeEmployeeName('Amy')).toBe('Amy');
    expect(normalizeEmployeeName('\tAmy\nLee ')).toBe('Amy Lee');
  });

  it('reduces a blank name to the empty string', () => {
    expect(normalizeEmployeeName('   ')).toBe('');
  });
});

describe('isValidEmployeeName', () => {
  it('accepts a real name', () => {
    expect(isValidEmployeeName('Amy Lee')).toBe(true);
    expect(isValidEmployeeName('  Amy  ')).toBe(true);
  });

  it('rejects blank and over-long names', () => {
    expect(isValidEmployeeName('')).toBe(false);
    expect(isValidEmployeeName('   ')).toBe(false);
    expect(isValidEmployeeName('a'.repeat(MAX_EMPLOYEE_NAME_LENGTH))).toBe(true);
    expect(isValidEmployeeName('a'.repeat(MAX_EMPLOYEE_NAME_LENGTH + 1))).toBe(
      false,
    );
  });
});

describe('isDepartment', () => {
  it('recognises exactly FOH and BOH', () => {
    expect(DEPARTMENTS).toEqual(['FOH', 'BOH']);
    expect(isDepartment('FOH')).toBe(true);
    expect(isDepartment('BOH')).toBe(true);
    expect(isDepartment('foh')).toBe(false);
    expect(isDepartment('KITCHEN')).toBe(false);
  });
});

describe('sortEmployees', () => {
  it('sorts by name, case-insensitively', () => {
    const list = [
      mk({ id: '1', name: 'zoe' }),
      mk({ id: '2', name: 'Amy' }),
      mk({ id: '3', name: 'ben' }),
    ];
    expect(sortEmployees(list).map((e) => e.name)).toEqual([
      'Amy',
      'ben',
      'zoe',
    ]);
  });

  it('breaks ties on id so equal names keep a stable order', () => {
    const a = mk({ id: 'a', name: 'Sam' });
    const b = mk({ id: 'b', name: 'Sam' });
    expect(compareEmployees(a, b)).toBeLessThan(0);
    expect(sortEmployees([b, a]).map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('does not mutate the input', () => {
    const list = [mk({ id: '1', name: 'Zoe' }), mk({ id: '2', name: 'Amy' })];
    sortEmployees(list);
    expect(list.map((e) => e.name)).toEqual(['Zoe', 'Amy']);
  });
});

describe('activeEmployees', () => {
  it('drops deactivated staff', () => {
    const list = [
      mk({ id: '1', name: 'Amy', active: true }),
      mk({ id: '2', name: 'Ben', active: false }),
    ];
    expect(activeEmployees(list).map((e) => e.name)).toEqual(['Amy']);
  });
});

describe('groupByDepartment', () => {
  it('splits FOH and BOH, each sorted', () => {
    const list = [
      mk({ id: '1', name: 'Zoe', department: 'BOH' }),
      mk({ id: '2', name: 'Amy', department: 'FOH' }),
      mk({ id: '3', name: 'Ben', department: 'BOH' }),
      mk({ id: '4', name: 'Cara', department: 'FOH' }),
    ];
    const grouped = groupByDepartment(list);
    expect(grouped.FOH.map((e) => e.name)).toEqual(['Amy', 'Cara']);
    expect(grouped.BOH.map((e) => e.name)).toEqual(['Ben', 'Zoe']);
  });

  it('yields an empty BOH group when the kitchen list is empty', () => {
    const grouped = groupByDepartment([mk({ id: '1', department: 'FOH' })]);
    expect(grouped.BOH).toEqual([]);
    expect(grouped.FOH).toHaveLength(1);
  });
});

describe('branch membership', () => {
  const RIVERSIDE = 'b-riverside';
  const HILLSIDE = 'b-hillside';
  const staff = [
    mk({ id: '1', name: 'Amy', branchIds: [RIVERSIDE] }),
    mk({ id: '2', name: 'Ben', branchIds: [RIVERSIDE, HILLSIDE] }),
    mk({ id: '3', name: 'Cy', branchIds: [HILLSIDE] }),
    mk({ id: '4', name: 'Dee', branchIds: [RIVERSIDE], active: false }),
  ];

  it('knows who is on a branch list', () => {
    expect(isMemberOf(staff[1], RIVERSIDE)).toBe(true);
    expect(isMemberOf(staff[2], RIVERSIDE)).toBe(false);
  });

  it('lists a branch’s active members only, sorted', () => {
    expect(staffForBranch(staff, RIVERSIDE).map((e) => e.name)).toEqual(['Amy', 'Ben']);
    expect(staffForBranch(staff, HILLSIDE).map((e) => e.name)).toEqual(['Ben', 'Cy']);
  });

  it('splits active staff into this branch’s and everyone else, never offering the deactivated', () => {
    const { members, others } = splitByMembership(staff, RIVERSIDE);
    expect(members.map((e) => e.name)).toEqual(['Amy', 'Ben']);
    expect(others.map((e) => e.name)).toEqual(['Cy']);
  });

  it('names branches in the app’s branch order', () => {
    const branches = [
      { id: RIVERSIDE, name: 'Riverside' },
      { id: HILLSIDE, name: 'Hillside' },
    ];
    const reversed = mk({ id: '5', branchIds: [HILLSIDE, RIVERSIDE] });
    expect(branchNamesOf(reversed, branches)).toEqual(['Riverside', 'Hillside']);
    expect(branchNamesOf(mk({ id: '6', branchIds: [] }), branches)).toEqual([]);
  });

  it('works out which branches a save would take someone off', () => {
    expect(removedBranchIds([RIVERSIDE, HILLSIDE], [HILLSIDE])).toEqual([RIVERSIDE]);
    expect(removedBranchIds([RIVERSIDE], [RIVERSIDE, HILLSIDE])).toEqual([]);
  });
});

describe('inactiveEmployees', () => {
  it('lists deactivated staff only, sorted', () => {
    const list = [
      mk({ id: '1', name: 'Zed', active: false }),
      mk({ id: '2', name: 'Amy', active: true }),
      mk({ id: '3', name: 'Bo', active: false }),
    ];
    expect(inactiveEmployees(list).map((e) => e.name)).toEqual(['Bo', 'Zed']);
  });
});

describe('canDeleteEmployee', () => {
  it('allows delete only for the deactivated who were never rostered', () => {
    expect(canDeleteEmployee(mk({ id: '1', active: false, hasShifts: false }))).toBe(true);
    expect(canDeleteEmployee(mk({ id: '2', active: false, hasShifts: true }))).toBe(false);
    expect(canDeleteEmployee(mk({ id: '3', active: true, hasShifts: false }))).toBe(false);
    expect(canDeleteEmployee(mk({ id: '4', active: true, hasShifts: true }))).toBe(false);
  });
});
