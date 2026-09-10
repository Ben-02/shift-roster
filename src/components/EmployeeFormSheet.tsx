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
  type Department,
  type Employee,
  type EmployeeDraft,
} from '@/domain';

import { DepartmentToggle } from './DepartmentToggle';

interface Props {
  /** null = adding someone new; an employee = editing that person. */
  employee: Employee | null;
  onClose: () => void;
  onSubmit: (draft: EmployeeDraft) => Promise<void>;
  onSetActive: (active: boolean) => Promise<void>;
}

/**
 * Add / edit sheet for one staff member, plus deactivate–reactivate.
 *
 * The parent mounts this only while the sheet is open, so the form fields
 * initialise from `employee` and need no reset effect.
 *
 * Deactivation confirms inline rather than through Alert.alert: Alert is a
 * no-op on react-native-web, and the web build is the iOS channel.
 */
export function EmployeeFormSheet({
  employee,
  onClose,
  onSubmit,
  onSetActive,
}: Props) {
  const [name, setName] = useState(employee?.name ?? '');
  const [department, setDepartment] = useState<Department>(
    employee?.department ?? 'FOH',
  );
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = employee !== null;
  const canSave = isValidEmployeeName(name) && !busy;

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
    run(() => onSubmit({ name, department }), 'Could not save. Try again.');

  const onToggleActive = () =>
    run(
      () => onSetActive(!(employee?.active ?? true)),
      'Could not update. Try again.',
    );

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
                  {isEdit ? 'Save changes' : 'Add staff member'}
                </Text>
              )}
            </TouchableOpacity>

            {isEdit &&
              (employee.active ? (
                confirmingDeactivate ? (
                  <View style={styles.confirm}>
                    <Text style={styles.confirmText}>
                      Deactivate {employee.name}? They stay out of the roster
                      pickers; past shifts and hours are kept.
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
                        onPress={onToggleActive}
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
                )
              ) : (
                <TouchableOpacity
                  style={styles.secondary}
                  onPress={onToggleActive}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryText}>Reactivate</Text>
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
