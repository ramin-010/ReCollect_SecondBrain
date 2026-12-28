// Times, days and counts as words. Pure: no React, no device.

const pad = (n: number) => String(n).padStart(2, '0');

/** A local day as "YYYY-MM-DD". */
export const dayOfLocal = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Friday 25 December". Written by hand: Hermes on a phone does not always carry every locale. */
export const dateWords = (d: Date): string => `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** "9:30 pm". */
export function clockWords(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())} ${h < 12 ? 'am' : 'pm'}`;
}

/** "22:30" on their clock as "10:30 pm". */
export function hhmmWords(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return clockWords(d);
}

/** A line's or a question's end: an instant or a clock time. */
export const untilWords = (until: string): string => (until.includes('T') ? clockWords(until) : hhmmWords(until));

const DAY_MS = 86_400_000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "yesterday", "Monday" (this week), else "4 Nov". From a day ("YYYY-MM-DD") or an instant. */
export function dayWords(value: string, now = new Date()): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  const diff = Math.round((dayStart(now) - dayStart(d)) / DAY_MS);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  if (diff === -1) return 'tomorrow';
  if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()]!;
  return `${d.getDate()} ${MONTHS[d.getMonth()]!.slice(0, 3)}`;
}

/** "just now", "12 minutes ago", "3 hours ago", "yesterday", "4 Nov". */
export function agoWords(value: string | number, now = new Date()): string {
  const then = new Date(value);
  const mins = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60_000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24 && dayStart(now) === dayStart(then)) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return dayWords(then.toISOString(), now);
}

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const COUNTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** "Second review of four"; "Review 6" on a schedule that repeats without an end. */
export function reviewWords(cycle: number, cycles?: number | null): string {
  if (cycles === null) return `Review ${cycle}`;
  const total = cycles ?? 4;
  return cycle >= 1 && cycle <= ORDINALS.length && total <= COUNTS.length ? `${ORDINALS[cycle - 1]} review of ${COUNTS[total - 1]}` : `Review ${cycle} of ${total}`;
}

const REPEATS: Record<string, string> = { daily: 'every day', weekdays: 'on weekdays', weekly: 'every week' };
const DAY_NAMES: Record<string, string> = { mo: 'Mon', tu: 'Tue', we: 'Wed', th: 'Thu', fr: 'Fri', sa: 'Sat', su: 'Sun' };

/** "every day", "on weekdays", "on Mon, Wed". */
export const repeatWords = (r: string): string =>
  REPEATS[r] ??
  `on ${r
    .split(',')
    .map((d) => DAY_NAMES[d.trim()] ?? d.trim())
    .join(', ')}`;

/** "40 min", "1 h", "1 h 20 min". */
export function minutesWords(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const min = total % 60;
  return min ? `${h} h ${min} min` : `${h} h`;
}

/** The first name of "Asha Rao", or "" for an empty name. */
export const firstName = (name: string | null | undefined): string => name?.trim().split(/\s+/)[0] ?? '';

/** Kaaga's own name unless they gave it another. */
export const buddyName = (name: string | null | undefined): string => name?.trim() || 'Kaaga';

/** Where its words come from, in the person's terms. */
export const SOURCE_WORDS: Record<string, string> = {
  hook: 'Claude Code',
  ask_ai: 'This chat and Ask Kaaga',
  doc_ask: 'Ask Kaaga in a doc',
  answer: 'Your answers to its questions',
  agent: 'Notes your agents saved',
  tell: 'Tell Kaaga',
  app: 'This app',
  pocket: 'Your pocket notes',
  import: 'Chats you brought in',
  connector: 'Your other AI apps',
};

/**
 * A time as a person types it ("8:30 pm", "20:30", "9", "9pm", "0730") on a day.
 * Answers null for anything that is not a time on a clock.
 */
export function parseClock(text: string, day: Date = new Date()): Date | null {
  const m = /^\s*(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*$/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const half = m[3]?.toLowerCase().replace(/\./g, '');
  if (min > 59) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === 'pm' ? 12 : 0);
  } else if (h > 23) return null;
  const d = new Date(day);
  d.setHours(h, min, 0, 0);
  return d;
}
