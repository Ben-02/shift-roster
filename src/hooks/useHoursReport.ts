import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  addWeeks,
  applyAssignmentChange,
  applyWeekLockChange,
  buildHoursReport,
  hasWeekEnded,
  weekStart,
  type Assignment,
  type HoursReport,
  type ISODate,
  type WeekLock,
} from '@/domain';
import { assignmentsRepo } from '@/services/assignmentsRepo';
import { profilesRepo } from '@/services/profilesRepo';
import {
  subscribeRosterChanges,
  type SyncStatus,
} from '@/services/rosterRealtime';
import { weekLocksRepo } from '@/services/weekLocksRepo';

import { useBranches } from './useBranches';
import { useEmployees } from './useEmployees';

/**
 * Hours report ViewModel (M5). Owns the branch and pay week being looked at,
 * the week's rows, and the finalize/unlock mutation.
 *
 * Totals are never computed here — buildHoursReport does that, on top of the
 * domain's weeklyHoursByEmployee, so every pay-affecting sum is unit tested.
 *
 * Live sync reuses the roster's channel: another manager's edit moves the
 * totals, and their finalize flips this screen to locked, within seconds. Day
 * open/close is ignored on purpose — closing a day deletes its shifts, and
 * those arrive as assignment deletes, which is the only part that changes an
 * hours figure.
 */

