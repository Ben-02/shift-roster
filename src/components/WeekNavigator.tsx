import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { formatWeekRange, type ISODate } from '@/domain';

interface Props {
  weekStartMonday: ISODate;
  /** Sub-line under the range: branch, shift count, load state. */
  subtitle: string;
  isCurrentWeek: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** Tapping the range jumps back to the current week. */
  onToday: () => void;
}

/** ‹ · Mon 14 – Sun 20 Sep · › — one tap per pay week, Mon–Sun. */
export function WeekNavigator({
  weekStartMonday,
  subtitle,
  isCurrentWeek,
  onPrevious,
  onNext,
  onToday,
}: Props) {
  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={styles.arrow}
        onPress={onPrevious}
        accessibilityRole="button"
        accessibilityLabel="Previous week"
      >
        <Text style={styles.arrowText}>‹</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.center}
        onPress={onToday}
        disabled={isCurrentWeek}
        accessibilityRole="button"
        accessibilityLabel={
          isCurrentWeek ? 'Current week' : 'Jump to the current week'
        }
      >
        <Text style={styles.range}>{formatWeekRange(weekStartMonday)}</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.arrow}
        onPress={onNext}
        accessibilityRole="button"
        accessibilityLabel="Next week"
      >
        <Text style={styles.arrowText}>›</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  arrow: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { fontSize: 30, color: '#208AEF', lineHeight: 34 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  range: { fontSize: 17, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 12, color: '#888', marginTop: 1 },
});
