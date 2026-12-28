// What a row on Home opens. A task or a focus line opens its detail; holding any row opens the
// same sheet. Each action is one row of words with an icon in the text's ink.
import { ArrowRight, BellOff, BellRing, CalendarDays, CalendarPlus, Check, Clock, FileText, MessageSquareReply, RotateCcw, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { Reminder } from '../api';
import type { DayRow } from '../logic/rows';
import { clockWords, parseClock, repeatWords } from '../logic/words';
import { Button, Field, T } from '../parts/base';
import { Sheet, SheetAction } from '../parts/Sheet';
import { space } from '../theme';

export interface RowSheetProps {
  row: DayRow | null;
  onClose: () => void;
  onTick: (row: DayRow) => void;
  onMove: (row: DayRow, days: number, words: string) => void;
  onRemove: (row: DayRow) => void;
  onOpenDoc: (docId: string) => void;
  /** null: Kaaga's AI is off, so there is nobody to tell. */
  onAbout: ((row: DayRow) => void) | null;
}

const KIND_WORDS: Record<DayRow['kind'], string> = { review: 'review', task: 'task', focus: 'focus line' };

export function RowSheet({ row, onClose, onTick, onMove, onRemove, onOpenDoc, onAbout }: RowSheetProps) {
  // The last row stays drawn while the sheet closes.
  const [shown, setShown] = useState<DayRow | null>(row);
  useEffect(() => {
    if (row) setShown(row);
  }, [row]);
  const r = row ?? shown;
  if (!r) return null;
  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Sheet open={!!row} onClose={onClose} title={r.title}>
      <T v="meta" c="ink3" style={{ marginBottom: space.s }}>
        {r.meta}
        {r.minutes ? ` · ${r.minutes} min` : ''}
      </T>
      {r.kind === 'review' && r.docId ? <SheetAction icon={FileText} title="Open the note" onPress={act(() => onOpenDoc(r.docId!))} testID="row-open" /> : null}
      <SheetAction icon={r.done ? RotateCcw : Check} title={r.done ? 'Not done after all' : 'Done'} onPress={act(() => onTick(r))} testID="row-done" />
      {!r.done && r.kind !== 'focus' ? (
        <>
          <SheetAction icon={ArrowRight} title="Tomorrow" onPress={act(() => onMove(r, 1, 'tomorrow'))} testID="row-tomorrow" />
          <SheetAction icon={CalendarDays} title="In three days" onPress={act(() => onMove(r, 3, 'three days from now'))} testID="row-3days" />
          <SheetAction icon={CalendarPlus} title="Next week" onPress={act(() => onMove(r, 7, 'next week'))} testID="row-week" />
        </>
      ) : null}
      {r.kind === 'focus' && !r.done ? <SheetAction icon={Trash2} title="Take it off today" onPress={act(() => onRemove(r))} testID="row-remove" /> : null}
      {onAbout ? <SheetAction icon={MessageSquareReply} title="Tell Kaaga about this" hint={`Your next message will be about this ${KIND_WORDS[r.kind]}`} onPress={act(() => onAbout(r))} testID="row-about" /> : null}
    </Sheet>
  );
}

export function ReminderSheet({ reminder, onClose, onChange, onRemove, onDone }: { reminder: Reminder | null; onClose: () => void; onChange: (r: Reminder, next: { at?: Date; ring?: boolean }) => void; onRemove: (r: Reminder) => void; onDone: (r: Reminder) => void }) {
  const [shown, setShown] = useState<Reminder | null>(reminder);
  const [typed, setTyped] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (reminder) {
      setShown(reminder);
      setTyped('');
      setBad(false);
    }
  }, [reminder]);
  const r = reminder ?? shown;
  if (!r) return null;
  const at = new Date(r.at);
  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const later = (minutes: number) => new Date(Math.max(Date.now(), at.getTime()) + minutes * 60_000);
  const setTyped_ = () => {
    const when = parseClock(typed);
    if (!when) {
      setBad(true);
      return;
    }
    // A time already gone today means tomorrow.
    if (when.getTime() < Date.now()) when.setDate(when.getDate() + 1);
    onClose();
    onChange(r, { at: when });
  };
  return (
    <Sheet open={!!reminder} onClose={onClose} title={r.text}>
      <T v="meta" c="ink3" style={{ marginBottom: space.s }}>
        {clockWords(r.at)} · {r.ring ? (r.past ? 'Rang' : 'Rings') : 'Silent'} · set by {r.by === 'buddy' ? 'Kaaga' : 'you'}
        {r.repeat ? ` · ${repeatWords(r.repeat)}` : ''}
      </T>
      {r.taskId ? <SheetAction icon={Check} title="Done" hint={r.past ? undefined : 'It won’t remind you then'} onPress={act(() => onDone(r))} testID="rem-done" /> : null}
      {r.past ? null : <SheetAction icon={r.ring ? BellOff : BellRing} title={r.ring ? 'Make it silent' : 'Make it ring'} hint={r.ring ? 'A notification, no sound' : 'For a minute, and once more if you miss it'} onPress={act(() => onChange(r, { ring: !r.ring }))} testID="rem-ring" />}
      <SheetAction icon={Clock} title={r.past ? 'Again in ten minutes' : 'Ten minutes later'} hint={r.repeat ? 'From now on, every time it repeats' : undefined} onPress={act(() => onChange(r, { at: later(10) }))} testID="rem-10" />
      <SheetAction icon={Clock} title={r.past ? 'Again in an hour' : 'An hour later'} hint={r.repeat ? 'From now on, every time it repeats' : undefined} onPress={act(() => onChange(r, { at: later(60) }))} testID="rem-60" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.xs }}>
        <Field
          value={typed}
          onChangeText={(t) => {
            setTyped(t);
            setBad(false);
          }}
          placeholder="Another time, like 8:30 pm"
          accessibilityLabel="Another time"
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={setTyped_}
          testID="rem-time"
          style={{ flex: 1 }}
        />
        <Button title="Set" kind="main" onPress={setTyped_} disabled={!typed.trim()} testID="rem-set" />
      </View>
      {bad ? (
        <T v="meta" c="danger" style={{ marginTop: 6 }} testID="rem-bad">
          That is not a time I can read. Try 8:30 pm or 20:30.
        </T>
      ) : null}
      {r.past ? null : (
        <>
          <View style={{ height: space.s }} />
          <SheetAction icon={Trash2} title="Remove this reminder" danger onPress={act(() => onRemove(r))} testID="rem-remove" />
        </>
      )}
    </Sheet>
  );
}
