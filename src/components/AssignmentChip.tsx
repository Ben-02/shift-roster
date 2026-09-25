import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { formatTimeRange, type ChipModel } from '@/domain';

interface Props {
  chip: ChipModel;
  onPress: () => void;
}

/**
 * One rostered person. The name is the payload; times appear ONLY when they
 * deviate from the service template (CLAUDE.md), so any time text on a chip is
 * a real signal rather than noise repeated across every shift. A shift note
 * is only a 📝 marker here — its text is read in the edit sheet, so a note's
 * length never costs grid space (ruling 2026-09-26).
 */
export function AssignmentChip({ chip, onPress }: Props) {
  const { employeeName, hasCustomTimes, clashBranchName, pending, hasNote } =
    chip;

  return (
    <TouchableOpacity
      style={[styles.chip, pending && styles.pending]}
      onPress={onPress}
      disabled={pending}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${employeeName}'s shift${hasNote ? ', has note' : ''}`}
    >
      <Text style={styles.name} numberOfLines={1}>
        {employeeName}
      </Text>
      {hasCustomTimes && (
        <Text style={styles.times}>
          {formatTimeRange(chip.assignment.startTime, chip.assignment.endTime)}
        </Text>
      )}
      {hasNote && (
        <Text style={styles.noteMarker} accessibilityElementsHidden>
          📝
        </Text>
      )}
      {clashBranchName && (
        <View style={styles.clash}>
          <Text style={styles.clashText}>⚠ {clashBranchName}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

interface AddChipProps {
  onPress: () => void;
  accessibilityLabel: string;
}

/** The empty slot: same size as a name chip, so adding is one thumb tap. */
export function AddChip({ onPress, accessibilityLabel }: AddChipProps) {
  return (
    <TouchableOpacity
      style={styles.add}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Text style={styles.addText}>+</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#EAF4FE',
    borderWidth: 1,
    borderColor: '#CDE4FA',
  },
  pending: { opacity: 0.5 },
  name: { fontSize: 16, fontWeight: '600', color: '#0B5FA5' },
  times: { fontSize: 13, color: '#3C7DB8' },
  noteMarker: { fontSize: 13 },
  clash: {
    backgroundColor: '#FFF4E5',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  clashText: { fontSize: 11, fontWeight: '600', color: '#8A5300' },
  add: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C3C3C3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { fontSize: 22, color: '#888', lineHeight: 26 },
});
