import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  addWeeks,
  applyAssignmentChange,
  applyDayNoteChange,
  applyDayOverrideChange,
  applyWeekLockChange,
  buildWeekGrid,
  copyWeekPlan,
  hasWeekEnded,
  isTempId,
  isValidDayNote,
  isValidShiftNote,
  MAX_DAY_NOTE_LENGTH,
  MAX_SHIFT_NOTE_LENGTH,
  newAssignmentDraft,
  normalizeDayNote,
  normalizeShiftNote,
  SERVICES,
  TEMP_ID_PREFIX,
  weekShiftCount,
  weekStart,
  type Assignment,
  type AssignmentDraft,
  type AssignmentPatch,
  type Branch,
  type CopyWeekPlan,
  type DayModel,
  type DayNote,
  type DayOverride,
  type Employee,
  type ISODate,
  type Service,
  type WeekLock,
} from '@/domain';
import { assignmentsRepo } from '@/services/assignmentsRepo';
import { dayNotesRepo } from '@/services/dayNotesRepo';
import { dayOverridesRepo } from '@/services/dayOverridesRepo';
import {
  subscribeRosterChanges,
  type SyncStatus,
} from '@/services/rosterRealtime';
import { weekLocksRepo } from '@/services/weekLocksRepo';

import { useBranches } from './useBranches';
import { useEmployees } from './useEmployees';

/**
 * Roster ViewModel. Owns the selected branch and pay week, the week's rows,
 * and every mutation the grid and the assignment sheet can make.
 *
 * Writes are optimistic: a new chip appears immediately under a temporary id
 * and is swapped for the row the server returns, or rolled back on failure.
 *
 * Live sync: one Realtime subscription streams every change to assignments,
 * day_overrides, day_notes and week_locks, and each is folded into local state by the
 * domain's apply* functions (last write wins per row). Week fetches are
 * serialised, and a change that lands while a fetch is in flight triggers one
 * more fetch afterwards — the fetch's snapshot may predate it, and the snapshot
 * replaces state when it arrives. Every (re)join refetches too, since nothing
 * committed while the channel was down was streamed. Focus and pull-to-refresh
 * remain as the manual fallback.
 */

const LOCKED_MESSAGE =
  'This week is finalised. Unlock it before editing.';

