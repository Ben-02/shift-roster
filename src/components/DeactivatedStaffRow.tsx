import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import type { Employee } from '@/domain';

interface Props {
  employee: Employee;
  formerBranches: string[];
  /** Never rostered — the only case Delete is offered for. */
  canDelete: boolean;
  confirmingDelete: boolean;
  busy: boolean;
  onReactivate: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

/**
 * One deactivated staff member: name, department, former branches, with
 * Reactivate always and Delete only for someone never rostered.
 *
 * Reactivate needs no confirm — it destroys nothing. Delete confirms inline
 * (Alert is a no-op on the web build) and says plainly that it is permanent,
 * so it can never be mistaken for deactivate or remove-from-branch.
 */
export function DeactivatedStaffRow({
  employee,
  formerBranches,
  canDelete,
  confirmingDelete,
  busy,
  onReactivate,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.main}>
          <Text style={styles.name} numberOfLines={1}>
            {employee.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {employee.department}
            {formerBranches.length > 0
              ? ` · was at ${formerBranches.join(' and ')}`
              : ''}
          </Text>
        </View>
        {canDelete && !confirmingDelete && (
          <TouchableOpacity
            style={styles.action}
            onPress={onAskDelete}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${employee.name}`}
          >
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.action}
          onPress={onReactivate}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Reactivate ${employee.name}`}
        >
          {busy && !confirmingDelete ? (
            <ActivityIndicator color="#208AEF" />
          ) : (
            <Text style={styles.actionText}>Reactivate</Text>
          )}
        </TouchableOpacity>
      </View>

      {confirmingDelete && (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>
            Delete {employee.name} permanently? They have never been rostered,
            so nothing else is lost. This can’t be undone.
          </Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity
              style={styles.cancel}
              onPress={onCancelDelete}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.danger}
              onPress={onConfirmDelete}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.dangerText}>Delete permanently</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: 1, borderBottomColor: '#F0F0F0', paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  main: { flex: 1, paddingVertical: 8, gap: 2 },
  name: { fontSize: 17, color: '#555' },
  meta: { fontSize: 13, color: '#999' },
  action: { paddingHorizontal: 10, paddingVertical: 16, minWidth: 44, alignItems: 'center' },
  actionText: { fontSize: 15, fontWeight: '600', color: '#208AEF' },
  deleteText: { fontSize: 15, fontWeight: '600', color: '#C0261C' },
  confirm: {
    backgroundColor: '#FDECEA',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    marginBottom: 8,
  },
  confirmText: { color: '#8A1F17', fontSize: 14, lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  cancel: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D9A19B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: '#666', fontSize: 15, fontWeight: '600' },
  danger: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
