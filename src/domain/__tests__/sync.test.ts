import {
  applyAssignmentChange,
  applyDayNoteChange,
  applyDayOverrideChange,
  applyWeekLockChange,
} from '../sync';
import type { Assignment, DayNote, DayOverride, WeekLock } from '../types';

const RIVERSIDE = 'branch-riverside';
const HILLSIDE = 'branch-hillside';

// Week of Mon 2026-09-14 … Sun 2026-09-20.
const MONDAY = '2026-09-14';
const TUE = '2026-09-15';
const SUN = '2026-09-20';
const NEXT_MON = '2026-09-21';
const PREV_SUN = '2026-09-13';

const scope = { branchId: RIVERSIDE, weekStartMonday: MONDAY };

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

describe('applyAssignmentChange', () => {
  const a1 = mk({ id: 'a1' });
  const a2 = mk({ id: 'a2', employeeId: 'e-mei', service: 'dinner' });

  it('appends a new row that falls in the week', () => {
    const a3 = mk({ id: 'a3', date: SUN });
    expect(applyAssignmentChange([a1, a2], { kind: 'upsert', row: a3 }, MONDAY))
      .toEqual([a1, a2, a3]);
  });

  it('keeps rows from the other branch — they feed the clash warning', () => {
    const other = mk({ id: 'a9', branchId: HILLSIDE });
    expect(
      applyAssignmentChange([a1], { kind: 'upsert', row: other }, MONDAY),
    ).toEqual([a1, other]);
  });

  it('replaces an existing row in place, by id', () => {
    const edited = { ...a1, endTime: '15:00' };
    const out = applyAssignmentChange(
      [a1, a2],
      { kind: 'upsert', row: edited },
      MONDAY,
    );
    expect(out).toEqual([edited, a2]);
  });

  it('ignores a row from another week and returns the same array', () => {
    const rows = [a1];
    const before = mk({ id: 'x', date: PREV_SUN });
    const after = mk({ id: 'y', date: NEXT_MON });
    expect(applyAssignmentChange(rows, { kind: 'upsert', row: before }, MONDAY))
      .toBe(rows);
    expect(applyAssignmentChange(rows, { kind: 'upsert', row: after }, MONDAY))
      .toBe(rows);
  });

  it('drops a held row whose update moved it out of the week', () => {
    const moved = { ...a1, date: NEXT_MON };
    expect(
      applyAssignmentChange([a1, a2], { kind: 'upsert', row: moved }, MONDAY),
    ).toEqual([a2]);
  });

  it('supersedes a pending (temp-id) chip for the same shift', () => {
    const pending = mk({ id: 'temp:1', employeeId: 'e-mei', date: SUN });
    const real = mk({ id: 'a3', employeeId: 'e-mei', date: SUN });
    expect(
      applyAssignmentChange([a1, pending], { kind: 'upsert', row: real }, MONDAY),
    ).toEqual([a1, real]);
  });

  it('leaves a pending chip for a different shift alone', () => {
    const pending = mk({ id: 'temp:1', employeeId: 'e-mei', service: 'dinner' });
    const real = mk({ id: 'a3', employeeId: 'e-mei', service: 'lunch' });
    expect(
      applyAssignmentChange([pending], { kind: 'upsert', row: real }, MONDAY),
    ).toEqual([pending, real]);
  });

  it('removes a row on delete, by id only', () => {
    expect(
      applyAssignmentChange([a1, a2], { kind: 'delete', key: { id: 'a1' } }, MONDAY),
    ).toEqual([a2]);
  });

  it('is a no-op for a delete of a row it never held', () => {
    const rows = [a1];
    expect(
      applyAssignmentChange(rows, { kind: 'delete', key: { id: 'zzz' } }, MONDAY),
    ).toBe(rows);
  });
});

