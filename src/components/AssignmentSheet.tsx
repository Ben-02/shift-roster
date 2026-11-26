import { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  buildAssignPicker,
  formatDayAndDate,
  formatTimeRange,
  isValidShiftNote,
  MAX_SHIFT_NOTE_LENGTH,
  normalizeShiftNote,
  noteChanged,
  parseTime,
  SERVICE_LABELS,
  serviceTemplate,
  splitByMembership,
  type AssignOption,
  type Assignment,
  type AssignmentPatch,
  type ClockTime,
  type Department,
  type Employee,
  type ISODate,
  type Service,
} from '@/domain';

import { TimeStepper } from './TimeStepper';

/** What the sheet was opened on: an empty slot, or an existing chip. */
export type SheetTarget =
  | { mode: 'add'; date: ISODate; service: Service; department: Department }
  | { mode: 'edit'; assignmentId: string };

/** In add mode the sheet can fill one service or the whole day at once. */
type AddTo = Service | 'whole-day';

interface Props {
  target: SheetTarget;
  branchId: string;
  branchNames: Record<string, string>;
  employees: Employee[];
  /** The week's rows across both branches — drives every annotation below. */
  assignments: Assignment[];
  /** Finalised week: the shift note is shown as text, not a field. */
  readOnly?: boolean;
  onClose: () => void;
  onAssign: (
    employee: Employee,
    date: ISODate,
    service: Service,
  ) => Promise<void>;
  onAssignWholeDay: (employee: Employee, date: ISODate) => Promise<void>;
  onUnassign: (assignmentId: string) => Promise<void>;
  onEdit: (id: string, patch: AssignmentPatch) => Promise<void>;
}

/**
 * The assignment sheet, in two modes.
 *
 * ADD (from a "+" slot): tapping a name assigns immediately with the service's
 * template times and that person's own department, and the sheet stays open —
 * so one person on one shift is two taps, and filling a service is one more tap
 * per person. Tapping a ticked name takes them off again. This branch's staff
 * are listed; everyone else waits under a collapsed "Other staff" for
 * emergency cover, so covering never needs a membership change.
 *
 * EDIT (from a chip): times, the shift note, replace, remove. Times and the
 * note are staged locally and saved once, so nudging a stepper four times
 * writes one row and one audit entry rather than four. The chip shows only a
 * 📝 marker, so this sheet is where a note is read (ruling 2026-09-26). There is no department control: a shift's
 * department is always the employee's default, and no "add the other service"
 * — whole day lives in add mode (CLAUDE.md ruling 2026-09-26).
 */
