import {
  activeEmployees,
  compareEmployees,
  DEPARTMENTS,
  groupByDepartment,
  isDepartment,
  isValidEmployeeName,
  MAX_EMPLOYEE_NAME_LENGTH,
  normalizeEmployeeName,
  sortEmployees,
} from '../employees';
import type { Employee } from '../types';

function mk(partial: Partial<Employee> & Pick<Employee, 'id'>): Employee {
  return {
    name: 'Amy Lee',
    department: 'FOH',
    active: true,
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
