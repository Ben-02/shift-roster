import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  formatHours,
  formatPeopleCount,
  formatShiftCount,
  formatWeekRange,
  type HoursReport,
  type ISODate,
} from '@/domain';

export type FinalizeMode = 'finalise' | 'unlock';

interface Props {
  mode: FinalizeMode;
  branchName: string;
  weekStartMonday: ISODate;
  /** The figures being frozen — shown so nobody finalizes a week blind. */
  report: HoursReport;
  /**
   * The week has reached its Sunday. When false the sheet adds a soft note:
   * finalizing early is allowed, never blocked (CLAUDE.md ruling 2026-09-22).
   */
  weekHasEnded: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirm for both directions of the week lock. */
export function FinalizeWeekSheet({
  mode,
  branchName,
  weekStartMonday,
  report,
  weekHasEnded,
  busy,
  onCancel,
  onConfirm,
}: Props) {
  const finalising = mode === 'finalise';
  const where = branchName || 'this branch';

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.content}>
            <Text style={styles.title}>
              {finalising ? `Finalise ${where}?` : `Unlock ${where}?`}
            </Text>
            <Text style={styles.subtitle}>
              {formatWeekRange(weekStartMonday)}
            </Text>

            {finalising && (
              <Text style={styles.figures}>
                {report.staffCount === 0
                  ? 'Nothing rostered'
                  : `${formatPeopleCount(report.staffCount)} · ${formatShiftCount(
                      report.shiftCount,
                    )} · ${formatHours(report.totalHours)} h`}
              </Text>
            )}

            <Text style={styles.body}>
              {finalising
                ? "The roster for this week becomes read-only for everyone — shifts and day open/closed can't be changed until it's unlocked. You can unlock it later."
                : 'Shifts for this week become editable again and these totals can change. This action is recorded.'}
            </Text>

            {finalising && !weekHasEnded && (
              <Text style={styles.note}>This week isn&rsquo;t over yet.</Text>
            )}

            <TouchableOpacity
              style={[
                styles.primary,
                !finalising && styles.primaryUnlock,
                busy && styles.disabled,
              ]}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {finalising ? 'Finalise week' : 'Unlock week'}
                </Text>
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
  figures: { fontSize: 15, fontWeight: '600', color: '#111', marginTop: 10 },
  body: { fontSize: 15, color: '#444', lineHeight: 21, marginTop: 10 },
  note: {
    backgroundColor: '#FFF4E0',
    borderRadius: 8,
    padding: 10,
    marginTop: 12,
    fontSize: 14,
    color: '#9A6200',
  },
  primary: {
    backgroundColor: '#208AEF',
    borderRadius: 10,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  primaryUnlock: { backgroundColor: '#6B6B6B' },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  cancel: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cancelText: { color: '#666', fontSize: 16, fontWeight: '600' },
});