export function AssignmentSheet(props: Props) {
  return (
    <Modal visible animationType="slide" transparent onRequestClose={props.onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {props.target.mode === 'add' ? (
            <AddMode {...props} target={props.target} />
          ) : (
            <EditMode {...props} target={props.target} />
          )}
        </View>
      </View>
    </Modal>
  );
}

function AddMode({
  target,
  branchId,
  branchNames,
  employees,
  assignments,
  onClose,
  onAssign,
  onAssignWholeDay,
  onUnassign,
}: Props & { target: Extract<SheetTarget, { mode: 'add' }> }) {
  const [addTo, setAddTo] = useState<AddTo>(target.service);
  const { date } = target;

  // In whole-day mode the list is keyed off lunch, with dinner looked up
  // alongside so a person already on both reads as done rather than tappable.
  const listService: Service = addTo === 'dinner' ? 'dinner' : 'lunch';
  const [showOthers, setShowOthers] = useState(false);
  const { groups, others } = buildAssignPicker({
    branchId,
    date,
    service: listService,
    assignments,
    employees,
    preferredDepartment: target.department,
    branchNames,
  });
  const dinnerIds = new Set(
    assignments
      .filter(
        (a) =>
          a.branchId === branchId && a.date === date && a.service === 'dinner',
      )
      .map((a) => a.employeeId),
  );

  const template = serviceTemplate(listService, date);

  /** `listed` = drawn in a department group rather than under Other staff. */
  function renderOption(option: AssignOption, listed: boolean) {
    const wholeDay = addTo === 'whole-day';
    const onBoth =
      wholeDay &&
      option.assignmentId !== null &&
      dinnerIds.has(option.employee.id);
    const ticked = wholeDay ? onBoth : option.assignmentId !== null;

    const status = onBoth
      ? 'on both'
      : option.clashBranchName
        ? `⚠ also at ${option.clashBranchName}`
        : wholeDay && option.assignmentId !== null
          ? 'on lunch'
          : option.onOtherService
            ? `on ${listService === 'lunch' ? 'dinner' : 'lunch'}`
            : '';
    // A non-member lifted into the groups is covering today; say so. Under
    // Other staff everyone is a non-member, so it would only be noise there.
    const note = [option.isCover && listed ? 'cover' : '', status]
      .filter(Boolean)
      .join(' · ');

    return (
      <TouchableOpacity
        key={option.employee.id}
        style={styles.option}
        disabled={onBoth}
        onPress={() => {
          if (wholeDay) {
            void onAssignWholeDay(option.employee, date);
          } else if (option.assignmentId) {
            void onUnassign(option.assignmentId);
          } else {
            void onAssign(option.employee, date, listService);
          }
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: ticked }}
      >
        <Text style={[styles.tick, ticked && styles.tickOn]}>
          {ticked ? '✓' : ''}
        </Text>
        <Text
          style={[styles.optionName, onBoth && styles.optionNameDone]}
          numberOfLines={1}
        >
          {option.employee.name}
        </Text>
        <View style={styles.spacer} />
        {note !== '' && <Text style={styles.note}>{note}</Text>}
      </TouchableOpacity>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>{formatDayAndDate(date)}</Text>
      <Text style={styles.subtitle}>
        {addTo === 'whole-day'
          ? 'Lunch and dinner, both rows'
          : `${SERVICE_LABELS[listService]} · ${formatTimeRange(
              template.start,
              template.end,
            )}`}
      </Text>

      <View style={styles.segments}>
        {(['lunch', 'dinner', 'whole-day'] as const).map((option) => {
          const selected = option === addTo;
          return (
            <TouchableOpacity
              key={option}
              style={[styles.segment, selected && styles.segmentSelected]}
              onPress={() => setAddTo(option)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                style={[styles.segmentText, selected && styles.segmentTextSelected]}
              >
                {option === 'whole-day' ? 'Whole day' : SERVICE_LABELS[option]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {groups.map((group) => (
        <View key={group.department} style={styles.group}>
          <Text style={styles.groupLabel}>{group.department}</Text>
          {group.options.length === 0 && (
            <Text style={styles.muted}>
              No {group.department} staff at {branchNames[branchId] ?? 'this branch'}.
            </Text>
          )}
          {group.options.map((o) => renderOption(o, true))}
        </View>
      ))}

      {others.length > 0 && (
        <View style={styles.group}>
          <TouchableOpacity
            style={styles.othersToggle}
            onPress={() => setShowOthers((v) => !v)}
            accessibilityRole="button"
            aria-expanded={showOthers}
          >
            <Text style={styles.othersText}>
              Other staff ({others.length}) {showOthers ? '⌄' : '›'}
            </Text>
          </TouchableOpacity>
          {showOthers && others.map((o) => renderOption(o, false))}
        </View>
      )}

      <TouchableOpacity
        style={styles.primary}
        onPress={onClose}
        accessibilityRole="button"
      >
        <Text style={styles.primaryText}>Done</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function EditMode({
  target,
  branchId,
  employees,
  assignments,
  readOnly = false,
  onClose,
  onUnassign,
  onEdit,
}: Props & { target: Extract<SheetTarget, { mode: 'edit' }> }) {
  const assignment = assignments.find((a) => a.id === target.assignmentId);
  const [times, setTimes] = useState<{ start: ClockTime; end: ClockTime }>({
    start: assignment?.startTime ?? '10:00',
    end: assignment?.endTime ?? '14:30',
  });
  const [noteText, setNoteText] = useState(assignment?.notes ?? '');
  const [replacing, setReplacing] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  // The row can vanish under the sheet (another manager, or our own remove).
  if (!assignment) {
    return (
      <View style={styles.content}>
        <Text style={styles.title}>Shift removed</Text>
        <TouchableOpacity
          style={styles.primary}
          onPress={onClose}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Close</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const employee = employees.find((e) => e.id === assignment.employeeId);
  const template = serviceTemplate(assignment.service, assignment.date);
  const isTemplateTimes =
    times.start === template.start && times.end === template.end;
  const noteDirty = noteChanged(noteText, assignment.notes);
  const dirty =
    times.start !== assignment.startTime ||
    times.end !== assignment.endTime ||
    noteDirty;
  const validTimes = parseTime(times.end) > parseTime(times.start);
  const validNote = isValidShiftNote(noteText);

  /**
   * Pending edits ride along with whatever action is taken. The note is sent
   * only when it was changed here, so a Replace otherwise leaves it alone —
   * the note belongs to the shift, not the person (ruling 2026-09-26).
   */
  const stagedPatch: AssignmentPatch = {
    startTime: times.start,
    endTime: times.end,
    ...(noteDirty ? { notes: normalizeShiftNote(noteText) } : {}),
  };

  if (replacing) {
    const takenIds = new Set(
      assignments
        .filter(
          (a) =>
            a.branchId === branchId &&
            a.date === assignment.date &&
            a.service === assignment.service,
        )
        .map((a) => a.employeeId),
    );
    const { members, others } = splitByMembership(
      employees.filter((e) => !takenIds.has(e.id)),
      branchId,
    );

    const renderCandidate = (candidate: Employee) => (
      <TouchableOpacity
        key={candidate.id}
        style={styles.option}
        onPress={() => {
          // The shift takes the new person's own department (ruling
          // 2026-09-26) — never the replaced person's.
          void onEdit(assignment.id, {
            ...stagedPatch,
            employeeId: candidate.id,
            department: candidate.department,
          });
          onClose();
        }}
        accessibilityRole="button"
      >
        <Text style={styles.tick} />
        <Text style={styles.optionName} numberOfLines={1}>
          {candidate.name}
        </Text>
        <View style={styles.spacer} />
        <Text style={styles.note}>{candidate.department}</Text>
      </TouchableOpacity>
    );

    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Replace {employee?.name ?? 'this person'}</Text>
        <Text style={styles.subtitle}>
          {formatDayAndDate(assignment.date)} ·{' '}
          {SERVICE_LABELS[assignment.service]} ·{' '}
          {formatTimeRange(times.start, times.end)} — the times stay as they are.
        </Text>

        {members.length === 0 && others.length === 0 && (
          <Text style={styles.muted}>Everyone else is already on this service.</Text>
        )}
        {members.map(renderCandidate)}

        {others.length > 0 && (
          <View style={styles.group}>
            <TouchableOpacity
              style={styles.othersToggle}
              onPress={() => setShowOthers((v) => !v)}
              accessibilityRole="button"
              aria-expanded={showOthers}
            >
              <Text style={styles.othersText}>
                Other staff ({others.length}) {showOthers ? '⌄' : '›'}
              </Text>
            </TouchableOpacity>
            {showOthers && others.map(renderCandidate)}
          </View>
        )}

        <TouchableOpacity
          style={styles.cancel}
          onPress={() => setReplacing(false)}
          accessibilityRole="button"
        >
          <Text style={styles.cancelText}>Back</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.editHeader}>
        <View style={styles.spacer}>
          <Text style={styles.title} numberOfLines={1}>
            {employee?.name ?? 'Unknown staff'}
          </Text>
          <Text style={styles.subtitle}>
            {formatDayAndDate(assignment.date)} ·{' '}
            {SERVICE_LABELS[assignment.service]}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.replace}
          onPress={() => setReplacing(true)}
          accessibilityRole="button"
        >
          <Text style={styles.replaceText}>Replace</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.times}>
        <TimeStepper
          label="Start"
          value={times.start}
          onChange={(start) => setTimes((t) => ({ ...t, start }))}
        />
        <TimeStepper
          label="End"
          value={times.end}
          onChange={(end) => setTimes((t) => ({ ...t, end }))}
        />
        {!validTimes && (
          <Text style={styles.error}>End must be after start.</Text>
        )}
        {!isTemplateTimes && (
          <TouchableOpacity
            style={styles.link}
            onPress={() => setTimes({ start: template.start, end: template.end })}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>
              Reset to standard ({formatTimeRange(template.start, template.end)})
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.noteBlock}>
        <View style={styles.noteHeader}>
          <Text style={styles.noteLabel}>Note</Text>
          {!readOnly && (
            <Text
              style={[styles.noteCount, !validNote && styles.error]}
              accessibilityLabel={`${noteText.length} of ${MAX_SHIFT_NOTE_LENGTH} characters`}
            >
              {noteText.length}/{MAX_SHIFT_NOTE_LENGTH}
            </Text>
          )}
        </View>
        {readOnly ? (
          <Text style={assignment.notes ? styles.noteText : styles.muted}>
            {assignment.notes || 'No note'}
          </Text>
        ) : (
          <TextInput
            style={styles.noteInput}
            value={noteText}
            onChangeText={setNoteText}
            placeholder="e.g. cashier, barista, runner — or a short instruction"
            placeholderTextColor="#AAA"
            maxLength={MAX_SHIFT_NOTE_LENGTH}
            returnKeyType="done"
            accessibilityLabel="Shift note"
          />
        )}
      </View>

      <TouchableOpacity
        style={[
          styles.primary,
          (!dirty || !validTimes || !validNote) && styles.disabled,
        ]}
        disabled={!dirty || !validTimes || !validNote}
        onPress={() => {
          void onEdit(assignment.id, stagedPatch);
          onClose();
        }}
        accessibilityRole="button"
      >
        <Text style={styles.primaryText}>Save changes</Text>
      </TouchableOpacity>

      {confirmingRemove ? (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>
            Remove {employee?.name ?? 'this person'} from this shift? The hours
            stop counting for this week.
          </Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity
              style={styles.cancelOutline}
              onPress={() => setConfirmingRemove(false)}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.danger}
              onPress={() => {
                void onUnassign(assignment.id);
                onClose();
              }}
              accessibilityRole="button"
            >
              <Text style={styles.dangerFilledText}>Remove</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.dangerOutline}
          onPress={() => setConfirmingRemove(true)}
          accessibilityRole="button"
        >
          <Text style={styles.dangerText}>Remove from this shift</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={styles.cancel}
        onPress={onClose}
        accessibilityRole="button"
      >
        <Text style={styles.cancelText}>Close</Text>
      </TouchableOpacity>
    </ScrollView>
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
  content: { padding: 20, paddingBottom: 32, gap: 8 },
  title: { fontSize: 21, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 14, color: '#666' },
  editHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  replace: {
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  replaceText: { color: '#208AEF', fontSize: 15, fontWeight: '600' },
  segments: {
    flexDirection: 'row',
    backgroundColor: '#F2F2F2',
    borderRadius: 10,
    padding: 3,
    gap: 3,
    marginTop: 6,
  },
  segment: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { backgroundColor: '#fff' },
  segmentText: { fontSize: 15, fontWeight: '600', color: '#888' },
  segmentTextSelected: { color: '#111' },
  group: { paddingTop: 10 },
  othersToggle: { minHeight: 48, justifyContent: 'center' },
  othersText: { fontSize: 15, fontWeight: '600', color: '#888' },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#AAA',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: '#F2F2F2',
  },
  tick: { width: 20, fontSize: 17, color: 'transparent' },
  tickOn: { color: '#208AEF', fontWeight: '700' },
  optionName: { fontSize: 17, color: '#111', flexShrink: 1 },
  optionNameDone: { color: '#999' },
  note: { fontSize: 13, color: '#999' },
  spacer: { flex: 1 },
  muted: { fontSize: 15, color: '#999', paddingVertical: 8 },
  times: { gap: 10, paddingTop: 12 },
  noteBlock: { gap: 6, paddingTop: 12 },
  noteHeader: { flexDirection: 'row', alignItems: 'baseline' },
  noteLabel: { flex: 1, fontSize: 13, fontWeight: '700', color: '#666' },
  noteCount: { fontSize: 12, color: '#AAA' },
  noteInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#111',
  },
  noteText: { fontSize: 16, color: '#111', paddingVertical: 4 },
  link: { paddingVertical: 6 },
  linkText: { fontSize: 14, color: '#208AEF' },
  error: { color: '#C0261C', fontSize: 14 },
  primary: {
    backgroundColor: '#208AEF',
    borderRadius: 10,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  confirm: {
    backgroundColor: '#FFF4E5',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    marginTop: 8,
  },
  confirmText: { color: '#8A5300', fontSize: 14, lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  cancelOutline: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D8B98A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  danger: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerFilledText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  dangerOutline: {
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  dangerText: { color: '#C0261C', fontSize: 16, fontWeight: '600' },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  cancelText: { color: '#666', fontSize: 16, fontWeight: '600' },
});
