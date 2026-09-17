import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import type { Branch } from '@/domain';

interface Props {
  branches: Branch[];
  value: string | null;
  onChange: (branchId: string) => void;
}

/**
 * Riverside / Hillside segmented control. One tap to switch branch; the week and
 * scroll position stay put. Branch figures are never combined — this only ever
 * changes which branch is being looked at.
 */
export function BranchSwitcher({ branches, value, onChange }: Props) {
  if (branches.length === 0) return null;

  return (
    <View style={styles.row}>
      {branches.map((branch) => {
        const selected = branch.id === value;
        return (
          <TouchableOpacity
            key={branch.id}
            style={[styles.segment, selected && styles.segmentSelected]}
            onPress={() => onChange(branch.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text
              style={[styles.label, selected && styles.labelSelected]}
              numberOfLines={1}
            >
              {branch.name}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    backgroundColor: '#F2F2F2',
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentSelected: { backgroundColor: '#fff' },
  label: { fontSize: 15, fontWeight: '600', color: '#888' },
  labelSelected: { color: '#111' },
});
