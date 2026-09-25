import type {
  Assignment,
  AssignmentDraft,
  AssignmentPatch,
  ClockTime,
  Department,
  ISODate,
  Service,
} from '@/domain';
import { addDays, weekStart } from '@/domain';

import { supabase } from './supabase';

/** An assignments row as Postgres returns it (REST and Realtime alike). */
export interface AssignmentRow {
  id: string;
  branch_id: string;
  employee_id: string;
  date: ISODate;
  service: Service;
  department: Department;
  /** Postgres `time` comes back as 'HH:MM:SS'. */
  start_time: string;
  end_time: string;
  notes: string | null;
}

const COLUMNS =
  'id, branch_id, employee_id, date, service, department, start_time, end_time, notes';

/** 'HH:MM:SS' → 'HH:MM'. The domain only ever deals in 30-minute wall clock. */
function toClockTime(value: string): ClockTime {
  return value.slice(0, 5);
}

export function toAssignment(row: AssignmentRow): Assignment {
  return {
    id: row.id,
    branchId: row.branch_id,
    employeeId: row.employee_id,
    date: row.date,
    service: row.service,
    department: row.department,
    startTime: toClockTime(row.start_time),
    endTime: toClockTime(row.end_time),
    notes: row.notes,
  };
}

function toRow(draft: AssignmentDraft) {
  return {
    branch_id: draft.branchId,
    employee_id: draft.employeeId,
    date: draft.date,
    service: draft.service,
    department: draft.department,
    start_time: draft.startTime,
    end_time: draft.endTime,
  };
}

/** SQLSTATE raised by reset_week when the count no longer matches (0014). */
const ROSTER_CHANGED = 'TH409';
const ROSTER_CHANGED_MESSAGE =
  'The roster changed while you were confirming, so nothing was removed. Check the week and try again.';

/**
 * Assignments repository. `updated_by`/`updated_at` are stamped by the DB
 * trigger and every mutation is written to audit_log by trigger, so neither is
 * set here. Writes into a locked week are rejected server-side (migration
 * 0003) — the UI also hides the controls, but the trigger is the boundary.
 */
export const assignmentsRepo = {
  /**
   * Every assignment in one Mon–Sun pay week, ACROSS BOTH BRANCHES.
   *
   * The roster only ever draws the selected branch; the other branch's rows
   * are used solely for the soft "also rostered at the other branch" warning
   * (BUILD_PLAN §1). Hours are never summed from this — that is
   * weeklyHoursByEmployee, which takes a branch id and never combines.
   */
  async listWeek(anyDateInWeek: ISODate): Promise<Assignment[]> {
    const monday = weekStart(anyDateInWeek);
    const { data, error } = await supabase
      .from('assignments')
      .select(COLUMNS)
      .gte('date', monday)
      .lte('date', addDays(monday, 6))
      .order('date')
      .order('service');
    if (error) throw error;
    return (data as AssignmentRow[]).map(toAssignment);
  },

  async create(draft: AssignmentDraft): Promise<Assignment> {
    const { data, error } = await supabase
      .from('assignments')
      .insert(toRow(draft))
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toAssignment(data as AssignmentRow);
  },

  /**
   * Insert many at once for "copy last week". Duplicates are ignored rather
   * than overwritten — copy is a merge, never a replace (CLAUDE.md), and this
   * also makes the copy safe if another manager rostered the same person a
   * moment ago. Returns only the rows actually inserted.
   */
  async createMany(drafts: AssignmentDraft[]): Promise<Assignment[]> {
    if (drafts.length === 0) return [];
    const { data, error } = await supabase
      .from('assignments')
      .upsert(drafts.map(toRow), {
        onConflict: 'branch_id,employee_id,date,service',
        ignoreDuplicates: true,
      })
      .select(COLUMNS);
    if (error) throw error;
    return (data as AssignmentRow[]).map(toAssignment);
  },

  /**
   * Edit times, the note, department, or the employee (a "replace" keeps the
   * row — and so its note). A null note clears it.
   */
  async update(id: string, patch: AssignmentPatch): Promise<Assignment> {
    const row: Record<string, string | null> = {};
    if (patch.employeeId !== undefined) row.employee_id = patch.employeeId;
    if (patch.department !== undefined) row.department = patch.department;
    if (patch.startTime !== undefined) row.start_time = patch.startTime;
    if (patch.endTime !== undefined) row.end_time = patch.endTime;
    if (patch.notes !== undefined) row.notes = patch.notes;

    const { data, error } = await supabase
      .from('assignments')
      .update(row)
      .eq('id', id)
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toAssignment(data as AssignmentRow);
  },

  /**
   * Reset a week (M5.6): remove every assignment — and so every shift note —
   * for one branch and one Mon–Sun week, in one transaction (migration 0014).
   * Day open/closed state and day notes are kept.
   *
   * `expected` is the count the confirm showed. If the roster changed since,
   * the server removes nothing and raises TH409, reported here in words.
   * A finalized week is rejected by the server, even an empty one.
   */
  async resetWeek(
    branchId: string,
    weekStartMonday: ISODate,
    expected: number,
  ): Promise<number> {
    const { data, error } = await supabase.rpc('reset_week', {
      p_branch_id: branchId,
      p_week_start: weekStartMonday,
      p_expected: expected,
    });
    if (error) {
      if (error.code === ROSTER_CHANGED) throw new Error(ROSTER_CHANGED_MESSAGE);
      throw error;
    }
    return (data as number | null) ?? 0;
  },

  /** Remove someone from a shift. */
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('assignments').delete().eq('id', id);
    if (error) throw error;
  },
};
