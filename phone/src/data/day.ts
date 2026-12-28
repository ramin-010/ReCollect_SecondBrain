// Today's data and what can be done to it. Every change shows at once and rolls back with a line
// of words if the server refuses or cannot be reached (changes need a connection in 1.0: §A6).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { api, type Reminder, type TodayData } from '../api';
import { dayAfter, dayRows, daySummary, type DayRow } from '../logic/rows';
import { toast } from '../parts/Toast';
import { keys, onOpen } from './query';

const NOT_SAVED = 'That didn’t save. Check the connection and try again.';

export function useDay() {
  const q = useQuery({ queryKey: keys.today, queryFn: api.today, ...onOpen });
  const rows = useMemo(() => dayRows(q.data), [q.data]);
  const summary = useMemo(() => daySummary(rows), [rows]);
  return { ...q, rows, summary };
}

/** The day with one row flipped, as the server will answer it. */
function flipped(data: TodayData, row: DayRow, done: boolean): TodayData {
  const next: TodayData = { ...data };
  if (row.kind === 'review' && data.plan) {
    const from = done ? data.plan.planned : data.plan.doneToday;
    const item = from.find((r) => r._id === row.id);
    if (!item) return data;
    next.plan = {
      ...data.plan,
      planned: done ? data.plan.planned.filter((r) => r._id !== row.id) : [item, ...data.plan.planned],
      doneToday: done ? [...data.plan.doneToday, item] : data.plan.doneToday.filter((r) => r._id !== row.id),
    };
  } else if (row.kind === 'focus' && data.focus) {
    next.focus = { ...data.focus, items: data.focus.items.map((f) => (f._id === row.id ? { ...f, done } : f)) };
  } else if (row.kind === 'task' && data.tasks) {
    next.tasks = data.tasks.map((t) => (t._id === row.id ? { ...t, status: done ? 'complete' : 'pending', completedAt: done ? new Date().toISOString() : null } : t));
  }
  return next;
}

/** The day without one row (moved to another day, or removed). */
function without(data: TodayData, row: DayRow): TodayData {
  if (row.kind === 'review' && data.plan) return { ...data, plan: { ...data.plan, planned: data.plan.planned.filter((r) => r._id !== row.id) } };
  if (row.kind === 'focus' && data.focus) return { ...data, focus: { ...data.focus, items: data.focus.items.filter((f) => f._id !== row.id) } };
  if (row.kind === 'task' && data.tasks) return { ...data, tasks: data.tasks.filter((t) => t._id !== row.id) };
  return data;
}

export function useDayActions() {
  const qc = useQueryClient();

  const apply = useCallback(
    async (change: (data: TodayData) => TodayData, send: () => Promise<unknown>): Promise<boolean> => {
      await qc.cancelQueries({ queryKey: keys.today });
      const before = qc.getQueryData<TodayData>(keys.today);
      if (before) qc.setQueryData<TodayData>(keys.today, change(before));
      try {
        await send();
        void qc.invalidateQueries({ queryKey: keys.today });
        return true;
      } catch {
        if (before) qc.setQueryData<TodayData>(keys.today, before);
        toast.fail(NOT_SAVED);
        return false;
      }
    },
    [qc],
  );

  /** Tick or untick a row. */
  const tick = useCallback(
    (row: DayRow) => {
      const done = !row.done;
      const send = () => (row.kind === 'review' ? (done ? api.completeRevision(row.id) : api.uncompleteRevision(row.id)) : row.kind === 'focus' ? api.setFocusDone(row.id, done) : api.setTaskDone(row.id, done));
      return apply((d) => flipped(d, row, done), send);
    },
    [apply],
  );

  /** Move a review or a task to a later day; the line that says so offers Undo. */
  const moveTo = useCallback(
    async (row: DayRow, days: number, words: string) => {
      const data = qc.getQueryData<TodayData>(keys.today);
      if (!data || row.kind === 'focus') return;
      const day = dayAfter(data.today, days);
      const task = row.kind === 'task' ? data.tasks?.find((t) => t._id === row.id) : undefined;
      const was = task?.dueDate ?? null;
      // A task keeps its hour on the new day (nine in the morning when it had none).
      const at = new Date(`${day}T09:00:00`);
      if (was) {
        const old = new Date(was);
        at.setHours(old.getHours(), old.getMinutes(), 0, 0);
      }
      const ok = await apply((d) => without(d, row), () => (row.kind === 'review' ? api.rescheduleRevision(row.id, day) : api.moveTask(row.id, at.toISOString())));
      if (!ok) return;
      toast.say(`Moved to ${words}`, {
        title: 'Undo',
        run: () => {
          void (row.kind === 'review' ? api.rescheduleRevision(row.id, data.today) : api.moveTask(row.id, was ?? new Date().toISOString())).then(
            () => qc.invalidateQueries({ queryKey: keys.today }),
            () => toast.fail(NOT_SAVED),
          );
        },
      });
    },
    [apply, qc],
  );

  /** Take a focus line off today. */
  const removeFocus = useCallback((row: DayRow) => apply((d) => without(d, row), () => api.removeFocus(row.id)), [apply]);

  return { tick, moveTo, removeFocus };
}

