import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  formatDayAndDate,
  formatShiftCount,
  formatWeekRange,
  type ISODate,
} from '@/domain';

interface Props {
  branchName: string;
  weekStartMonday: ISODate;
  /**
   * The exact number of shifts that will go. It is also sent to the server,
   * which removes nothing if the roster no longer holds exactly this many.
   */
  shiftCount: number;
  /**
   * The week has reached its Sunday: these shifts may be hours still to be
   * paid, so the confirm says so (ruling 2026-09-26).
   */
  weekHasEnded: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Confirm for "Reset this week" (M5.6). It names the branch, the week and
 * the exact shift count, says what is kept, and that it can't be undone. The
 * server rejects it outright for a finalised week, so it is never offered
 * there.
 */
export function ResetWeekSheet({
  branchName,
  weekStartMonday,
  shiftCount,
  weekHasEnded,
  busy,
  onCancel,
  onConfirm,
}: Props) {
  const where = branchName || 'this branch';
  const shifts = formatShiftCount(shiftCount);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.content}>
            <Text style={styles.title}>
              Reset {where} · week of {formatDayAndDate(weekStartMonday)}?
            </Text>
            <Text style={styles.subtitle}>{formatWeekRange(weekStartMonday)}</Text>

            <Text style={styles.body}>
              {shiftCount === 1
                ? `This removes the 1 rostered shift at ${where} this week, and its shift note.`
                : `This removes all ${shifts} rostered at ${where} this week, and their shift notes.`}
            </Text>
            <Text style={styles.body}>Open/closed days and day notes are kept.</Text>
            <Text style={styles.strong}>This can&rsquo;t be undone.</Text>

            {weekHasEnded && (
              <Text style={styles.warning}>
                ⚠ This week has ended — these shifts may be hours still to be
                paid.
              </Text>
            )}

            <TouchableOpacity
              style={[styles.danger, busy && styles.disabled]}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.dangerText}>Remove {shifts}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancel}
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  content: { padding: 24, paddingBottom: 32, gap: 6 },
  title: { fontSize: 22, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 14, color: '#666' },
  body: { fontSize: 15, color: '#444', lineHeight: 21, marginTop: 8 },
  strong: { fontSize: 15, fontWeight: '700', color: '#111', marginTop: 8 },
  warning: {
    backgroundColor: '#FFF4E0',
    borderRadius: 8,
    padding: 10,
    marginTop: 12,
    fontSize: 14,
    lineHeight: 19,
    color: '#9A6200',
  },
  danger: {
    backgroundColor: '#C0261C',
    borderRadius: 10,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  dangerText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  cancel: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cancelText: { color: '#666', fontSize: 16, fontWeight: '600' },
});
