import type { ISODate, WeekLock } from '@/domain';
import { weekStart } from '@/domain';

import { supabase } from './supabase';

/** A week_locks row as Postgres returns it (REST and Realtime alike). */
export interface WeekLockRow {
  branch_id: string;
  week_start: ISODate;
  locked: boolean;
  locked_by: string | null;
  locked_at: string | null;
}

const COLUMNS = 'branch_id, week_start, locked, locked_by, locked_at';

export function toWeekLock(row: WeekLockRow): WeekLock {
  return {
    branchId: row.branch_id,
    weekStart: row.week_start,
    locked: row.locked,
    // A Realtime payload carries every column, but a row written before
    // migration 0010 has neither stamped.
    lockedBy: row.locked_by ?? null,
    lockedAt: row.locked_at ?? null,
  };
}

/**
 * Week locks — how a pay week is finalized and unlocked (M5).
 *
 * `locked_by` / `locked_at` are stamped by the database trigger from the JWT
 * (migration 0010) and are never sent from here; every lock and unlock is
 * written to audit_log by trigger too.
 *
 * The lock is only ever *set* here. What it forbids is enforced server-side:
 * migration 0007's trigger rejects writes to assignments AND day_overrides
 * inside a locked week, so a buggy client cannot edit past it. `week_locks`
 * itself stays writable — that is how a week is unlocked.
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

  /**
   * Finalize (`locked = true`) or unlock (`false`) one branch's pay week.
   *
   * An upsert, so finalizing is idempotent — two managers tapping Finalise at
   * once both succeed and the week ends up locked either way. Unlocking sets
   * the flag to false rather than deleting the row (CLAUDE.md ruling
   * 2026-09-22): the row keeps its own attribution, and the ON CONFLICT path
   * re-stamps it with whoever acted.
   */
  async setLocked(
    branchId: string,
    anyDateInWeek: ISODate,
    locked: boolean,
  ): Promise<WeekLock> {
    const { data, error } = await supabase
      .from('week_locks')
      .upsert(
        {
          branch_id: branchId,
          week_start: weekStart(anyDateInWeek),
          locked,
        },
        { onConflict: 'branch_id,week_start' },
      )
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toWeekLock(data as WeekLockRow);
  },
};
