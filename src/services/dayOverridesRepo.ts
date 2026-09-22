import type { DayOverride, ISODate } from '@/domain';
import { addDays, weekStart } from '@/domain';

import { supabase } from './supabase';

/** A day_overrides row as Postgres returns it (REST and Realtime alike). */
export interface DayOverrideRow {
  branch_id: string;
  date: ISODate;
  is_open: boolean;
}

const COLUMNS = 'branch_id, date, is_open';

export function toDayOverride(row: DayOverrideRow): DayOverride {
  return { branchId: row.branch_id, date: row.date, isOpen: row.is_open };
}

/**
 * Day open/closed overrides. The absence of a row means the default rule
 * (Monday closed, Tue–Sun open), which the domain's isDayOpen() resolves.
 */
export const dayOverridesRepo = {
  /** Overrides for one branch across one Mon–Sun week. */
  async listWeek(
    branchId: string,
    anyDateInWeek: ISODate,
  ): Promise<DayOverride[]> {
    const monday = weekStart(anyDateInWeek);
    const { data, error } = await supabase
      .from('day_overrides')
      .select(COLUMNS)
      .eq('branch_id', branchId)
      .gte('date', monday)
      .lte('date', addDays(monday, 6));
    if (error) throw error;
    return (data as DayOverrideRow[]).map(toDayOverride);
  },

  /** Open a day. Non-destructive, which is why the UI needs no confirm. */
  async open(branchId: string, date: ISODate): Promise<DayOverride> {
    const { data, error } = await supabase
      .from('day_overrides')
      .upsert(
        { branch_id: branchId, date, is_open: true },
        { onConflict: 'branch_id,date' },
      )
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toDayOverride(data as DayOverrideRow);
  },

  /**
   * Close a day, removing any shifts rostered on it (CLAUDE.md ruling
   * 2026-09-10). Goes through the close_day function (migration 0006) so the
   * deletes and the override land in ONE transaction — a half-applied close
   * would leave shifts counting toward the week's hours on a day the manager
   * believes is shut. Returns how many shifts were removed.
   */
  async close(branchId: string, date: ISODate): Promise<number> {
    const { data, error } = await supabase.rpc('close_day', {
      p_branch_id: branchId,
      p_date: date,
    });
    if (error) throw error;
    return (data as number | null) ?? 0;
  },
};
