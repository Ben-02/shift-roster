import { Link, Redirect } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AssignmentSheet, type SheetTarget } from '@/components/AssignmentSheet';
import { BranchSwitcher } from '@/components/BranchSwitcher';
import { CopyWeekSheet } from '@/components/CopyWeekSheet';
import { DayCard } from '@/components/DayCard';
import { ResetWeekSheet } from '@/components/ResetWeekSheet';
import { WeekNavigator } from '@/components/WeekNavigator';
import {
  addWeeks,
  formatShiftCount,
  type CopyWeekPlan,
  type ISODate,
} from '@/domain';
import { useAuth } from '@/hooks/useAuth';
import { useRoster } from '@/hooks/useRoster';

/** State of the copy-last-week flow: preview first, write only on confirm. */
interface CopyState {
  plan: CopyWeekPlan | null;
  error: string | null;
}

/**
 * The roster — the landing screen. Branch switcher and week navigator stay
 * pinned; the seven Mon–Sun day cards scroll beneath them.
 */
export default function Roster() {
  const { session, configured } = useAuth();
  const insets = useSafeAreaInsets();
  const roster = useRoster(configured);

  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [copy, setCopy] = useState<CopyState | null>(null);
  /**
   * The shift count the reset confirm promised, frozen when it opened. A live
   * edit arriving meanwhile must not silently change what is removed: the
   * server compares this number and removes nothing if it no longer matches.
   */
  const [resetCount, setResetCount] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const scrolledForWeek = useRef<string | null>(null);

  const branchNames = useMemo(
    () => Object.fromEntries(roster.branches.map((b) => [b.id, b.name])),
    [roster.branches],
  );

  if (!session) {
    return <Redirect href="/login" />;
  }

  /**
   * Land on today when the current week opens. Driven from the day card's own
   * layout rather than an effect: the cards are laid out again once the week's
   * rows arrive, and that is the first moment the offset is the real one.
   */
  function onDayLayout(date: ISODate, y: number) {
    if (roster.loading || !roster.isCurrentWeek || date !== roster.today) return;
    if (scrolledForWeek.current === roster.weekStartMonday) return;
    scrolledForWeek.current = roster.weekStartMonday;
    scrollRef.current?.scrollTo({ y: Math.max(y - 8, 0), animated: false });
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await roster.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function onCopyLastWeek() {
    setCopy({ plan: null, error: null });
    try {
      setCopy({ plan: await roster.previewCopyLastWeek(), error: null });
    } catch (e) {
      setCopy({
        plan: null,
        error: e instanceof Error ? e.message : 'Could not read last week.',
      });
    }
  }

  async function onConfirmReset() {
    if (resetCount === null) return;
    await roster.resetWeek(resetCount);
    setResetCount(null);
  }

  // Hours opens on exactly what the roster is showing, so nothing is re-picked.
  const hoursHref = {
    pathname: '/hours' as const,
    params: { branch: roster.branchId ?? '', week: roster.weekStartMonday },
  };

  // Staff opens on this branch's list; the switcher there can change it.
  const staffHref = {
    pathname: '/staff' as const,
    params: { branch: roster.branchId ?? '' },
  };

  const subtitle = roster.loading
    ? 'Loading…'
    : `${roster.branchName}${roster.branchName ? ' · ' : ''}${formatShiftCount(
        roster.shiftCount,
      )}`;

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerRow}>
          <Link href={staffHref} asChild>
            <TouchableOpacity style={styles.navButton} accessibilityRole="button">
              <Text style={styles.navText}>Staff</Text>
            </TouchableOpacity>
          </Link>
          <View style={styles.switcher}>
            <BranchSwitcher
              branches={roster.branches}
              value={roster.branchId}
              onChange={roster.setBranchId}
            />
          </View>
          <Link href="/settings" asChild>
            <TouchableOpacity
              style={navButtonRight}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Text style={styles.navText}>Account</Text>
            </TouchableOpacity>
          </Link>
        </View>

        <WeekNavigator
          weekStartMonday={roster.weekStartMonday}
          subtitle={subtitle}
          isCurrentWeek={roster.isCurrentWeek}
          onPrevious={roster.goToPreviousWeek}
          onNext={roster.goToNextWeek}
          onToday={roster.goToCurrentWeek}
        />

        <View style={styles.toolbar}>
          <TouchableOpacity
            style={styles.copyButton}
            onPress={onCopyLastWeek}
            disabled={roster.locked || roster.loading || !roster.branchId}
            accessibilityRole="button"
          >
            <Text
              style={[
                styles.copyText,
                (roster.locked || roster.loading) && styles.copyTextDisabled,
              ]}
            >
              ⧉ Copy last week
            </Text>
          </TouchableOpacity>
          <Link href={hoursHref} asChild>
            <TouchableOpacity style={styles.hoursButton} accessibilityRole="button">
              <Text style={styles.copyText}>Σ Hours</Text>
            </TouchableOpacity>
          </Link>
          <View style={styles.spacer} />
          {/*
            Live updates normally need no announcing; only their absence does.
            The socket reconnects on its own, and every rejoin refetches, so
            this is a heads-up with a manual catch-up behind it — not a
            recovery the manager has to perform.
          */}
          {configured && roster.syncStatus === 'offline' && (
            <TouchableOpacity
              style={styles.syncPill}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Live updates paused. Refresh now"
            >
              <Text style={styles.syncText}>⟳ Not live · tap to refresh</Text>
            </TouchableOpacity>
          )}
          {/*
            "Why is this read-only" and "show me the numbers" are the same
            question, so the pill goes where the answer is (CLAUDE.md ruling
            2026-09-22) — and it is the only route to Unlock.
          */}
          {roster.locked && (
            <Link href={hoursHref} asChild>
              <TouchableOpacity
                style={styles.lockPill}
                accessibilityRole="button"
                accessibilityLabel="Week finalised. Open the hours report"
              >
                <Text style={styles.lockText}>🔒 Finalised</Text>
              </TouchableOpacity>
            </Link>
          )}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 40 },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {!configured ? (
          <Text style={styles.muted}>Supabase not configured.</Text>
        ) : (
          <>
            {roster.error && <Text style={styles.error}>{roster.error}</Text>}
            {roster.actionError && (
              <TouchableOpacity
                style={styles.actionError}
                onPress={roster.clearActionError}
                accessibilityRole="button"
                accessibilityLabel="Dismiss error"
              >
                <Text style={styles.actionErrorText}>{roster.actionError}</Text>
              </TouchableOpacity>
            )}
            {roster.locked && (
              <Text style={styles.lockBanner}>
                This week is finalised — unlock it to make changes.
              </Text>
            )}
            {roster.loading && (
              <ActivityIndicator color="#208AEF" style={styles.spinner} />
            )}

            {/*
              Never draw a grid we cannot act on. With no branch every chip is
              inert — the assignment sheet has no branch to write to — yet a
              week of empty day cards looks perfectly normal, so a tap just
              does nothing. Show the reason instead.
            */}
            {!roster.branchId && !roster.loading && !roster.error && (
              <Text style={styles.error}>
                No branch available — the roster cannot load.
              </Text>
            )}

            {roster.branchId &&
              roster.days.map((day) => (
                <DayCard
                  key={day.date}
                  day={day}
                  isToday={day.date === roster.today}
                  readOnly={roster.locked}
                  busy={roster.busy}
                  onOpenDay={() => void roster.openDay(day.date)}
                  onCloseDay={() => void roster.closeDay(day.date)}
                  onAdd={(service, department) =>
                    setSheet({
                      mode: 'add',
                      date: day.date,
                      service,
                      department,
                    })
                  }
                  onPressChip={(chip) =>
                    setSheet({ mode: 'edit', assignmentId: chip.assignment.id })
                  }
                  onSaveNote={(text) => roster.saveDayNote(day.date, text)}
                  onLayoutY={(y) => onDayLayout(day.date, y)}
                />
              ))}

            {/*
              Reset lives at the very bottom, as far from Copy last week as the
              screen allows, and muted: it is rare and cannot be undone
              (ruling 2026-09-26). Not offered for a finalised week — the
              server rejects it there anyway — or when there is nothing to
              remove.
            */}
            {roster.branchId &&
              !roster.loading &&
              !roster.locked &&
              roster.shiftCount > 0 && (
                <TouchableOpacity
                  style={styles.resetLink}
                  onPress={() => setResetCount(roster.shiftCount)}
                  disabled={roster.busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.resetText}>Reset this week…</Text>
                </TouchableOpacity>
              )}
          </>
        )}
      </ScrollView>

      {sheet && roster.branchId && (
        <AssignmentSheet
          target={sheet}
          branchId={roster.branchId}
          branchNames={branchNames}
          employees={roster.employees}
          assignments={roster.assignments}
          readOnly={roster.locked}
          onClose={() => setSheet(null)}
          onAssign={roster.assign}
          onAssignWholeDay={roster.assignWholeDay}
          onUnassign={roster.unassign}
          onEdit={roster.editAssignment}
        />
      )}

      {copy && (
        <CopyWeekSheet
          branchName={roster.branchName}
          sourceWeekStart={addWeeks(roster.weekStartMonday, -1)}
          targetWeekStart={roster.weekStartMonday}
          plan={copy.plan}
          error={copy.error}
          busy={roster.busy}
          onCancel={() => setCopy(null)}
          onConfirm={() => {
            if (copy.plan) void roster.commitCopy(copy.plan);
            setCopy(null);
          }}
        />
      )}

      {resetCount !== null && (
        <ResetWeekSheet
          branchName={roster.branchName}
          weekStartMonday={roster.weekStartMonday}
          shiftCount={resetCount}
          weekHasEnded={roster.weekEnded}
          busy={roster.busy}
          onCancel={() => setResetCount(null)}
          onConfirm={() => void onConfirmReset()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  header: {
    paddingHorizontal: 12,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navButton: { minWidth: 62, paddingVertical: 10 },
  navButtonAlignRight: { alignItems: 'flex-end' },
  navText: { fontSize: 15, fontWeight: '600', color: '#208AEF' },
  switcher: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  copyButton: { paddingVertical: 8, paddingRight: 12 },
  hoursButton: { paddingVertical: 8, paddingRight: 12 },
  copyText: { fontSize: 15, fontWeight: '600', color: '#208AEF' },
  copyTextDisabled: { color: '#BBB' },
  spacer: { flex: 1 },
  lockPill: {
    backgroundColor: '#F2F2F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  syncPill: {
    backgroundColor: '#FFF4E0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginRight: 8,
  },
  syncText: { fontSize: 13, fontWeight: '600', color: '#9A6200' },
  lockText: { fontSize: 13, fontWeight: '600', color: '#666' },
  content: {
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 10,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  spinner: { marginTop: 8 },
  muted: { fontSize: 15, color: '#999', paddingVertical: 8 },
  error: { fontSize: 14, color: '#C0261C', paddingVertical: 8 },
  actionError: {
    backgroundColor: '#FDECEA',
    borderRadius: 10,
    padding: 12,
  },
  actionErrorText: { fontSize: 14, color: '#C0261C' },
  resetLink: {
    alignSelf: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
    marginTop: 12,
  },
  resetText: { fontSize: 14, color: '#C98A85' },
  lockBanner: {
    backgroundColor: '#F2F2F2',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#666',
  },
});

/**
 * A direct child of <Link asChild> must receive a SINGLE style object: expo-router
 * clones it through a Slot, and on web that slot rejects an array of styles.
 * Flattened once at module scope rather than per render.
 */
const navButtonRight = StyleSheet.flatten([
  styles.navButton,
  styles.navButtonAlignRight,
]);
