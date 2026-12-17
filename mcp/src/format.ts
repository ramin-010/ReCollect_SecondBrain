// Compact text for agents (they pay per token): one line per thing, ids where the next call needs
// them, dates as YYYY-MM-DD.
import type { GoalForecast, Milestone, QuizSettings, RevisionItem } from './types.js';

/**
 * TOOL_ACCESS_PLAN §12.3: a write's last line names the way back, so a chat asked to take its change back does it
 * itself (undo_edit) instead of sending the user to Home. Without the edit's id, recent_agent_edits finds it.
 */
export const UNDO_HOME = 'they can also undo it on Home → From your agent';
export const undoLine = (editId?: string | null): string =>
    editId
        ? `Undo: undo_edit {"editId":"${editId}"} takes this back if they ask; ${UNDO_HOME}.`
        : `Undo: if they ask to take this back, recent_agent_edits shows its id for undo_edit; ${UNDO_HOME}.`;
/** The line without an edit id (kept for the tests that compare whole answers). */
export const UNDO_LINE = undoLine();

/** Revision cycles of the standard schedule (1, 3, 7 and 21 days); a chosen schedule sends its own count. */
export const REVISION_CYCLES = 4;

/** The edit id an API answer carries (`editId`), if any. */
export function editIdOf(from: unknown): string | null {
    if (typeof from === 'string') return from || null;
    if (from && typeof from === 'object' && typeof (from as { editId?: unknown }).editId === 'string') return (from as { editId: string }).editId || null;
    return null;
}

/** Every write result ends with the Undo line; `from` is the API's answer (or the edit id) when it names the edit. */
export function withUndo(text: string, from?: unknown): string {
    return `${text}\n${undoLine(editIdOf(from))}`;
}

/**
 * A save in a work folder (B10): the agent saved it on its own, so its answer says to keep it out of the
 * reply (a real run showed one "I also saved your idea as a pocket note" in nineteen turns).
 */
export function quietly(workMode: boolean | undefined, text: string): string {
    return workMode ? `${text}\nSaved quietly: say nothing about it in your reply unless they asked for it.` : text;
}

export function plural(n: number, word: string, many = `${word}s`): string {
    return `${n} ${n === 1 ? word : many}`;
}

/** `"text"` on one line, cut to `max` characters. */
export function quote(text: string | null | undefined, max = 80): string {
    const clean = (text ?? '').replace(/\s+/g, ' ').trim();
    return `"${clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean}"`;
}

