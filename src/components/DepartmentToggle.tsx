import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { DEPARTMENTS, type Department } from '@/domain';

interface Props {
  value: Department;
  onChange: (department: Department) => void;
  disabled?: boolean;
}

/** FOH / BOH segmented control. Full-width halves — thumb-sized targets. */
export function DepartmentToggle({ value, onChange, disabled }: Props) {
  return (
    <View style={styles.row}>
      {DEPARTMENTS.map((department) => {
        const selected = department === value;
        return (
          <TouchableOpacity
            key={department}
            style={[styles.segment, selected && styles.segmentSelected]}
            onPress={() => onChange(department)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !!disabled }}
          >
            <Text style={[styles.label, selected && styles.labelSelected]}>
              {department}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  segment: {
    flex: 1,
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D0D0D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { borderColor: '#208AEF', backgroundColor: '#EAF4FE' },
  label: { fontSize: 16, fontWeight: '600', color: '#666' },
  labelSelected: { color: '#208AEF' },
});
