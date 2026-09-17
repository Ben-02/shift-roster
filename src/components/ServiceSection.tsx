import { StyleSheet, Text, View } from 'react-native';

import {
  DEPARTMENTS,
  formatPeopleCount,
  formatTimeRange,
  SERVICE_LABELS,
  type ChipModel,
  type Department,
  type ServiceModel,
} from '@/domain';

import { AddChip, AssignmentChip } from './AssignmentChip';

interface Props {
  service: ServiceModel;
  readOnly: boolean;
  onAdd: (department: Department) => void;
  onPressChip: (chip: ChipModel) => void;
}

/**
 * One service within a day: header (template times, headcount, understaffed
 * badge) over FOH and BOH chip rows. The department is a narrow gutter label
 * rather than a second heading — four headings a day is more chrome than a
 * phone can spare, and an empty BOH row is a normal state, not a gap.
 */
export function ServiceSection({
  service,
  readOnly,
  onAdd,
  onPressChip,
}: Props) {
  const label = SERVICE_LABELS[service.service];

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>{label}</Text>
        <Text style={styles.template}>
          {formatTimeRange(service.template.start, service.template.end)}
        </Text>
        <View style={styles.spacer} />
        {service.understaffed ? (
          <View style={styles.warning}>
            <Text style={styles.warningText}>
              ⚠ {formatPeopleCount(service.peopleCount)}
            </Text>
          </View>
        ) : (
          <Text style={styles.count}>
            {formatPeopleCount(service.peopleCount)}
          </Text>
        )}
      </View>

      {DEPARTMENTS.map((department) => {
        const chips = service.byDepartment[department];
        // Read-only weeks drop empty rows: with no "+" there is nothing to show.
        if (readOnly && chips.length === 0) return null;
        return (
          <View key={department} style={styles.departmentRow}>
            <Text style={styles.departmentLabel}>{department}</Text>
            <View style={styles.chips}>
              {chips.map((chip) => (
                <AssignmentChip
                  key={chip.assignment.id}
                  chip={chip}
                  onPress={() => onPressChip(chip)}
                />
              ))}
              {!readOnly && (
                <AddChip
                  onPress={() => onAdd(department)}
                  accessibilityLabel={`Add ${department} staff to ${label.toLowerCase()}`}
                />
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: 12, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  template: { fontSize: 12, color: '#999' },
  spacer: { flex: 1 },
  count: { fontSize: 12, color: '#999' },
  warning: {
    backgroundColor: '#FFF4E5',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  warningText: { fontSize: 12, fontWeight: '600', color: '#8A5300' },
  departmentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  departmentLabel: {
    width: 30,
    paddingTop: 12,
    fontSize: 11,
    fontWeight: '700',
    color: '#AAA',
  },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
