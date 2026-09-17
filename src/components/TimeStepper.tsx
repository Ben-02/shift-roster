import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { addSlots, type ClockTime } from '@/domain';

interface Props {
  label: string;
  value: ClockTime;
  onChange: (next: ClockTime) => void;
  disabled?: boolean;
}

/**
 * 30-minute time stepper. Times snap to half hours by construction (CLAUDE.md)
 * rather than being validated after the fact, and a stepper needs no picker
 * dependency — which keeps the web build, the iOS channel, identical to native.
 */
export function TimeStepper({ label, value, onChange, disabled }: Props) {
  const step = (slots: number) => {
    const next = addSlots(value, slots);
    if (next !== value) onChange(next);
  };

  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.control}>
        <TouchableOpacity
          style={styles.button}
          onPress={() => step(-1)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label} 30 minutes earlier`}
        >
          <Text style={styles.buttonText}>−</Text>
        </TouchableOpacity>
        <Text style={styles.value}>{value}</Text>
        <TouchableOpacity
          style={styles.button}
          onPress={() => step(1)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label} 30 minutes later`}
        >
          <Text style={styles.buttonText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontSize: 16, color: '#111', width: 56 },
  control: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  button: {
    width: 52,
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D0D0D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 24, color: '#208AEF', lineHeight: 28 },
  value: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111',
    width: 84,
    textAlign: 'center',
  },
});