function message(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/**
 * Today in the device's own calendar — the roster's "current week" must follow
 * the manager's local day, not UTC. Clock access is why this lives here and
 * not in the (pure) domain layer.
 */
function todayISO(): ISODate {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface UseRosterResult {
  branches: Branch[];
  branchId: string | null;
  branchName: string;
  setBranchId: (id: string) => void;

  /** Monday of the displayed pay week. */
  weekStartMonday: ISODate;
  today: ISODate;
  isCurrentWeek: boolean;
  /** Today has reached the week's Sunday — its shifts may be hours to pay. */
  weekEnded: boolean;
  goToPreviousWeek: () => void;
  goToNextWeek: () => void;
  goToCurrentWeek: () => void;

  /** Seven days, Mon→Sun — what the screen draws. */
  days: DayModel[];
  shiftCount: number;
  employees: Employee[];
  /** The week's rows across both branches, for the assign sheet's annotations. */
  assignments: Assignment[];
  locked: boolean;
  /** Whether other managers' edits are streaming in. */
  syncStatus: SyncStatus;

  loading: boolean;
  error: string | null;
  /** Last failed mutation, shown inline and dismissable. */
  actionError: string | null;
  clearActionError: () => void;
  busy: boolean;

  refresh: () => Promise<void>;
  assign: (employee: Employee, date: ISODate, service: Service) => Promise<void>;
  assignWholeDay: (employee: Employee, date: ISODate) => Promise<void>;
  unassign: (assignmentId: string) => Promise<void>;
  editAssignment: (id: string, patch: AssignmentPatch) => Promise<void>;
  openDay: (date: ISODate) => Promise<void>;
  /** Deletes the day's shifts and closes it, atomically. Returns how many went. */
  closeDay: (date: ISODate) => Promise<number>;
  /** Builds the copy-last-week summary. Writes nothing. */
  previewCopyLastWeek: () => Promise<CopyWeekPlan>;
  /** Runs a previewed plan. Returns how many rows were actually inserted. */
  commitCopy: (plan: CopyWeekPlan) => Promise<number>;
  /** Save or clear (blank) one day's note. Resolves false if it failed. */
  saveDayNote: (date: ISODate, text: string) => Promise<boolean>;
  /**
   * Remove every shift this branch has this week, atomically. `expected` is
   * the count the confirm showed; the server refuses if it no longer matches.
   * Resolves to how many were removed, or null if nothing was.
   */
  resetWeek: (expected: number) => Promise<number | null>;
}

export function useRoster(enabled = true): UseRosterResult {
  // The branch and staff lists are not optional context: without a branch there
  // is nothing to draw and every control is inert, so their loading and failure
  // states have to reach the screen rather than being dropped here.
  const {
    branches,
    loading: branchesLoading,
    error: branchesError,
  } = useBranches(enabled);
  const {
    employees,
    error: employeesError,
    refresh: refreshEmployees,
  } = useEmployees(enabled);

  const [today] = useState(todayISO);
  const [weekStartMonday, setWeekStartMonday] = useState(() =>
    weekStart(todayISO()),
  );
  const [selectedBranchId, setBranchId] = useState<string | null>(null);
  // Derived, not stored: the first branch stands in until someone picks one,
  // so there is no effect syncing state to state.
  const branchId = selectedBranchId ?? branches[0]?.id ?? null;

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [overrides, setOverrides] = useState<DayOverride[]>([]);
  const [dayNotes, setDayNotes] = useState<DayNote[]>([]);
  const [lock, setLock] = useState<WeekLock | null>(null);

  // Which (branch, week) the loaded rows belong to. Comparing it with the
  // current one derives `loading` without setting state in an effect body.
  const weekKey = `${branchId ?? ''}|${weekStartMonday}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [weekError, setWeekError] = useState<string | null>(null);

  const loading =
    enabled && (branchesLoading || (branchId !== null && loadedKey !== weekKey));

  /**
   * Branch problems come first: they are why there is no roster at all. A
   * successful but empty branch list is a failure too — the app cannot work
   * without one, and silently drawing an empty week would hide the cause.
   */
  const error =
    branchesError ??
    (enabled && !branchesLoading && branches.length === 0
      ? 'No branches found. Check that the branches table is seeded and readable.'
      : null) ??
    weekError ??
    employeesError;
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Mirrors of state for rollback, so mutations don't have to depend on (and
  // be rebuilt by) every data change.
  const assignmentsRef = useRef<Assignment[]>([]);
  const overridesRef = useRef<DayOverride[]>([]);
  const dayNotesRef = useRef<DayNote[]>([]);
  useEffect(() => {
    assignmentsRef.current = assignments;
  }, [assignments]);
  useEffect(() => {
    overridesRef.current = overrides;
  }, [overrides]);
  useEffect(() => {
    dayNotesRef.current = dayNotes;
  }, [dayNotes]);

  const tempCounter = useRef(0);
  const mintTempId = () => `${TEMP_ID_PREFIX}${(tempCounter.current += 1)}`;

  const locked = lock?.locked ?? false;

  const fetchWeek = useCallback(
    async (branch: string, monday: ISODate) =>
      Promise.all([
        assignmentsRepo.listWeek(monday),
        dayOverridesRepo.listWeek(branch, monday),
        weekLocksRepo.get(branch, monday),
        dayNotesRepo.listWeek(branch, monday),
      ]),
    [],
  );

  // The (branch, week) the screen wants right now, or null once unmounted. A
  // fetch applies its result only if this still matches the key it was started
  // for, so a slow response for a week the manager has already left is dropped.
  const wantedKey = useRef<string | null>(null);
  // Fetches run one at a time so "an event arrived during this fetch" has a
  // single, unambiguous meaning.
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
          const [a, o, l, n] = await fetchWeek(branch, monday);
          if (wantedKey.current !== key) return;
          setAssignments(a);
          setOverrides(o);
          setLock(l);
          setDayNotes(n);
          setWeekError(null);
        } catch (e) {
          if (wantedKey.current !== key) return;
          setWeekError(message(e, 'Failed to load the roster'));
          return;
        } finally {
          fetchInFlight.current = false;
          // Marked loaded either way: on failure the error replaces the spinner.
          if (wantedKey.current === key) setLoadedKey(key);
        }
        // A change streamed in while the query ran may postdate its snapshot,
        // which has just replaced state. Go again; the next pass is complete.
        if (missedDuringFetch.current) return run();
      };
      const queued = fetchQueue.current.then(run);
      fetchQueue.current = queued;
      return queued;
    },
    [fetchWeek],
  );

  // Load whenever the branch or week changes. Rows from the previous week are
  // simply outside the new week's dates, so the grid draws empty while this
  // runs rather than flashing the wrong week's shifts.
  useEffect(() => {
    if (!enabled || !branchId) return;
    wantedKey.current = `${branchId}|${weekStartMonday}`;
    void loadWeek(branchId, weekStartMonday);
    return () => {
      wantedKey.current = null;
    };
  }, [enabled, branchId, weekStartMonday, loadWeek]);

  const refreshWeek = useCallback(async () => {
    if (!enabled || !branchId) return;
    await loadWeek(branchId, weekStartMonday);
  }, [enabled, branchId, weekStartMonday, loadWeek]);

  /**
   * Refetch everything the screen shows, staff included. The Staff screen keeps
   * its OWN copy of the employee list and this screen stays mounted behind it,
   * so someone added over there would never reach the assignment picker if the
   * week were refreshed on its own.
   */
  const refresh = useCallback(async () => {
    if (!enabled) return;
    await Promise.all([refreshEmployees(), refreshWeek()]);
  }, [enabled, refreshEmployees, refreshWeek]);

  // Refetch on returning to the roster — most often from adding staff. The
  // mount load has already run on the first focus, so only later ones refetch.
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  const hasFocused = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocused.current) {
        hasFocused.current = true;
        return;
      }
      void refreshRef.current();
    }, []),
  );

  // ---- Live sync -----------------------------------------------------------

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');

  // The subscription outlives any one branch or week, so its handlers read the
  // current scope from a ref rather than closing over it.
  const scopeRef = useRef({ branchId: branchId ?? '', weekStartMonday });
  useEffect(() => {
    scopeRef.current = { branchId: branchId ?? '', weekStartMonday };
  }, [branchId, weekStartMonday]);

  const refreshWeekRef = useRef(refreshWeek);
  useEffect(() => {
    refreshWeekRef.current = refreshWeek;
  }, [refreshWeek]);

  useEffect(() => {
    if (!enabled) return;

    /** Fold a change in now, and note it if a fetch could still overwrite it. */
    const noteChange = () => {
      if (fetchInFlight.current) missedDuringFetch.current = true;
    };
    /** Fetch again — folded into the running fetch's follow-up if there is one. */
    const requestRefetch = () => {
      if (fetchInFlight.current) missedDuringFetch.current = true;
      else void refreshWeekRef.current();
    };

    return subscribeRosterChanges({
      onAssignment: (change) => {
        noteChange();
        setAssignments((prev) =>
          applyAssignmentChange(prev, change, scopeRef.current.weekStartMonday),
        );
      },
      onDayOverride: (change) => {
        noteChange();
        setOverrides((prev) =>
          applyDayOverrideChange(prev, change, scopeRef.current),
        );
      },
      onDayNote: (change) => {
        noteChange();
        setDayNotes((prev) => applyDayNoteChange(prev, change, scopeRef.current));
      },
      onWeekLock: (change) => {
        noteChange();
        setLock((prev) => applyWeekLockChange(prev, change, scopeRef.current));
      },
      onStatus: (status) => {
        setSyncStatus(status);
        // Nothing committed while the channel was down was streamed, and the
        // first join may postdate the mount fetch's snapshot. Catch up.
        if (status === 'live') requestRefetch();
      },
    });
  }, [enabled]);

  /** Guard every mutation: a finalised week is read-only (server enforces too). */
  const blockedByLock = useCallback(() => {
    if (!locked) return false;
    setActionError(LOCKED_MESSAGE);
    return true;
  }, [locked]);

  /**
   * Swap optimistic rows for the ones the server wrote. The stream may have
   * delivered those same rows already (and retired the temp chips with them),
   * so incoming ids are dropped from `prev` first — never appended twice.
   */
  const replaceRows = useCallback(
    (tempIds: string[], rows: Assignment[]) => {
      const ids = rows.map((r) => r.id);
      setAssignments((prev) => [
        ...prev.filter((a) => !tempIds.includes(a.id) && !ids.includes(a.id)),
        ...rows,
      ]);
    },
    [],
  );

  const dropRows = useCallback((tempIds: string[]) => {
    setAssignments((prev) => prev.filter((a) => !tempIds.includes(a.id)));
  }, []);

  /** Insert drafts optimistically, then reconcile with what the server wrote. */
  const createDrafts = useCallback(
    async (drafts: AssignmentDraft[], fallback: string) => {
      if (drafts.length === 0) return;
      const optimistic = drafts.map((draft) => ({
        ...draft,
        id: mintTempId(),
      }));
      const tempIds = optimistic.map((a) => a.id);
      setAssignments((prev) => [...prev, ...optimistic]);
      setBusy(true);
      try {
        const rows =
          drafts.length === 1
            ? [await assignmentsRepo.create(drafts[0])]
            : await assignmentsRepo.createMany(drafts);
        replaceRows(tempIds, rows);
      } catch (e) {
        dropRows(tempIds);
        setActionError(message(e, fallback));
      } finally {
        setBusy(false);
      }
    },
    [dropRows, replaceRows],
  );

  const assign = useCallback(
    async (employee: Employee, date: ISODate, service: Service) => {
      if (!branchId || blockedByLock()) return;
      setActionError(null);
      await createDrafts(
        [newAssignmentDraft(branchId, employee, date, service)],
        `Could not roster ${employee.name}.`,
      );
    },
    [branchId, blockedByLock, createDrafts],
  );

  const assignWholeDay = useCallback(
    async (employee: Employee, date: ISODate) => {
      if (!branchId || blockedByLock()) return;
      setActionError(null);
      // Whole day = lunch + dinner (CLAUDE.md). Skip a service the person is
      // already on so the second half still lands.
      const drafts = SERVICES.filter(
        (service) =>
          !assignmentsRef.current.some(
            (a) =>
              a.branchId === branchId &&
              a.date === date &&
              a.service === service &&
              a.employeeId === employee.id,
          ),
      ).map((service) => newAssignmentDraft(branchId, employee, date, service));

      await createDrafts(drafts, `Could not roster ${employee.name}.`);
    },
    [branchId, blockedByLock, createDrafts],
  );

  const unassign = useCallback(
    async (assignmentId: string) => {
      if (blockedByLock() || isTempId(assignmentId)) return;
      setActionError(null);
      const removed = assignmentsRef.current.find((a) => a.id === assignmentId);
      if (!removed) return;
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      setBusy(true);
      try {
        await assignmentsRepo.remove(assignmentId);
      } catch (e) {
        setAssignments((prev) =>
          prev.some((a) => a.id === removed.id) ? prev : [...prev, removed],
        );
        setActionError(message(e, 'Could not remove that shift.'));
      } finally {
        setBusy(false);
      }
    },
    [blockedByLock],
  );

  const editAssignment = useCallback(
    async (id: string, rawPatch: AssignmentPatch) => {
      if (blockedByLock() || isTempId(id)) return;
      setActionError(null);
      // Notes are saved exactly as the chip and sheet will show them: trimmed,
      // one paragraph, blank as no note (src/domain/notes.ts).
      const patch =
        rawPatch.notes === undefined
          ? rawPatch
          : { ...rawPatch, notes: normalizeShiftNote(rawPatch.notes) };
      if (!isValidShiftNote(patch.notes)) {
        setActionError(
          `A shift note can be at most ${MAX_SHIFT_NOTE_LENGTH} characters.`,
        );
        return;
      }
      const before = assignmentsRef.current.find((a) => a.id === id);
      if (!before) return;
      setAssignments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      );
      setBusy(true);
      try {
        const row = await assignmentsRepo.update(id, patch);
        setAssignments((prev) => prev.map((a) => (a.id === id ? row : a)));
      } catch (e) {
        setAssignments((prev) => prev.map((a) => (a.id === id ? before : a)));
        setActionError(message(e, 'Could not save that change.'));
      } finally {
        setBusy(false);
      }
    },
    [blockedByLock],
  );

  const openDay = useCallback(
    async (date: ISODate) => {
      if (!branchId || blockedByLock()) return;
      setActionError(null);
      const before = overridesRef.current;
      setOverrides([
        ...before.filter((o) => !(o.branchId === branchId && o.date === date)),
        { branchId, date, isOpen: true },
      ]);
      setBusy(true);
      try {
        await dayOverridesRepo.open(branchId, date);
      } catch (e) {
        setOverrides(before);
        setActionError(message(e, 'Could not open that day.'));
      } finally {
        setBusy(false);
      }
    },
    [branchId, blockedByLock],
  );

  const closeDay = useCallback(
    async (date: ISODate) => {
      if (!branchId || blockedByLock()) return 0;
      setActionError(null);
      setBusy(true);
      try {
        // One server-side transaction: the day's shifts are deleted and the
        // override written together, so this can never half-apply.
        const removed = await dayOverridesRepo.close(branchId, date);
        setAssignments((prev) =>
          prev.filter((a) => !(a.branchId === branchId && a.date === date)),
        );
        setOverrides((prev) => [
          ...prev.filter((o) => !(o.branchId === branchId && o.date === date)),
          { branchId, date, isOpen: false },
        ]);
        return removed;
      } catch (e) {
        setActionError(message(e, 'Could not close that day.'));
        return 0;
      } finally {
        setBusy(false);
      }
    },
    [branchId, blockedByLock],
  );

  const previewCopyLastWeek = useCallback(async (): Promise<CopyWeekPlan> => {
    if (!branchId) throw new Error('No branch selected.');
    const sourceWeekStart = addWeeks(weekStartMonday, -1);
    const sourceAssignments = await assignmentsRepo.listWeek(sourceWeekStart);
    return copyWeekPlan({
      branchId,
      sourceWeekStart,
      targetWeekStart: weekStartMonday,
      sourceAssignments,
      targetAssignments: assignmentsRef.current,
      targetOverrides: overridesRef.current,
      employees,
    });
  }, [branchId, weekStartMonday, employees]);

  const commitCopy = useCallback(
    async (plan: CopyWeekPlan) => {
      if (!branchId || blockedByLock() || plan.rows.length === 0) return 0;
      setActionError(null);
      setBusy(true);
      try {
        const rows = await assignmentsRepo.createMany(plan.rows);
        replaceRows([], rows);
        return rows.length;
      } catch (e) {
        setActionError(message(e, 'Could not copy last week.'));
        return 0;
      } finally {
        setBusy(false);
      }
    },
    [branchId, blockedByLock, replaceRows],
  );

  const saveDayNote = useCallback(
    async (date: ISODate, text: string) => {
      if (!branchId || blockedByLock()) return false;
      setActionError(null);
      const note = normalizeDayNote(text);
      if (!isValidDayNote(note)) {
        setActionError(
          `A day note can be at most ${MAX_DAY_NOTE_LENGTH} characters.`,
        );
        return false;
      }
      const before = dayNotesRef.current;
      const others = before.filter(
        (n) => !(n.branchId === branchId && n.date === date),
      );
      setDayNotes(note ? [...others, { branchId, date, note }] : others);
      setBusy(true);
      try {
        await dayNotesRepo.save(branchId, date, note);
        return true;
      } catch (e) {
        setDayNotes(before);
        setActionError(message(e, 'Could not save the day note.'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [branchId, blockedByLock],
  );

  const resetWeek = useCallback(
    async (expected: number) => {
      if (!branchId || blockedByLock()) return null;
      setActionError(null);
      setBusy(true);
      try {
        // One server-side transaction, all or nothing. Not optimistic: it
        // cannot be undone, so the grid changes only once it has happened.
        const removed = await assignmentsRepo.resetWeek(
          branchId,
          weekStartMonday,
          expected,
        );
        setAssignments((prev) =>
          prev.filter(
            (a) =>
              !(a.branchId === branchId && weekStart(a.date) === weekStartMonday),
          ),
        );
        return removed;
      } catch (e) {
        setActionError(message(e, 'Could not reset this week.'));
        // Whatever made it fail (most often another manager's edit), show the
        // week as it really is now.
        void refreshWeekRef.current();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [branchId, blockedByLock, weekStartMonday],
  );

  const branchNames = useMemo(
    () => Object.fromEntries(branches.map((b) => [b.id, b.name])),
    [branches],
  );

  const days = useMemo(
    () =>
      buildWeekGrid({
        branchId: branchId ?? '',
        weekStartMonday,
        assignments,
        overrides,
        dayNotes,
        employees,
        branchNames,
      }),
    [
      branchId,
      weekStartMonday,
      assignments,
      overrides,
      dayNotes,
      employees,
      branchNames,
    ],
  );

  return {
    branches,
    branchId,
    branchName: branchNames[branchId ?? ''] ?? '',
    setBranchId,

    weekStartMonday,
    today,
    isCurrentWeek: weekStartMonday === weekStart(today),
    weekEnded: hasWeekEnded(weekStartMonday, today),
    goToPreviousWeek: () => setWeekStartMonday((w) => addWeeks(w, -1)),
    goToNextWeek: () => setWeekStartMonday((w) => addWeeks(w, 1)),
    goToCurrentWeek: () => setWeekStartMonday(weekStart(todayISO())),

    days,
    shiftCount: weekShiftCount(days),
    employees,
    assignments,
    locked,
    syncStatus,

    loading,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    busy,

    refresh,
    assign,
    assignWholeDay,
    unassign,
    editAssignment,
    openDay,
    closeDay,
    previewCopyLastWeek,
    commitCopy,
    saveDayNote,
    resetWeek,
  };
}
