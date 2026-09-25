import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  isValidEmployeeName,
  MAX_EMPLOYEE_NAME_LENGTH,
  removedBranchIds,
  type Branch,
  type Department,
  type Employee,
  type EmployeeDraft,
} from '@/domain';

import { DepartmentToggle } from './DepartmentToggle';

interface Props {
  /** null = adding someone new; an employee = editing that person. */
  employee: Employee | null;
  branches: Branch[];
  /** The Staff screen's branch — ticked by default for someone new. */
  currentBranchId: string | null;
  onClose: () => void;
  onSubmit: (draft: EmployeeDraft) => Promise<void>;
  onDeactivate: () => Promise<void>;
}

/** 'Riverside', 'Riverside and Hillside', 'A, B and C'. */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Add / edit sheet for one active staff member: name, department, which
 * branches' staff lists they are on, and deactivate.
 *
 * Three different actions must never be confused (CLAUDE.md ruling
 * 2026-09-26): unticking a branch REMOVES FROM THAT BRANCH only and is spelled
 * out on the save button itself; DEACTIVATE takes them off every list;
 * DELETE is not offered here at all — it lives on the Deactivated staff screen.
 *
 * At least one branch must stay ticked (the server enforces it too): the last
 * box is disabled, pointing at Deactivate instead.
 *
 * The parent mounts this only while the sheet is open, so the form fields
 * initialise from `employee` and need no reset effect.
 *
 * Confirms are inline rather than Alert.alert: Alert is a no-op on
 * react-native-web, and the web build is the iOS channel.
 */