describe('applyDayOverrideChange', () => {
  const closedTue: DayOverride = { branchId: RIVERSIDE, date: TUE, isOpen: false };
  const openMon: DayOverride = { branchId: RIVERSIDE, date: MONDAY, isOpen: true };

  it('appends a new override for this branch and week', () => {
    expect(
      applyDayOverrideChange([closedTue], { kind: 'upsert', row: openMon }, scope),
    ).toEqual([closedTue, openMon]);
  });

  it('replaces by (branch, date) — a reopen flips the same row', () => {
    const reopened = { ...closedTue, isOpen: true };
    expect(
      applyDayOverrideChange([closedTue, openMon], { kind: 'upsert', row: reopened }, scope),
    ).toEqual([reopened, openMon]);
  });

  it("ignores the other branch's overrides", () => {
    const rows = [closedTue];
    const other: DayOverride = { branchId: HILLSIDE, date: TUE, isOpen: false };
    expect(applyDayOverrideChange(rows, { kind: 'upsert', row: other }, scope))
      .toBe(rows);
    expect(
      applyDayOverrideChange(
        rows,
        { kind: 'delete', key: { branchId: HILLSIDE, date: TUE } },
        scope,
      ),
    ).toBe(rows);
  });

  it('ignores another week', () => {
    const rows = [closedTue];
    const next: DayOverride = { branchId: RIVERSIDE, date: NEXT_MON, isOpen: true };
    expect(applyDayOverrideChange(rows, { kind: 'upsert', row: next }, scope))
      .toBe(rows);
  });

  it('removes on delete so the default rule applies again', () => {
    expect(
      applyDayOverrideChange(
        [closedTue, openMon],
        { kind: 'delete', key: { branchId: RIVERSIDE, date: TUE } },
        scope,
      ),
    ).toEqual([openMon]);
  });
});

describe('applyWeekLockChange', () => {
  const lock: WeekLock = {
    branchId: RIVERSIDE,
    weekStart: MONDAY,
    locked: true,
    lockedBy: 'ben',
    lockedAt: '2026-09-20T13:00:00Z',
  };

  it('adopts a lock for the displayed branch and week', () => {
    expect(applyWeekLockChange(null, { kind: 'upsert', row: lock }, scope))
      .toEqual(lock);
  });

  it('follows an unlock (locked=false) on the same row', () => {
    const unlocked = { ...lock, locked: false };
    expect(applyWeekLockChange(lock, { kind: 'upsert', row: unlocked }, scope))
      .toEqual(unlocked);
  });

  it('clears the lock when its row is deleted', () => {
    expect(
      applyWeekLockChange(
        lock,
        { kind: 'delete', key: { branchId: RIVERSIDE, weekStart: MONDAY } },
        scope,
      ),
    ).toBeNull();
  });

  it("leaves the lock alone for the other branch or another week", () => {
    const otherBranch = { ...lock, branchId: HILLSIDE };
    const otherWeek = { ...lock, weekStart: NEXT_MON };
    expect(applyWeekLockChange(lock, { kind: 'upsert', row: otherBranch }, scope))
      .toBe(lock);
    expect(applyWeekLockChange(null, { kind: 'upsert', row: otherWeek }, scope))
      .toBeNull();
    expect(
      applyWeekLockChange(
        lock,
        { kind: 'delete', key: { branchId: HILLSIDE, weekStart: MONDAY } },
        scope,
      ),
    ).toBe(lock);
  });
});

describe('applyDayNoteChange', () => {
  const tueNote: DayNote = { branchId: RIVERSIDE, date: TUE, note: 'Catering order at lunch' };
  const sunNote: DayNote = { branchId: RIVERSIDE, date: SUN, note: 'Stocktake after dinner' };

  it('appends a new note for this branch and week', () => {
    expect(applyDayNoteChange([tueNote], { kind: 'upsert', row: sunNote }, scope))
      .toEqual([tueNote, sunNote]);
  });

  it('replaces an edited note by (branch, date)', () => {
    const edited = { ...tueNote, note: 'Catering order moved to dinner' };
    expect(
      applyDayNoteChange([tueNote, sunNote], { kind: 'upsert', row: edited }, scope),
    ).toEqual([edited, sunNote]);
  });

  it('removes a cleared note — clearing deletes the row', () => {
    expect(
      applyDayNoteChange(
        [tueNote, sunNote],
        { kind: 'delete', key: { branchId: RIVERSIDE, date: TUE } },
        scope,
      ),
    ).toEqual([sunNote]);
  });

  it("ignores the other branch's notes and another week's", () => {
    const rows = [tueNote];
    const other: DayNote = { ...tueNote, branchId: HILLSIDE };
    const nextWeek: DayNote = { ...tueNote, date: NEXT_MON };
    const lastWeek: DayNote = { ...tueNote, date: PREV_SUN };
    expect(applyDayNoteChange(rows, { kind: 'upsert', row: other }, scope)).toBe(rows);
    expect(applyDayNoteChange(rows, { kind: 'upsert', row: nextWeek }, scope)).toBe(rows);
    expect(applyDayNoteChange(rows, { kind: 'upsert', row: lastWeek }, scope)).toBe(rows);
    expect(
      applyDayNoteChange(
        rows,
        { kind: 'delete', key: { branchId: HILLSIDE, date: TUE } },
        scope,
      ),
    ).toBe(rows);
  });
});