export function useReminders() {
  return useQuery({ queryKey: keys.reminders, queryFn: api.remindersToday, ...onOpen });
}

export function useReminderActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.reminders });
  /**
   * A reminder set by its words makes a task of the same name, due at the reminder's own minute. A task he made himself
   * can look the same, so this is a guess: it may move that task's time along with the reminder's, and it may offer to
   * remove it, but it never deletes one by itself.
   */
  const ownTask = (r: Reminder): string | null => {
    const task = r.taskId ? qc.getQueryData<TodayData>(keys.today)?.tasks?.find((t) => t._id === r.taskId) : undefined;
    return task?.dueDate && Math.abs(Date.parse(task.dueDate) - Date.parse(r.at)) < 60_000 ? task._id : null;
  };

  /** Remove a reminder. Its task stays on Today; the line that says so offers to remove that too. */
  const remove = async (r: Reminder): Promise<boolean> => {
    const before = qc.getQueryData<Reminder[]>(keys.reminders);
    qc.setQueryData<Reminder[]>(keys.reminders, (list) => (list ?? []).filter((x) => x._id !== r._id));
    const own = ownTask(r);
    try {
      await api.cancelReminder(r._id);
      void refresh();
      void qc.invalidateQueries({ queryKey: keys.today });
      if (own)
        toast.say('Reminder removed. Its task stays.', {
          title: 'Remove both',
          run: () =>
            void api.deleteTask(own).then(
              () => qc.invalidateQueries({ queryKey: keys.today }),
              () => toast.fail(NOT_SAVED),
            ),
        });
      else toast.say('Reminder removed');
      return true;
    } catch {
      qc.setQueryData(keys.reminders, before);
      toast.fail(NOT_SAVED);
      return false;
    }
  };

  /**
   * Change its time or whether it rings. The server has no edit, so this is two calls, in the order that can never
   * lose the reminder: at a new time (or to make it ring) the new one is set first and only then the old one goes.
   * Only "make it silent" at the same minute has to cancel first (the server would take the new one for the old);
   * if setting it again then fails, the old one is put back.
   */
  const change = async (r: Reminder, next: { at?: Date; ring?: boolean }): Promise<boolean> => {
    const at = next.at ?? new Date(r.at);
    const ring = next.ring ?? r.ring;
    const before = qc.getQueryData<Reminder[]>(keys.reminders);
    const own = ownTask(r);
    const set = (to: { at: Date; ring: boolean }) => api.setReminder({ title: r.text, at: to.at.toISOString(), ring: to.ring, ...(r.repeat ? { repeat: r.repeat } : {}) });
    const sameMinute = Math.floor(at.getTime() / 60_000) === Math.floor(Date.parse(r.at) / 60_000);
    qc.setQueryData<Reminder[]>(keys.reminders, (list) => (list ?? []).map((x) => (x._id === r._id ? { ...x, at: at.toISOString(), ring, past: at.getTime() < Date.now() } : x)).sort((x, y) => x.at.localeCompare(y.at)));
    const settle = () => {
      void refresh();
      void qc.invalidateQueries({ queryKey: keys.today });
    };
    try {
      if (sameMinute && !ring && !r.past) {
        await api.cancelReminder(r._id);
        try {
          await set({ at, ring });
        } catch (err) {
          const back = await set({ at: new Date(r.at), ring: r.ring }).then(
            () => true,
            () => false,
          );
          if (!back) {
            qc.setQueryData(keys.reminders, before);
            settle();
            toast.fail(`The connection dropped and “${r.text}” is not set any more. Set it again.`);
            return false;
          }
          throw err;
        }
      } else {
        const made = await set({ at, ring });
        // The server may have changed the one that was there instead of making a second; then there is nothing to cancel.
        if (made._id !== r._id && !r.past) {
          const gone = await api.cancelReminder(r._id).then(
            () => true,
            () => false,
          );
          if (!gone) {
            settle();
            toast.fail('The new time is set, but the old one is still there. Remove it from the list.');
            return false;
          }
        }
        if (own && next.at) await api.moveTask(own, at.toISOString()).catch(() => undefined);
      }
      settle();
      return true;
    } catch {
      qc.setQueryData(keys.reminders, before);
      settle();
      toast.fail(NOT_SAVED);
      return false;
    }
  };

  /** The thing it reminds about is done: its task is ticked, and it will not remind. */
  const done = async (r: Reminder): Promise<boolean> => {
    if (!r.taskId) return false;
    const before = qc.getQueryData<Reminder[]>(keys.reminders);
    qc.setQueryData<Reminder[]>(keys.reminders, (list) => (list ?? []).filter((x) => x._id !== r._id));
    try {
      await api.setTaskDone(r.taskId, true);
      if (!r.past) await api.cancelReminder(r._id).catch(() => undefined);
      void refresh();
      void qc.invalidateQueries({ queryKey: keys.today });
      return true;
    } catch {
      qc.setQueryData(keys.reminders, before);
      toast.fail(NOT_SAVED);
      return false;
    }
  };

  return { remove, change, done };
}

export function useBuddyToday() {
  return useQuery({ queryKey: keys.buddyToday, queryFn: api.buddyToday, ...onOpen });
}
