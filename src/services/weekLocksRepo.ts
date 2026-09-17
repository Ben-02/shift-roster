import type { ISODate, WeekLock } from '@/domain';
import { weekStart } from '@/domain';

import { supabase } from './supabase';

/** A week_locks row as Postgres returns it (REST and Realtime alike). */
export interface WeekLockRow {
  branch_id: string;
  week_start: ISODate;
  locked: boolean;
}

const COLUMNS = 'branch_id, week_start, locked';

export function toWeekLock(row: WeekLockRow): WeekLock {
  return {
    branchId: row.branch_id,
    weekStart: row.week_start,
    locked: row.locked,
  };
}

/**
 * Week locks. M3 only READS them — the roster goes read-only for a finalized
 * week. Finalize/unlock is M5. The server rejects writes into a locked week
 * regardless (migration 0003); this is just so the UI can say why.
 */
export const weekLocksRepo = {
  /** The lock for one branch + pay week, or null when the week is open. */
  async get(
    branchId: string,
    anyDateInWeek: ISODate,
  ): Promise<WeekLock | null> {
    const { data, error } = await supabase
      .from('week_locks')
      .select(COLUMNS)
      .eq('branch_id', branchId)
      .eq('week_start', weekStart(anyDateInWeek))
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return toWeekLock(data as WeekLockRow);
  },
};
