import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  formatDayAndDate,
  formatShiftCount,
  formatWeekRange,
  type CopyWeekPlan,
  type ISODate,
} from '@/domain';

interface Props {
  branchName: string;
  sourceWeekStart: ISODate;
  targetWeekStart: ISODate;
  /** null while the previous week is being fetched. */
  plan: CopyWeekPlan | null;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * The copy-last-week summary. It is the preview AND the confirm: copying is a
 * merge (CLAUDE.md), so this states exactly what will be added and what is
 * being skipped and why, before a single row is written.
 */
export function CopyWeekSheet({
  branchName,
  sourceWeekStart,
  targetWeekStart,
  plan,
  error,
  busy,
  onCancel,
  onConfirm,
}: Props) {
  const skips: string[] = [];
  if (plan) {
    if (plan.skippedClosed > 0) {
      skips.push(
        `${plan.skippedClosed} on days closed this week (${plan.closedDates
          .map(formatDayAndDate)
          .join(', ')})`,
      );
    }
    if (plan.skippedDuplicate > 0) {
      skips.push(`${plan.skippedDuplicate} already rostered this week`);
    }
    if (plan.skippedInactive > 0) {
      skips.push(
        `${plan.skippedInactive} for staff no longer active (${plan.inactiveNames.join(
          ', ',
        )})`,
      );
    }
    // Includes someone who only covered here last week — intended (CLAUDE.md
    // ruling 2026-09-26); they can be added again from "Other staff".
    if (plan.skippedNotMember > 0) {
      skips.push(
        `${plan.skippedNotMember} for staff not on ${branchName}’s staff list (${plan.notMemberNames.join(
          ', ',
        )})`,
      );
    }
  }

  const nothingToAdd = plan !== null && plan.rows.length === 0;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.title}>Copy last week</Text>
            <Text style={styles.subtitle}>
              {formatWeekRange(sourceWeekStart)} → {formatWeekRange(targetWeekStart)}
              {branchName ? ` · ${branchName}` : ''}
            </Text>

            {error && <Text style={styles.error}>{error}</Text>}

            {!plan && !error && (
              <ActivityIndicator color="#208AEF" style={styles.spinner} />
            )}

            {plan && (
              <>
                <Text style={styles.headline}>
                  {nothingToAdd
                    ? 'Nothing to add'
                    : `Add ${formatShiftCount(plan.rows.length)}`}
                </Text>
                {plan.sourceCount === 0 && (
                  <Text style={styles.muted}>
                    Last week has no shifts at {branchName} to copy.
                  </Text>
                )}
                {skips.length > 0 && (
                  <View style={styles.skips}>
                    <Text style={styles.skipsTitle}>Skipped</Text>
                    {skips.map((skip) => (
                      <Text key={skip} style={styles.skip}>
                        • {skip}
                      </Text>
                    ))}
                  </View>
                )}
                <Text style={styles.footnote}>
                  Nothing already in this week is changed or removed.
                </Text>
              </>
            )}

            {plan && !nothingToAdd && (
              <TouchableOpacity
                style={[styles.primary, busy && styles.disabled]}
                onPress={onConfirm}
                disabled={busy}
                accessibilityRole="button"
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>
                    Copy {formatShiftCount(plan.rows.length)}
                  </Text>
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.cancel}
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>
                {nothingToAdd || error ? 'Close' : 'Cancel'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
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
    maxHeight: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  content: { padding: 24, paddingBottom: 32, gap: 6 },
  title: { fontSize: 22, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 14, color: '#666' },
  headline: { fontSize: 19, fontWeight: '700', color: '#111', marginTop: 14 },
  muted: { fontSize: 15, color: '#999' },
  skips: { marginTop: 10, gap: 3 },
  skipsTitle: { fontSize: 13, fontWeight: '700', color: '#888' },
  skip: { fontSize: 14, color: '#666', lineHeight: 19 },
  footnote: { fontSize: 13, color: '#999', marginTop: 12 },
  spinner: { marginVertical: 24 },
  error: { color: '#C0261C', fontSize: 14, marginTop: 8 },
  primary: {
    backgroundColor: '#208AEF',
    borderRadius: 10,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  cancelText: { color: '#666', fontSize: 16, fontWeight: '600' },
});
