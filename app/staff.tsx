import { Link, Redirect, router, useLocalSearchParams } from 'expo-router';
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
import { EmployeeFormSheet } from '@/components/EmployeeFormSheet';
import { EmployeeRow } from '@/components/EmployeeRow';
import { DEPARTMENTS, type Employee } from '@/domain';
import { useAuth } from '@/hooks/useAuth';
import { useStaff } from '@/hooks/useStaff';

/** What the sheet is doing: adding someone new, or editing an existing row. */
type SheetState = { mode: 'add' } | { mode: 'edit'; employee: Employee };

/** A route param arrives as string | string[] | undefined. */
function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Staff (screen 5): one branch's staff list, opened on the branch the roster
 * was showing. Deactivated staff are on their own screen, behind the muted
 * link at the bottom (CLAUDE.md ruling 2026-09-26).
 */
export default function Staff() {
  const { session, configured } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ branch?: string }>();
  // Read once: after mount the switcher owns the choice.
  const [initialBranch] = useState(() => one(params.branch));
  const {
    branches,
    branchId,
    branchName,
    setBranchId,
    byDepartment,
    deactivatedCount,
    loading,
    error,
    refresh,
    addEmployee,
    updateEmployee,
    setEmployeeActive,
  } = useStaff(configured, initialBranch);
  const [sheet, setSheet] = useState<SheetState | null>(null);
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

  const totalHere = DEPARTMENTS.reduce(
    (sum, d) => sum + byDepartment[d].length,
    0,
  );

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.back}
          onPress={() => {
            // Deep-linking straight to /staff on the web build leaves no
            // history entry to pop.
            if (router.canGoBack()) router.back();
            else router.replace('/roster');
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Staff</Text>
        <TouchableOpacity
          style={styles.add}
          onPress={() => setSheet({ mode: 'add' })}
          accessibilityRole="button"
          accessibilityLabel="Add staff member"
        >
          <Text style={styles.addText}>+ Add</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.switcher}>
        <BranchSwitcher
          branches={branches}
          value={branchId}
          onChange={setBranchId}
        />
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

            {DEPARTMENTS.map((department) => {
              const staff = byDepartment[department];
              return (
                <View key={department} style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    {department} · {staff.length}
                  </Text>
                  {staff.length === 0 ? (
                    <Text style={styles.muted}>
                      No {department} staff at {branchName}.
                    </Text>
                  ) : (
                    staff.map((employee) => (
                      <EmployeeRow
                        key={employee.id}
                        employee={employee}
                        onPress={() => setSheet({ mode: 'edit', employee })}
                      />
                    ))
                  )}
                </View>
              );
            })}

            {totalHere === 0 && !error && (
              <Text style={styles.muted}>
                No staff at {branchName} yet — tap “+ Add” to add someone.
              </Text>
            )}

            {deactivatedCount > 0 && (
              <Link href="/deactivated-staff" asChild>
                <TouchableOpacity
                  style={styles.deactivatedLink}
                  accessibilityRole="link"
                >
                  <Text style={styles.deactivatedText}>
                    Deactivated staff ({deactivatedCount}) ›
                  </Text>
                </TouchableOpacity>
              </Link>
            )}
          </>
        )}
      </ScrollView>

      {sheet && (
        <EmployeeFormSheet
          employee={sheet.mode === 'edit' ? sheet.employee : null}
          branches={branches}
          currentBranchId={branchId}
          onClose={() => setSheet(null)}
          onSubmit={async (draft) => {
            if (sheet.mode === 'edit') {
              await updateEmployee(sheet.employee.id, draft);
            } else {
              await addEmployee(draft);
            }
          }}
          onDeactivate={async () => {
            if (sheet.mode === 'edit') {
              await setEmployeeActive(sheet.employee.id, false);
            }
          }}
        />
      )}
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
  add: { paddingVertical: 8, paddingLeft: 8, minWidth: 72, alignItems: 'flex-end' },
  addText: { fontSize: 17, fontWeight: '600', color: '#208AEF' },
  switcher: {
    paddingHorizontal: 16,
    paddingTop: 12,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  spinner: { marginTop: 32 },
  section: { paddingTop: 16 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#888',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  muted: { fontSize: 15, color: '#999', paddingVertical: 8 },
  error: { fontSize: 14, color: '#C0261C', paddingVertical: 8 },
  deactivatedLink: { marginTop: 24, paddingVertical: 14 },
  deactivatedText: { fontSize: 15, color: '#999' },
});