export function EmployeeFormSheet({
  employee,
  branches,
  currentBranchId,
  onClose,
  onSubmit,
  onDeactivate,
}: Props) {
  const [name, setName] = useState(employee?.name ?? '');
  const [department, setDepartment] = useState<Department>(
    employee?.department ?? 'FOH',
  );
  const [branchIds, setBranchIds] = useState<string[]>(
    employee?.branchIds ?? (currentBranchId ? [currentBranchId] : []),
  );
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = employee !== null;
  const canSave =
    isValidEmployeeName(name) && branchIds.length > 0 && !busy;

  const nameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? '';
  // Branch order, not tick order, so the wording is stable.
  const inBranchOrder = (ids: string[]) =>
    branches.filter((b) => ids.includes(b.id)).map((b) => b.id);
  const removing = inBranchOrder(
    removedBranchIds(employee?.branchIds ?? [], branchIds),
  );
  const removingNames = joinNames(removing.map(nameOf));
  const stayingNames = joinNames(inBranchOrder(branchIds).map(nameOf));
  const who = employee?.name ?? '';

  function toggleBranch(id: string) {
    setBranchIds((prev) =>
      prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id],
    );
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const onSave = () =>
    run(
      () => onSubmit({ name, department, branchIds: inBranchOrder(branchIds) }),
      'Could not save. Try again.',
    );

  const onConfirmDeactivate = () =>
    run(onDeactivate, 'Could not deactivate. Try again.');

  return (
    <Modal
      visible
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.title}>
              {isEdit ? 'Edit staff member' : 'Add staff member'}
            </Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Full name"
              placeholderTextColor="#999"
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={MAX_EMPLOYEE_NAME_LENGTH}
              value={name}
              onChangeText={setName}
              editable={!busy}
              autoFocus={!isEdit}
              onSubmitEditing={() => {
                if (canSave) void onSave();
              }}
            />

            <Text style={styles.label}>Department</Text>
            <DepartmentToggle
              value={department}
              onChange={setDepartment}
              disabled={busy}
            />

            <Text style={styles.label}>Branches</Text>
            <View style={styles.branches}>
              {branches.map((branch) => {
                const checked = branchIds.includes(branch.id);
                const isLast = checked && branchIds.length === 1;
                return (
                  <TouchableOpacity
                    key={branch.id}
                    style={[styles.branch, checked && styles.branchChecked]}
                    onPress={() => toggleBranch(branch.id)}
                    disabled={busy || isLast}
                    accessibilityRole="checkbox"
                    // aria-* rather than accessibilityState: react-native-web
                    // drops `checked` from the latter, and the web build is
                    // the iOS channel.
                    aria-checked={checked}
                    aria-disabled={busy || isLast}
                    accessibilityLabel={branch.name}
                  >
                    <Text style={[styles.box, checked && styles.boxChecked]}>
                      {checked ? '✓' : ''}
                    </Text>
                    <Text style={styles.branchText}>{branch.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {branchIds.length === 1 && (
              <Text style={styles.hint}>
                {isEdit
                  ? 'Every active staff member is on at least one branch. To stop rostering them anywhere, deactivate instead.'
                  : 'Every staff member is on at least one branch.'}
              </Text>
            )}
            {removing.length > 0 && (
              <View style={styles.note}>
                <Text style={styles.noteText}>
                  Saving removes {who} from {removingNames}: they leave{' '}
                  {removingNames}’s staff list and pickers. Past {removingNames}{' '}
                  shifts and hours are kept. They stay at {stayingNames}.
                </Text>
              </View>
            )}

            {error && <Text style={styles.error}>{error}</Text>}

            <TouchableOpacity
              style={[styles.primary, !canSave && styles.disabled]}
              onPress={onSave}
              disabled={!canSave}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {!isEdit
                    ? 'Add staff member'
                    : removing.length > 0
                      ? `Save & remove from ${removingNames}`
                      : 'Save changes'}
                </Text>
              )}
            </TouchableOpacity>

            {isEdit &&
              (confirmingDeactivate ? (
                <View style={styles.confirm}>
                  <Text style={styles.confirmText}>
                    Deactivate {employee.name}? They leave every branch’s staff
                    list and pickers. Past shifts, hours and branch memberships
                    are kept; Reactivate brings them back.
                  </Text>
                  <View style={styles.confirmRow}>
                    <TouchableOpacity
                      style={styles.secondary}
                      onPress={() => setConfirmingDeactivate(false)}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Text style={styles.secondaryText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.danger}
                      onPress={onConfirmDeactivate}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Text style={styles.dangerFilledText}>Deactivate</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.dangerOutline}
                  onPress={() => setConfirmingDeactivate(true)}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.dangerText}>Deactivate</Text>
                </TouchableOpacity>
              ))}

            <TouchableOpacity
              style={styles.cancel}
              onPress={onClose}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
  content: { padding: 24, paddingBottom: 32, gap: 10 },
  title: { fontSize: 22, fontWeight: '700', color: '#111', marginBottom: 4 },
  label: { fontSize: 14, fontWeight: '600', color: '#666', marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#D0D0D0',
    borderRadius: 10,
    paddingHorizontal: 16,
    height: 52,
    fontSize: 17,
    color: '#111',
  },
  branches: { flexDirection: 'row', gap: 10 },
  branch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D0D0D0',
    paddingHorizontal: 14,
  },
  branchChecked: { borderColor: '#208AEF', backgroundColor: '#F0F7FE' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#BBB',
    textAlign: 'center',
    lineHeight: 19,
    fontSize: 15,
    color: '#fff',
    overflow: 'hidden',
  },
  boxChecked: {
    borderColor: '#208AEF',
    backgroundColor: '#208AEF',
    fontWeight: '700',
  },
  branchText: { fontSize: 17, color: '#111' },
  hint: { fontSize: 13, color: '#999', lineHeight: 18 },
  note: { backgroundColor: '#FFF4E5', borderRadius: 10, padding: 12 },
  noteText: { color: '#8A5300', fontSize: 14, lineHeight: 19 },
  error: { color: '#C0261C', fontSize: 14, marginTop: 4 },
  primary: {
    backgroundColor: '#208AEF',
    borderRadius: 10,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  secondary: {
    flex: 1,
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: '#208AEF', fontSize: 16, fontWeight: '600' },
  confirm: {
    backgroundColor: '#FFF4E5',
    borderRadius: 10,
    padding: 12,
    gap: 12,
    marginTop: 4,
  },
  confirmText: { color: '#8A5300', fontSize: 14, lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  danger: {
    flex: 1,
    height: 52,
    borderRadius: 10,
    backgroundColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerOutline: {
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  dangerText: { color: '#C0261C', fontSize: 16, fontWeight: '600' },
  dangerFilledText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: '#666', fontSize: 16 },
});
