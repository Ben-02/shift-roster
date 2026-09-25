import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
} from '@supabase/supabase-js';

import type {
  AssignmentChange,
  DayNoteChange,
  DayOverrideChange,
  RowChange,
  WeekLockChange,
} from '@/domain';

import { toAssignment, type AssignmentRow } from './assignmentsRepo';
import { toDayNote, type DayNoteRow } from './dayNotesRepo';
import { toDayOverride, type DayOverrideRow } from './dayOverridesRepo';
import { supabase } from './supabase';
import { toWeekLock, type WeekLockRow } from './weekLocksRepo';

/**
 * Live sync (M4): one Realtime channel carrying row changes for the four
 * tables the roster draws from (day_notes joined in M5.6). Each change is mapped to the domain's
 * RowChange before it leaves this layer, so the hook never sees a Supabase
 * payload.
 *
 * No server-side filter: Realtime allows one filter per listener and the
 * screen needs both branches' assignments (cross-branch clash warning), so
 * the whole table is streamed and the domain's apply* functions keep only the
 * displayed week. Four users and a few hundred rows a week make that cheap.
 *
 * RLS applies to the stream. supabase-js forwards the session token to the
 * socket on sign-in / refresh, and the tables' select policies (0004) let any
 * signed-in manager read everything, so every manager receives every change.
 * Delete events carry only the primary key (migration 0009 keeps the default
 * replica identity).
 */

/**
 * Whether live updates are flowing. `offline` covers every not-subscribed
 * state — the socket reconnects on its own and the channel rejoins, at which
 * point the status returns to `live` and the caller should refetch, because
 * anything committed while disconnected was never streamed.
 */
export type SyncStatus = 'connecting' | 'live' | 'offline';

export interface RosterChangeHandlers {
  onAssignment: (change: AssignmentChange) => void;
  onDayOverride: (change: DayOverrideChange) => void;
  onDayNote: (change: DayNoteChange) => void;
  onWeekLock: (change: WeekLockChange) => void;
  onStatus: (status: SyncStatus) => void;
}

/**
 * Map a raw payload to a domain change. Deletes carry only the key. The row
 * constraint is the one supabase-js puts on its payload generic.
 */
function toChange<Row extends { [key: string]: any }, Domain, Key>(
  payload: RealtimePostgresChangesPayload<Row>,
  toDomain: (row: Row) => Domain,
  toKey: (old: Partial<Row>) => Key,
): RowChange<Domain, Key> {
  if (payload.eventType === 'DELETE') {
    return { kind: 'delete', key: toKey(payload.old) };
  }
  return { kind: 'upsert', row: toDomain(payload.new) };
}

// Each subscription gets its own topic. Supabase reuses a channel object whose
// topic already exists, which would hand a remount the channel the previous
// mount is still tearing down.
let topicCounter = 0;

/**
 * Subscribe to roster changes. Returns the unsubscribe function. Handlers may
 * be called until it runs; status is reported on every transition.
 */
export function subscribeRosterChanges(
  handlers: RosterChangeHandlers,
): () => void {
  topicCounter += 1;
  const channel: RealtimeChannel = supabase
    .channel(`roster-changes:${topicCounter}`)
    .on<AssignmentRow>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'assignments' },
      (payload) => {
        handlers.onAssignment(
          toChange(payload, toAssignment, (old) => ({ id: old.id ?? '' })),
        );
      },
    )
    .on<DayOverrideRow>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'day_overrides' },
      (payload) => {
        handlers.onDayOverride(
          toChange(payload, toDayOverride, (old) => ({
            branchId: old.branch_id ?? '',
            date: old.date ?? '',
          })),
        );
      },
    )
    .on<DayNoteRow>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'day_notes' },
      (payload) => {
        handlers.onDayNote(
          toChange(payload, toDayNote, (old) => ({
            branchId: old.branch_id ?? '',
            date: old.date ?? '',
          })),
        );
      },
    )
    .on<WeekLockRow>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'week_locks' },
      (payload) => {
        handlers.onWeekLock(
          toChange(payload, toWeekLock, (old) => ({
            branchId: old.branch_id ?? '',
            weekStart: old.week_start ?? '',
          })),
        );
      },
    );

  handlers.onStatus('connecting');
  channel.subscribe((status) => {
    handlers.onStatus(status === 'SUBSCRIBED' ? 'live' : 'offline');
  });

  return () => {
    void supabase.removeChannel(channel);
  };
}
