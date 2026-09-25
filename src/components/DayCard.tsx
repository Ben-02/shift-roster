import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  formatShiftCount,
  isValidDayNote,
  MAX_DAY_NOTE_LENGTH,
  noteChanged,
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
  /** Save or clear (blank) the day note. Resolves false if it failed. */
  onSaveNote: (text: string) => Promise<boolean>;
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
 *
 * The day note (ruling 2026-09-26) is for everyone working that day, so it is
 * drawn in full on the card, never behind a tap — its 140-character cap is
 * what keeps the card from sprawling. It is edited inline on an open day; a
 * closed day shows its note read-only and it is edited once the day reopens.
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
  onSaveNote,
  onLayoutY,
}: Props) {
  const [confirmingClose, setConfirmingClose] = useState(false);
  // The editor's text while it is open; null when it is closed.
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const editingNote = draftNote !== null;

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
        accessibilityLabel={`Open ${day.heading}${
          day.note ? `. Day note: ${day.note}` : ''
        }`}
      >
        <View style={styles.closedRow}>
          <Text style={styles.closedHeading}>{day.heading}</Text>
          {isToday && <Text style={styles.today}>TODAY</Text>}
          <View style={styles.spacer} />
          <Text style={styles.closedHint}>
            {readOnly ? 'Closed' : 'Closed · tap to open'}
          </Text>
        </View>
        {day.note && <Text style={styles.closedNote}>📌 {day.note}</Text>}
      </TouchableOpacity>
    );
  }

  async function saveNote(text: string) {
    if (await onSaveNote(text)) setDraftNote(null);
  }

  const noteEditable = !readOnly;

  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.header}>
        <Text style={styles.heading}>{day.heading}</Text>
        {isToday && <Text style={styles.today}>TODAY</Text>}
        <View style={styles.spacer} />
        {noteEditable && !day.note && !editingNote && (
          <TouchableOpacity
            style={styles.addNote}
            onPress={() => setDraftNote('')}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Add a day note to ${day.heading}`}
          >
            <Text style={styles.addNoteText}>+ Note</Text>
          </TouchableOpacity>
        )}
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

      {editingNote ? (
        <View style={styles.noteEditor}>
          <TextInput
            style={styles.noteInput}
            value={draftNote}
            onChangeText={setDraftNote}
            placeholder="For everyone working today, e.g. catering order during lunch"
            placeholderTextColor="#B79B6E"
            maxLength={MAX_DAY_NOTE_LENGTH}
            multiline
            autoFocus
            accessibilityLabel={`Day note for ${day.heading}`}
          />
          <Text
            style={[styles.noteCount, !isValidDayNote(draftNote) && styles.noteCountOver]}
            accessibilityLabel={`${draftNote.length} of ${MAX_DAY_NOTE_LENGTH} characters`}
          >
            {draftNote.length}/{MAX_DAY_NOTE_LENGTH}
          </Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity
              style={styles.cancel}
              onPress={() => setDraftNote(null)}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            {day.note && (
              <TouchableOpacity
                style={styles.cancel}
                onPress={() => void saveNote('')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Clear day note"
              >
                <Text style={styles.cancelText}>Clear</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[
                styles.save,
                (!noteChanged(draftNote, day.note) || !isValidDayNote(draftNote)) &&
                  styles.disabled,
              ]}
              onPress={() => void saveNote(draftNote)}
              disabled={
                busy || !noteChanged(draftNote, day.note) || !isValidDayNote(draftNote)
              }
              accessibilityRole="button"
              accessibilityLabel="Save day note"
            >
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        day.note &&
        (noteEditable ? (
          <TouchableOpacity
            style={styles.noteStrip}
            onPress={() => setDraftNote(day.note ?? '')}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Day note: ${day.note}. Tap to edit`}
          >
            <Text style={styles.noteStripText}>📌 {day.note}</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.noteStrip}>
            <Text style={styles.noteStripText}>📌 {day.note}</Text>
          </View>
        ))
      )}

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
    gap: 6,
    paddingVertical: 14,
    backgroundColor: '#FAFAFA',
  },
  closedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  closedNote: { fontSize: 13, color: '#999', lineHeight: 18 },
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
  addNote: {
    minHeight: 32,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  addNoteText: { fontSize: 13, fontWeight: '600', color: '#999' },
  noteStrip: {
    backgroundColor: '#FFF8E6',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 8,
  },
  noteStripText: { fontSize: 14, color: '#6B4E00', lineHeight: 19 },
  noteEditor: {
    backgroundColor: '#FFF8E6',
    borderRadius: 10,
    padding: 10,
    gap: 8,
    marginTop: 8,
  },
  noteInput: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: '#E8D6AE',
    borderRadius: 8,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: '#111',
    textAlignVertical: 'top',
  },
  noteCount: { fontSize: 12, color: '#B79B6E', alignSelf: 'flex-end' },
  noteCountOver: { color: '#C0261C' },
  save: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.5 },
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
