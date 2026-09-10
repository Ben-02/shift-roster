import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import type { Employee } from '@/domain';

interface Props {
  employee: Employee;
  /** Opens the edit sheet. */
  onPress: () => void;
  /** Shown on inactive rows so bringing someone back is a single tap. */
  onReactivate?: () => void;
  busy?: boolean;
}

/** One staff member in the list. Whole row is the touch target. */
export function EmployeeRow({ employee, onPress, onReactivate, busy }: Props) {
  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={styles.main}
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${employee.name}`}
      >
        <Text
          style={[styles.name, !employee.active && styles.nameInactive]}
          numberOfLines={1}
        >
          {employee.name}
        </Text>
        {!employee.active && <Text style={styles.badge}>{employee.department}</Text>}
      </TouchableOpacity>

      {onReactivate && (
        <TouchableOpacity
          style={styles.action}
          onPress={onReactivate}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Reactivate ${employee.name}`}
        >
          <Text style={styles.actionText}>Reactivate</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingVertical: 8,
  },
  name: { fontSize: 17, color: '#111', flexShrink: 1 },
  nameInactive: { color: '#999' },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    color: '#888',
    backgroundColor: '#F2F2F2',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  action: { paddingHorizontal: 12, paddingVertical: 16 },
  actionText: { fontSize: 15, fontWeight: '600', color: '#208AEF' },
});
