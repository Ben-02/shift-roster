import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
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

import { BranchSwitcher } from '@/components/BranchSwitcher';
import {
  FinalizeWeekSheet,
  type FinalizeMode,
} from '@/components/FinalizeWeekSheet';
import { HoursRow } from '@/components/HoursRow';
import { WeekNavigator } from '@/components/WeekNavigator';
import {
  formatDayAndDate,
  formatHours,
  formatPeopleCount,
  formatShiftCount,
  type ISODate,
} from '@/domain';
import { useAuth } from '@/hooks/useAuth';
import { useHoursReport } from '@/hooks/useHoursReport';

/** A route param arrives as string | string[] | undefined. */
function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Hours report (screen 4) — per branch, per pay week, per employee.
 *
 * Reached from the roster, carrying the branch and week it was looking at
 * (CLAUDE.md ruling 2026-09-22); opened cold it lands on the current week.
 * Every figure here belongs to ONE branch: switching branch replaces the
 * numbers, never adds to them, and there is no combined total anywhere.
 */
export default function Hours() {
  const { session, configured } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ branch?: string; week?: string }>();

  // Read once, at mount: after that the screen's own pickers own the choice,
  // and a re-render must not drag it back to where the roster was.
  const [initial] = useState(() => ({
    branchId: one(params.branch),
    weekStartMonday: one(params.week) as ISODate | undefined,
  }));

  const hours = useHoursReport(configured, initial);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<FinalizeMode | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  if (!session) {
    return <Redirect href="/login" />;
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await hours.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const { report } = hours;
  const subtitle = hours.loading
    ? 'Loading…'
    : `${hours.branchName}${hours.branchName ? ' · ' : ''}${formatShiftCount(
        report.shiftCount,
      )}`;

  const finalisedLine = [
    hours.lockedByName ? `Finalised by ${hours.lockedByName}` : 'Finalised',
    hours.lockedAtDate ? formatDayAndDate(hours.lockedAtDate) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerRow}>
          <Link href="/roster" asChild>
            <TouchableOpacity style={styles.navButton} accessibilityRole="button">
              <Text style={styles.navText}>‹ Roster</Text>
            </TouchableOpacity>
          </Link>
          <View style={styles.switcher}>
            <BranchSwitcher
              branches={hours.branches}
              value={hours.branchId}
              onChange={hours.setBranchId}
            />
          </View>
          {/* Balances the back link so the branch switcher stays centred. */}
          <View style={styles.navButton} />
        </View>

        <WeekNavigator
          weekStartMonday={hours.weekStartMonday}
          subtitle={subtitle}
          isCurrentWeek={hours.isCurrentWeek}
          onPrevious={hours.goToPreviousWeek}
          onNext={hours.goToNextWeek}
          onToday={hours.goToCurrentWeek}
        />

        {configured && hours.syncStatus === 'offline' && (
          <View style={styles.toolbar}>
            <View style={styles.spacer} />
            <TouchableOpacity
              style={styles.syncPill}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Live updates paused. Refresh now"
            >
              <Text style={styles.syncText}>⟳ Not live · tap to refresh</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {!configured ? (
          <Text style={styles.muted}>Supabase not configured.</Text>
        ) : (
          <>
            {hours.error && <Text style={styles.error}>{hours.error}</Text>}
            {hours.actionError && (
              <TouchableOpacity
                style={styles.actionError}
                onPress={hours.clearActionError}
                accessibilityRole="button"
                accessibilityLabel="Dismiss error"
              >
                <Text style={styles.actionErrorText}>{hours.actionError}</Text>
              </TouchableOpacity>
            )}

            {/*
              An open week's numbers are provisional and must say so
              (BUILD_PLAN §2, screen 4). A finalised week needs no banner — the
              bar below names who finalised it.
            */}
            {!hours.locked && !hours.loading && !hours.error && (
              <Text style={styles.openBanner}>
                Not finalised — these totals can still change.
              </Text>
            )}

            {hours.loading && (
              <ActivityIndicator color="#208AEF" style={styles.spinner} />
            )}

            {!hours.loading && report.rows.length === 0 && !hours.error && (
              <Text style={styles.empty}>
                No shifts rostered at {hours.branchName || 'this branch'} for
                this week.
              </Text>
            )}

            {report.rows.map((row) => (
              <HoursRow
                key={row.employeeId}
                row={row}
                expanded={expanded === row.employeeId}
                onToggle={() =>
                  setExpanded((current) =>
                    current === row.employeeId ? null : row.employeeId,
                  )
                }
              />
            ))}

            {report.rows.length > 0 && (
              <View style={styles.footer}>
                <Text style={styles.footerText}>
                  {hours.branchName ? `${hours.branchName} · ` : ''}
                  {formatPeopleCount(report.staffCount)} ·{' '}
                  {formatShiftCount(report.shiftCount)}
                </Text>
                <Text style={styles.footerTotal}>
                  {formatHours(report.totalHours)} h
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {configured && (
        <View style={[styles.bar, { paddingBottom: insets.bottom + 10 }]}>
          {hours.locked ? (
            <>
              <Text style={styles.barStatus} numberOfLines={1}>
                🔒 {finalisedLine}
              </Text>
              <TouchableOpacity
                style={styles.secondary}
                onPress={() => setConfirm('unlock')}
                disabled={hours.busy || hours.loading}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>Unlock week</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[
                styles.primary,
                (hours.busy || hours.loading || !hours.branchId) &&
                  styles.disabled,
              ]}
              onPress={() => setConfirm('finalise')}
              disabled={hours.busy || hours.loading || !hours.branchId}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>Finalise week</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {confirm && (
        <FinalizeWeekSheet
          mode={confirm}
          branchName={hours.branchName}
          weekStartMonday={hours.weekStartMonday}
          report={report}
          weekHasEnded={hours.weekHasEnded}
          busy={hours.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            void hours.setWeekLocked(confirm === 'finalise');
            setConfirm(null);
          }}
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
  navButton: { minWidth: 70, paddingVertical: 10 },
  navText: { fontSize: 15, fontWeight: '600', color: '#208AEF' },
  switcher: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  spacer: { flex: 1 },
  syncPill: {
    backgroundColor: '#FFF4E0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  syncText: { fontSize: 13, fontWeight: '600', color: '#9A6200' },
  content: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  spinner: { marginTop: 12 },
  muted: { fontSize: 15, color: '#999', paddingVertical: 8 },
  empty: { fontSize: 15, color: '#999', paddingVertical: 20 },
  error: { fontSize: 14, color: '#C0261C', paddingVertical: 8 },
  actionError: {
    backgroundColor: '#FDECEA',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  actionErrorText: { fontSize: 14, color: '#C0261C' },
  openBanner: {
    backgroundColor: '#FFF4E0',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#9A6200',
    marginBottom: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 14,
    gap: 8,
  },
  footerText: { flex: 1, fontSize: 14, color: '#666' },
  footerTotal: { fontSize: 19, fontWeight: '700', color: '#111' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    backgroundColor: '#fff',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  barStatus: { flex: 1, fontSize: 14, fontWeight: '600', color: '#666' },
  primary: {
    flex: 1,
    backgroundColor: '#208AEF',
    borderRadius: 10,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  secondary: {
    borderRadius: 10,
    height: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F2F2F2',
  },
  secondaryText: { color: '#333', fontSize: 15, fontWeight: '600' },
});
