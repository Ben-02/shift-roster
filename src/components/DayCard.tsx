import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import {
  formatShiftCount,
  type ChipModel,
  type DayModel,
  type Department,
  type Service,
} from '@/domain';

import { ServiceSection } from './ServiceSection';

interface Props {
  day: DayModel;
  isToday: boolean;
  readOnly: boolean;
  busy: boolean;
  onOpenDay: () => void;
  onCloseDay: () => void;
  onAdd: (service: Service, department: Department) => void;
  onPressChip: (chip: ChipModel) => void;
  onLayoutY?: (y: number) => void;
}

/**
 * One day of the week grid.
 *
 * Opening a closed day is a single tap — it destroys nothing. Closing confirms
 * inline first, and says exactly how many shifts it will remove, because that
 * is what closing does (CLAUDE.md ruling 2026-09-10): the shifts go, in one
 * atomic action with the day itself. The confirm is inline rather than an
 * Alert because Alert.alert is a no-op on react-native-web, and the web build
 * is the iOS channel.
 */
export function DayCard({
  day,
  isToday,
  readOnly,
  busy,
  onOpenDay,
  onCloseDay,
  onAdd,
  onPressChip,
  onLayoutY,
}: Props) {
  const [confirmingClose, setConfirmingClose] = useState(false);

  const onLayout = onLayoutY
    ? (event: { nativeEvent: { layout: { y: number } } }) =>
        onLayoutY(event.nativeEvent.layout.y)
    : undefined;

  if (!day.isOpen) {
    return (
      <TouchableOpacity
        style={[styles.card, styles.closedCard]}
        onPress={onOpenDay}
        disabled={readOnly || busy}
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityLabel={`Open ${day.heading}`}
      >
        <Text style={styles.closedHeading}>{day.heading}</Text>
        {isToday && <Text style={styles.today}>TODAY</Text>}
        <View style={styles.spacer} />
        <Text style={styles.closedHint}>
          {readOnly ? 'Closed' : 'Closed · tap to open'}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.header}>
        <Text style={styles.heading}>{day.heading}</Text>
        {isToday && <Text style={styles.today}>TODAY</Text>}
        <View style={styles.spacer} />
        {!readOnly && !confirmingClose && (
          <TouchableOpacity
            style={styles.openPill}
            onPress={() => setConfirmingClose(true)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Close ${day.heading}`}
          >
            <Text style={styles.openPillText}>Open</Text>
          </TouchableOpacity>
        )}
      </View>

      {confirmingClose && (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>
            {day.shiftCount > 0
              ? `Closing will remove ${formatShiftCount(
                  day.shiftCount,
                )} rostered on this day.`
              : 'Close this day? Nothing is rostered on it.'}
          </Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity
              style={styles.cancel}
              onPress={() => setConfirmingClose(false)}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.danger}
              onPress={() => {
                setConfirmingClose(false);
                onCloseDay();
              }}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.dangerText}>
                {day.shiftCount > 0 ? 'Remove & close' : 'Close day'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {day.services.map((service) => (
        <ServiceSection
          key={service.service}
          service={service}
          readOnly={readOnly}
          onAdd={(department) => onAdd(service.service, department)}
          onPressChip={onPressChip}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: '#EEE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: '#fff',
  },
  closedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    backgroundColor: '#FAFAFA',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  heading: { fontSize: 15, fontWeight: '700', color: '#111', letterSpacing: 0.4 },
  closedHeading: { fontSize: 15, fontWeight: '600', color: '#AAA', letterSpacing: 0.4 },
  closedHint: { fontSize: 13, color: '#AAA' },
  today: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0B5FA5',
    backgroundColor: '#EAF4FE',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  spacer: { flex: 1 },
  openPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F2F2F2',
  },
  openPillText: { fontSize: 13, fontWeight: '600', color: '#666' },
  confirm: {
    backgroundColor: '#FFF4E5',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    marginTop: 10,
  },
  confirmText: { color: '#8A5300', fontSize: 14, lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  cancel: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D8B98A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: '#8A5300', fontSize: 15, fontWeight: '600' },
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
