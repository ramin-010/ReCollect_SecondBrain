// Today's rows: what the day asks, as one list. Pure, so it is tested without a screen.
import type { PlanItem, TodayData } from '../api/types';
import { dayOfLocal, reviewWords } from './words';

export type RowKind = 'review' | 'focus' | 'task';

export interface DayRow {
  key: string;
  kind: RowKind;
  id: string;
  title: string;
  meta: string;
  minutes: number | null;
  done: boolean;
  /** A review's doc, when it has one to open. */
  docId: string | null;
  /** A task's days late (0: due today). */
  late: number;
}

/** Engine constants (LOOP_V2_SPEC §2): the first review takes about 8 minutes, later ones 5. */
export function estimateMinutes(item: { cycleNumber: number; minutes?: number }): number {
  if (typeof item.minutes === 'number' && item.minutes > 0) return item.minutes;
  return item.cycleNumber <= 1 ? 8 : 5;
}

const review = (r: PlanItem, done: boolean): DayRow => ({
  key: `r${r._id}`,
  kind: 'review',
  id: r._id,
  title: r.title,
  meta: reviewWords(r.cycleNumber, r.cycles),
  minutes: estimateMinutes(r),
  done,
  docId: r.docId ?? null,
  late: 0,
});

/** Open rows first (reviews, focus lines, tasks due or late), then what was done today. */
export function dayRows(data: TodayData | undefined | null): DayRow[] {
  if (!data) return [];
  const today = data.today;
  const open: DayRow[] = [];
  const done: DayRow[] = [];
  // An older server sends no plan: everything due or overdue stands in for it.
  const planned = data.plan?.planned ?? [...(data.revisions?.dueToday ?? []), ...(data.revisions?.overdue ?? [])];
  const doneToday = data.plan?.doneToday ?? data.revisions?.doneToday ?? [];
  for (const r of planned) open.push(review(r, false));
  for (const r of doneToday) done.push(review(r, true));
  for (const f of data.focus?.items ?? []) (f.done ? done : open).push({ key: `f${f._id}`, kind: 'focus', id: f._id, title: f.text, meta: 'Focus', minutes: null, done: f.done, docId: null, late: 0 });
  for (const t of data.tasks ?? []) {
    const finished = t.status === 'complete';
    if (finished) {
      if (!t.completedAt || dayOfLocal(new Date(t.completedAt)) !== today) continue;
      done.push({ key: `t${t._id}`, kind: 'task', id: t._id, title: t.title, meta: 'Task', minutes: null, done: true, docId: null, late: 0 });
      continue;
    }
    if (!t.dueDate) continue;
    const due = dayOfLocal(new Date(t.dueDate));
    if (due > today) continue;
    const late = Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${due}T12:00:00`)) / 86_400_000);
    open.push({ key: `t${t._id}`, kind: 'task', id: t._id, title: t.title, meta: late > 0 ? `Task · ${late} ${late === 1 ? 'day' : 'days'} late` : 'Task · due today', minutes: null, done: false, docId: null, late });
  }
  return [...open, ...done];
}

/** "3 left · about 18 min", "All 5 done", or "" when the day asks nothing. */
export function daySummary(rows: DayRow[]): string {
  if (!rows.length) return '';
  const left = rows.filter((r) => !r.done);
  if (!left.length) return rows.length === 1 ? 'Done for today' : `All ${rows.length} done`;
  const minutes = left.reduce((sum, r) => sum + (r.minutes ?? 0), 0);
  return `${left.length} left${minutes ? ` · about ${minutes} min` : ''}`;
}

/** Tomorrow and the days after, as "YYYY-MM-DD", from the server's own today. */
export function dayAfter(today: string, days: number): string {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + days);
  return dayOfLocal(d);
}
