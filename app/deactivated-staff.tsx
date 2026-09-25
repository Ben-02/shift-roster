import { Redirect, router } from 'expo-router';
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

import { DeactivatedStaffRow } from '@/components/DeactivatedStaffRow';
import { useAuth } from '@/hooks/useAuth';
import { useDeactivatedStaff } from '@/hooks/useDeactivatedStaff';

/**
 * Deactivated staff, across both branches (CLAUDE.md ruling 2026-09-26).
 * Reached from the muted link at the bottom of the Staff screen.
 *
 * Reactivate is on every row and restores the person to the branch lists they
 * were on. Delete appears only for someone never rostered; anyone with shift
 * history stays deactivate-only, and the server refuses the rest regardless.
 */
export default function DeactivatedStaff() {
  const { session, configured } = useAuth();
  const insets = useSafeAreaInsets();
  const { rows, loading, error, refresh, reactivate, remove } =
    useDeactivatedStaff(configured);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  if (!session) {
    return <Redirect href="/login" />;
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function run(id: string, action: () => Promise<void>, fallback: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await action();
      setConfirmingDelete(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : fallback);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.back}
          onPress={() => {
            // Deep-linked on the web build there is no history to pop.
            if (router.canGoBack()) router.back();
            else router.replace('/staff');
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backText}>‹ Staff</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Deactivated staff</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 32 },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {!configured ? (
          <Text style={styles.muted}>Supabase not configured.</Text>
        ) : loading ? (
          <ActivityIndicator color="#208AEF" style={styles.spinner} />
        ) : (
          <>
            {error && <Text style={styles.error}>{error}</Text>}
            {actionError && <Text style={styles.error}>{actionError}</Text>}

            <Text style={styles.intro}>
              Both branches. Past shifts and hours are kept for everyone here.
            </Text>

            {rows.length === 0 && !error && (
              <Text style={styles.muted}>No deactivated staff.</Text>
            )}

            {rows.map(({ employee, formerBranches, canDelete }) => (
              <DeactivatedStaffRow
                key={employee.id}
                employee={employee}
                formerBranches={formerBranches}
                canDelete={canDelete}
                confirmingDelete={confirmingDelete === employee.id}
                busy={busyId === employee.id}
                onReactivate={() =>
                  run(
                    employee.id,
                    () => reactivate(employee.id),
                    `Could not reactivate ${employee.name}.`,
                  )
                }
                onAskDelete={() => setConfirmingDelete(employee.id)}
                onCancelDelete={() => setConfirmingDelete(null)}
                onConfirmDelete={() =>
                  run(
                    employee.id,
                    () => remove(employee.id),
                    `Could not delete ${employee.name}.`,
                  )
                }
              />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  back: { paddingVertical: 8, paddingRight: 8, minWidth: 72 },
  backText: { fontSize: 17, color: '#208AEF' },
  title: { fontSize: 20, fontWeight: '700', color: '#111' },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 4,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  spinner: { marginTop: 32 },
  intro: { fontSize: 14, color: '#888', paddingBottom: 4 },
  muted: { fontSize: 15, color: '#999', paddingVertical: 8 },
  error: { fontSize: 14, color: '#C0261C', paddingVertical: 8 },
});
