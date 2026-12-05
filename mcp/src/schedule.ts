// REVISION_SCHEDULE_PLAN §7: a revision schedule written as one line of text (set_revision_schedule), turned into the
// rule the server takes. The server checks the limits again and says why in a sentence.
import { ToolError } from './errors.js';

export type ScheduleRule =
    | { kind: 'spaced'; days: number[] }
    | { kind: 'dates'; dates: string[] }
    | { kind: 'weekly'; weekdays: number[] }
    | { kind: 'monthly'; day: number }
    | { kind: 'every'; days: number };

export const SCHEDULE_FORMS =
    '"1,3,7,21" (days from today), "2027-01-05,2027-02-01" (set days), "weekly:mon,thu", "monthly:15", "every:14", "default" (their usual schedule) or "same" (the schedule it had, to start a stopped one again)';

/** REVISION_SCHEDULE_PLAN §11 (N3): "same": start again on the schedule it had. */
export const SAME = 'same' as const;

const WEEKDAYS: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };

const bad = (): never => {
    throw new ToolError(`That schedule can't be read. Write one of: ${SCHEDULE_FORMS}.`);
};

/** The rule a line names, null for "default" (the user's usual schedule), SAME for "same" (the schedule it had). */
export function parseScheduleText(text: string): ScheduleRule | null | typeof SAME {
    const t = text.trim().toLowerCase().replace(/\s+/g, '');
    if (t === 'default' || t === '') return null;
    if (t === 'same' || t === 'resume' || t === 'again') return SAME;
    const [head, rest] = t.includes(':') ? [t.slice(0, t.indexOf(':')), t.slice(t.indexOf(':') + 1)] : ['', t];
    const list = rest.split(',').filter(Boolean);
    if (head === 'weekly') {
        const days = list.map((w) => WEEKDAYS[w.slice(0, 3)]);
        if (!days.length || days.some((d) => d === undefined)) return bad();
        return { kind: 'weekly', weekdays: [...new Set(days as number[])].sort((a, b) => a - b) };
    }
    if (head === 'monthly') {
        const day = Number(rest);
        return Number.isInteger(day) ? { kind: 'monthly', day } : bad();
    }
    if (head === 'every') {
        const days = Number(rest);
        return Number.isInteger(days) ? { kind: 'every', days } : bad();
    }
    if (head !== '') return bad();
    if (list.length && list.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))) return { kind: 'dates', dates: [...list].sort() };
    if (list.length && list.every((x) => /^\d+$/.test(x))) return { kind: 'spaced', days: list.map(Number) };
    return bad();
}