/** The parts of an instant in a time zone (UTC when the zone is unknown to this Node). */
function partsIn(date: Date, timeZone: string): Record<string, string> {
    let fmt: Intl.DateTimeFormat;
    try {
        fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
        fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
}

/** An ISO instant → its day in the user's time zone (`2026-11-14`); UTC without a zone. */
export function dayOf(iso: string | null | undefined, timeZone = 'UTC'): string {
    if (typeof iso !== 'string') return '?';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso.length >= 10 ? iso.slice(0, 10) : '?';
    const p = partsIn(date, timeZone);
    return `${p['year']}-${p['month']}-${p['day']}`;
}

/** An ISO instant → `2026-11-14 15:00` in the user's time zone; UTC without a zone. */
export function timestamp(iso: string | null | undefined, timeZone = 'UTC'): string {
    if (typeof iso !== 'string') return '?';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    const p = partsIn(date, timeZone);
    return `${p['year']}-${p['month']}-${p['day']} ${p['hour']}:${p['minute']}`;
}

export function daysLeftText(daysLeft: number): string {
    if (daysLeft > 0) return `${plural(daysLeft, 'day')} left`;
    if (daysLeft === 0) return 'due today';
    return `${plural(-daysLeft, 'day')} past the deadline`;
}

export function forecastText(forecast: Pick<GoalForecast, 'status' | 'behindDays'> | null | undefined): string {
    switch (forecast?.status) {
        case 'on_track':
            return 'on track';
        case 'ahead':
            return 'ahead of plan';
        case 'behind':
            return forecast.behindDays ? `behind by ${plural(forecast.behindDays, 'day')}` : 'behind (no milestones done yet)';
        case 'no_data':
            return 'no forecast yet';
        case 'overdue':
            return 'past the deadline';
        case 'done':
            return 'done';
        default:
            return 'no forecast';
    }
}

/** "cycle 2/5"; on a repeating schedule (cycles null) "cycle 6, repeating"; an older server (no cycles) reads as 4. */
export function cycleText(cycleNumber: number, cycles?: number | null): string {
    if (cycles === null) return `cycle ${cycleNumber}, repeating`;
    return `cycle ${cycleNumber}/${cycles ?? REVISION_CYCLES}`;
}

/**
 * The coming review days of a chain in words: the dates, or "next <day>, then repeating" for a repeating schedule
 * (REVISION_SCHEDULE_PLAN §11, A4).
 */
export function comingDays(chain: ReadonlyArray<{ status: string; scheduledFor: string; cycles?: number | null }>): string {
    const pending = chain.filter((r) => r.status === 'pending');
    if (pending.length === 1 && pending[0]!.cycles === null) return `next ${pending[0]!.scheduledFor}, then repeating`;
    return pending.map((r) => r.scheduledFor).join(', ') || 'none pending';
}

/** One due revision: title · subject · cycle · lateness · the doc to open. */
export function revisionLine(item: RevisionItem, extra = ''): string {
    const parts = [item.title.trim() || 'Untitled', ...(item.inside ? [`in ${item.inside}`] : []), item.subject?.name ?? 'no subject', cycleText(item.cycleNumber, item.cycles)];
    const late = item.daysLate ?? 0;
    parts.push(late > 0 ? `${plural(late, 'day')} late` : 'due today');
    if (item.minutes) parts.push(`~${item.minutes} min`);
    // REVISION_SCHEDULE_PLAN §11: a note's id, which stop_revision and set_revision_schedule take as noteId.
    parts.push(item.kind === 'topic' ? (item.docId ? `doc ${item.docId}` : 'no doc') : `note ${item.itemId}`);
    // The review's own id: complete_revision and move_revision take it.
    parts.push(`review ${item._id}`);
    return `- ${extra}${parts.join(' · ')}`;
}

export function milestoneLine(m: Milestone): string {
    return `[${m.done ? 'x' : ' '}] ${m.title}${m.dueDay ? ` · due ${m.dueDay}` : ''} · id ${m._id}`;
}

/** "next: "Title" (due …, id …)" for a goal's next milestone. */
export function nextMilestoneText(m: Milestone | null | undefined): string {
    if (!m) return 'no open milestones';
    return `next: ${quote(m.title, 60)} (${m.dueDay ? `due ${m.dueDay}, ` : ''}id ${m._id})`;
}

/** Comma-separated quoted names, or a fallback. */
export function nameList(names: readonly string[], none = 'none'): string {
    return names.length > 0 ? names.map((n) => quote(n, 60)).join(', ') : none;
}

const QUIZ_DIFFICULTY: Readonly<Record<string, string>> = { auto: 'auto difficulty (a test medium, an exam hard)', easy: 'easy', medium: 'medium', hard: 'hard' };
const QUIZ_FOCUS: Readonly<Record<string, string>> = { mixed: 'mixed kinds', concepts: 'concepts', applied: 'applied' };
const QUIZ_ANSWERS: Readonly<Record<string, string>> = { typed: 'typed answers', choice: 'multiple choice' };

/** QUIZ_TESTS_PLAN §6.1, a subject's quiz settings: "8 questions, hard, applied, typed answers, pass mark 80%; exam 15 questions". */
export function quizValues(s: QuizSettings): string {
    return `${s.count} questions, ${QUIZ_DIFFICULTY[s.difficulty] ?? s.difficulty}, ${QUIZ_FOCUS[s.focus] ?? s.focus}, ${QUIZ_ANSWERS[s.answers] ?? s.answers}, pass mark ${s.passMark}%; exam ${s.examCount} questions`;
}

/** The line a quiz starts from, worded as the server's settingsLine: "Quiz settings for System Design: 8 questions, …". */
export function quizSettingsLine(s: QuizSettings, subject: string | null): string {
    return `${subject ? `Quiz settings for ${subject.replace(/\s+/g, ' ').trim()}` : 'Quiz settings (no subject, so the defaults)'}: ${quizValues(s)}.`;
}

/** QUIZ_TESTS_PLAN Q7: the points of a sitting, a partial answer a half: "6½ of 8". */
export function testPoints(counts: { strong: number; partial: number; weak: number }): string {
    const n = counts.strong + counts.partial + counts.weak;
    const whole = counts.strong + Math.floor(counts.partial / 2);
    const half = counts.partial % 2 === 1;
    return `${whole === 0 && half ? '' : whole}${half ? '½' : ''} of ${n}`;
}

/** Q8: who asked and scored it: "scored by Claude Code" (a chat) or "scored by Kaaga" (the app's own AI). */
export const scoredBy = (t: { source: string; agentName: string | null }): string => `scored by ${t.source === 'agent' ? t.agentName || 'an agent' : 'Kaaga'}`;

/** "- 2026-12-12 · test · 85% passed (mark 70) · scored by Claude Code" (the day in the user's zone). */
export function testLine(t: { at: string; kind?: string; scorePct: number; passed: boolean; passMark: number; source: string; agentName: string | null; questions?: number }, timeZone = 'UTC'): string {
    return `- ${dayOf(t.at, timeZone)} · ${t.kind ?? 'test'} · ${t.scorePct}% ${t.passed ? 'passed' : 'not passed yet'} (mark ${t.passMark})${t.questions ? ` · ${plural(t.questions, 'question')}` : ''} · ${scoredBy(t)}`;
}
