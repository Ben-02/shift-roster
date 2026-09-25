import { StyleSheet, Text, TouchableOpacity } from 'react-native';

import type { Employee } from '@/domain';

interface Props {
  employee: Employee;
  /** Opens the edit sheet. */
  onPress: () => void;
}

/** One active staff member in the list. Whole row is the touch target. */
export function EmployeeRow({ employee, onPress }: Props) {
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${employee.name}`}
    >
      <Text style={styles.name} numberOfLines={1}>
        {employee.name}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  name: { fontSize: 17, color: '#111', flexShrink: 1 },
});
