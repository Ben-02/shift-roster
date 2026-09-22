import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import {
  formatHours,
  formatHoursLabel,
  formatShiftCount,
  formatTimeRange,
  type HoursBreakdownLine,
  type HoursReportRow,
} from '@/domain';

interface Props {
  row: HoursReportRow;
  expanded: boolean;
  onToggle: () => void;
}

/**
 * The only two things worth marking on a line: times the manager edited, and a
 * shift worked on the other side of the kitchen. Everything else is a standard
 * shift and needs no ink.
 */
function markerFor(line: HoursBreakdownLine): string | null {
  const parts = [
    line.hasCustomTimes ? 'edited' : null,
    line.department,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * One employee's week: name, department and total, expanding in place to the
 * shifts behind that total.
 *
 * Inline rather than a modal — the point of this screen is checking a column of
 * numbers against the book, and a sheet that covered the column would make that
 * a memory test.
 */
export function HoursRow({ row, expanded, onToggle }: Props) {
  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.header}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${row.employeeName}, ${formatHoursLabel(
          row.totalHours,
        )}, ${formatShiftCount(row.shiftCount)}`}
      >
        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={1}>
            {row.employeeName}
          </Text>
          <View style={styles.tags}>
            <Text style={styles.department}>{row.department}</Text>
            {/* Deactivated since working — still counted, never hidden. */}
            {row.inactive && <Text style={styles.inactive}>inactive</Text>}
          </View>
        </View>

        <View style={styles.figures}>
          <Text style={styles.hours}>{formatHours(row.totalHours)} h</Text>
          <Text style={styles.shifts}>{formatShiftCount(row.shiftCount)}</Text>
        </View>

        <Text style={styles.chevron}>{expanded ? '⌄' : '›'}</Text>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.breakdown}>
          {row.lines.map((line) => {
            const marker = markerFor(line);
            return (
              <View key={line.assignmentId} style={styles.line}>
                <Text style={styles.lineDate}>{line.dateLabel}</Text>
                <Text style={styles.lineService}>{line.serviceLabel}</Text>
                <View style={styles.lineMiddle}>
                  {/*
                    Times on every line, template or not (CLAUDE.md ruling
                    2026-09-22): this is the view checked line by line.
                  */}
                  <Text style={styles.lineTimes}>
                    {formatTimeRange(line.startTime, line.endTime)}
                  </Text>
                  {marker && <Text style={styles.marker}>{marker}</Text>}
                </View>
                <Text style={styles.lineHours}>{formatHours(line.hours)}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: 10,
    gap: 8,
  },
  identity: { flex: 1 },
  name: { fontSize: 17, fontWeight: '600', color: '#111' },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  department: { fontSize: 12, fontWeight: '700', color: '#888' },
  inactive: { fontSize: 12, color: '#B06A00' },
  figures: { alignItems: 'flex-end' },
  hours: { fontSize: 19, fontWeight: '700', color: '#111' },
  shifts: { fontSize: 12, color: '#888', marginTop: 2 },
  chevron: { fontSize: 20, color: '#BBB', width: 16, textAlign: 'center' },
  breakdown: { paddingBottom: 12, paddingLeft: 4, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  lineDate: { fontSize: 14, color: '#444', width: 82 },
  lineService: { fontSize: 14, color: '#666', width: 52 },
  lineMiddle: { flex: 1 },
  lineTimes: { fontSize: 14, color: '#666' },
  marker: { fontSize: 12, color: '#999', marginTop: 1 },
  lineHours: { fontSize: 14, fontWeight: '600', color: '#111' },
});
