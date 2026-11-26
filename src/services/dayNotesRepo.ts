import type { DayNote, ISODate } from '@/domain';
import { addDays, weekStart } from '@/domain';

import { supabase } from './supabase';

/** A day_notes row as Postgres returns it (REST and Realtime alike). */
export interface DayNoteRow {
  branch_id: string;
  date: ISODate;
  note: string;
}

const COLUMNS = 'branch_id, date, note';

export function toDayNote(row: DayNoteRow): DayNote {
  return { branchId: row.branch_id, date: row.date, note: row.note };
}

/**
 * Day notes (M5.6): one per branch per date, for everyone working that day.
 * Writes go through set_day_note (migration 0013), which clears on blank and
 * stamps who edited it; the week-lock trigger rejects either inside a
 * finalized week, and every write is audited.
 */
export const dayNotesRepo = {
  /** Notes for one branch across one Mon–Sun week. */
  async listWeek(branchId: string, anyDateInWeek: ISODate): Promise<DayNote[]> {
    const monday = weekStart(anyDateInWeek);
    const { data, error } = await supabase
      .from('day_notes')
      .select(COLUMNS)
      .eq('branch_id', branchId)
      .gte('date', monday)
      .lte('date', addDays(monday, 6));
    if (error) throw error;
    return (data as DayNoteRow[]).map(toDayNote);
  },

  /** Save a note, or clear it with null. Returns what is now stored. */
  async save(
    branchId: string,
    date: ISODate,
    note: string | null,
  ): Promise<string | null> {
    const { data, error } = await supabase.rpc('set_day_note', {
      p_branch_id: branchId,
      p_date: date,
      p_note: note ?? '',
    });
    if (error) throw error;
    return (data as string | null) ?? null;
  },
};