function message(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/** Today in the device's own calendar — see useRoster for why this isn't pure. */
function todayISO(): ISODate {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A timestamptz (UTC) as the calendar date the manager was living in when it
 * happened. Perth runs UTC+8, so a Sunday-night finalize is already Monday in
 * UTC — showing the raw UTC date would name the wrong day on the most common
 * path. Returns null for a row stamped before migration 0010.
 */
function localDateOf(timestamp: string | null): ISODate | null {
  if (!timestamp) return null;
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/**
 * The week to open on. On the web build this arrives from the address bar, so
 * it may be anything at all; week math throws on a malformed date, and a
 * crashed screen is a worse answer than the current week.
 */
function safeWeekStart(candidate: ISODate | undefined): ISODate {
  if (candidate) {
    try {
      return weekStart(candidate);
    } catch {
      // Fall through to the current week.
    }
  }
  return weekStart(todayISO());
}

export interface UseHoursReportOptions {
  /** Where the roster was when Hours was tapped, so nothing is re-picked. */
  branchId?: string;
  weekStartMonday?: ISODate;
}

export interface UseHoursReportResult {
  branches: ReturnType<typeof useBranches>['branches'];
  branchId: string | null;
  branchName: string;
  setBranchId: (id: string) => void;

  weekStartMonday: ISODate;
  today: ISODate;
  isCurrentWeek: boolean;
  goToPreviousWeek: () => void;
  goToNextWeek: () => void;
  goToCurrentWeek: () => void;

  /** What the screen draws: rows, breakdowns and the branch's week totals. */
  report: HoursReport;
  locked: boolean;
  /** Who performed the last lock/unlock, resolved to a display name. */
  lockedByName: string | null;
  /** The day they did it, in the local calendar. */
  lockedAtDate: ISODate | null;
  /**
   * The week has reached its Sunday. False drives the confirm's soft note —
   * finalizing early is allowed, never blocked (CLAUDE.md ruling 2026-09-22).
   */
  weekHasEnded: boolean;
  syncStatus: SyncStatus;

  loading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  busy: boolean;

  refresh: () => Promise<void>;
  /** Finalize (true) or unlock (false) the displayed branch's week. */
  setWeekLocked: (locked: boolean) => Promise<void>;
}

export function useHoursReport(
  enabled = true,
  options: UseHoursReportOptions = {},
): UseHoursReportResult {
  const {
    branches,
    loading: branchesLoading,
    error: branchesError,
  } = useBranches(enabled);
  const { employees, error: employeesError } = useEmployees(enabled);

  const [today] = useState(todayISO);
  const [weekStartMonday, setWeekStartMonday] = useState(() =>
    // Opened cold, the report lands on the current week, like the roster
    // (CLAUDE.md ruling 2026-09-22).
    safeWeekStart(options.weekStartMonday),
  );
  const [selectedBranchId, setBranchId] = useState<string | null>(
    options.branchId ?? null,
  );
  // On web the branch is in the address bar and can be anything. An id no
  // branch has would otherwise stick, leaving a permanently empty report.
  const branchId =
    (branches.some((b) => b.id === selectedBranchId) ? selectedBranchId : null) ??
    branches[0]?.id ??
    null;

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [lock, setLock] = useState<WeekLock | null>(null);
  const [profileNames, setProfileNames] = useState<Record<string, string>>({});

  const weekKey = `${branchId ?? ''}|${weekStartMonday}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [weekError, setWeekError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loading =
    enabled && (branchesLoading || (branchId !== null && loadedKey !== weekKey));

  const error =
    branchesError ??
    (enabled && !branchesLoading && branches.length === 0
      ? 'No branches found. Check that the branches table is seeded and readable.'
      : null) ??
    weekError ??
    employeesError;

  // Same staleness machinery as useRoster: a slow response for a week the
  // manager has already left is dropped, fetches run one at a time, and a
  // change streamed in mid-fetch triggers one more pass — the snapshot that
  // just replaced state may predate it.
  const wantedKey = useRef<string | null>(null);
  const fetchQueue = useRef<Promise<void>>(Promise.resolve());
  const fetchInFlight = useRef(false);
  const missedDuringFetch = useRef(false);

  const loadWeek = useCallback(
    (branch: string, monday: ISODate): Promise<void> => {
      const key = `${branch}|${monday}`;
      const run = async (): Promise<void> => {
        if (wantedKey.current !== key) return;
        missedDuringFetch.current = false;
        fetchInFlight.current = true;
        try {
          const [rows, weekLock] = await Promise.all([
            assignmentsRepo.listWeek(monday),
            weekLocksRepo.get(branch, monday),
          ]);
          if (wantedKey.current !== key) return;
          setAssignments(rows);
          setLock(weekLock);
          setWeekError(null);
        } catch (e) {
          if (wantedKey.current !== key) return;
          setWeekError(message(e, 'Failed to load the hours for this week'));
          return;
        } finally {
          fetchInFlight.current = false;
          if (wantedKey.current === key) setLoadedKey(key);
        }
        if (missedDuringFetch.current) return run();
      };
      const queued = fetchQueue.current.then(run);
      fetchQueue.current = queued;
      return queued;
    },
    [],
  );

  useEffect(() => {
    if (!enabled || !branchId) return;
    wantedKey.current = `${branchId}|${weekStartMonday}`;
    void loadWeek(branchId, weekStartMonday);
    return () => {
      wantedKey.current = null;
    };
  }, [enabled, branchId, weekStartMonday, loadWeek]);

  // Manager names change about never, so they are fetched once rather than
  // per week. A failure is not surfaced: it costs the "Finalised by" name and
  // nothing else, and an error banner over correct hours would mislead.
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    profilesRepo
      .listNames()
      .then((names) => {
        if (active) setProfileNames(names);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled]);

  const refresh = useCallback(async () => {
    if (!enabled || !branchId) return;
    await loadWeek(branchId, weekStartMonday);
  }, [enabled, branchId, weekStartMonday, loadWeek]);

  // ---- Live sync -----------------------------------------------------------

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');

  const scopeRef = useRef({ branchId: branchId ?? '', weekStartMonday });
  useEffect(() => {
    scopeRef.current = { branchId: branchId ?? '', weekStartMonday };
  }, [branchId, weekStartMonday]);

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return;

    const noteChange = () => {
      if (fetchInFlight.current) missedDuringFetch.current = true;
    };

    return subscribeRosterChanges({
      onAssignment: (change) => {
        noteChange();
        setAssignments((prev) =>
          applyAssignmentChange(prev, change, scopeRef.current.weekStartMonday),
        );
      },
      onDayOverride: () => {
        // Hours don't move when a day opens or closes — only when the shifts
        // on it do, which arrives as its own assignment change.
      },
      onDayNote: () => {
        // Notes never appear in the hours report (ruling 2026-09-26).
      },
      onWeekLock: (change) => {
        noteChange();
        setLock((prev) => applyWeekLockChange(prev, change, scopeRef.current));
      },
      onStatus: (status) => {
        setSyncStatus(status);
        // Nothing committed while the channel was down was streamed.
        if (status === 'live') {
          if (fetchInFlight.current) missedDuringFetch.current = true;
          else void refreshRef.current();
        }
      },
    });
  }, [enabled]);

  // ---- Finalize / unlock ---------------------------------------------------

  const setWeekLocked = useCallback(
    async (locked: boolean) => {
      if (!branchId) return;
      setActionError(null);
      setBusy(true);
      try {
        const row = await weekLocksRepo.setLocked(
          branchId,
          weekStartMonday,
          locked,
        );
        // Apply through the same path a streamed change takes, so a lock for a
        // week the manager has since left is dropped rather than shown.
        setLock((prev) =>
          applyWeekLockChange(prev, { kind: 'upsert', row }, scopeRef.current),
        );
      } catch (e) {
        // Nothing was applied optimistically, so there is nothing to undo —
        // and restoring a snapshot here would discard whatever another
        // manager's change streamed in while the write was in flight.
        setActionError(
          message(
            e,
            locked
              ? 'Could not finalise this week.'
              : 'Could not unlock this week.',
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [branchId, weekStartMonday],
  );

  const branchNames = useMemo(
    () => Object.fromEntries(branches.map((b) => [b.id, b.name])),
    [branches],
  );

  const report = useMemo(
    () =>
      buildHoursReport({
        branchId: branchId ?? '',
        weekStartMonday,
        assignments,
        employees,
      }),
    [branchId, weekStartMonday, assignments, employees],
  );

  const locked = lock?.locked ?? false;

  return {
    branches,
    branchId,
    branchName: branchNames[branchId ?? ''] ?? '',
    setBranchId,

    weekStartMonday,
    today,
    isCurrentWeek: weekStartMonday === weekStart(today),
    goToPreviousWeek: () => setWeekStartMonday((w) => addWeeks(w, -1)),
    goToNextWeek: () => setWeekStartMonday((w) => addWeeks(w, 1)),
    goToCurrentWeek: () => setWeekStartMonday(weekStart(todayISO())),

    report,
    locked,
    lockedByName: lock?.lockedBy ? (profileNames[lock.lockedBy] ?? null) : null,
    lockedAtDate: localDateOf(lock?.lockedAt ?? null),
    weekHasEnded: hasWeekEnded(weekStartMonday, today),
    syncStatus,

    loading,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    busy,

    refresh,
    setWeekLocked,
  };
}
