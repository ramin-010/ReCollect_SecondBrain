// TIME_TRUTH_PLAN stage 2: a chat's time as spans. Pure functions, no I/O.
//
// A stamp has a kind: 'p' (the user sent a message), 'e' (the agent's reply ended), 's' (the chat started). Between two
// stamps in a row the time counted is the gap, at most TURN_MAX after a prompt (the agent is working, or a second
// message was sent while it worked) and at most GAP_MAX after an end or a start (the user reading, or away). A stamp
// without a kind (written before 0.6.0) counts as an end, which is exactly the old rule (every gap ≤ 5 minutes).
//
// Each counted gap is a span [from, from + counted] in whole seconds; touching spans are one. A chat's minutes are its
// spans' total. Spans are cut at this computer's local midnights and where the chat changed what it is (a /study in a
// build folder), so each day's stretch of each kind is one piece: one row on the server.
import type { ChatPart, FolderKind } from './folders.js';

export type StampKind = 'p' | 'e' | 's';
export interface Stamp {
    at: string;
    k?: StampKind;
}
/** [from, to) in whole seconds since 1970. */
export type Span = [number, number];

export const TURN_MAX_MS = 60 * 60_000;
export const GAP_MAX_MS = 5 * 60_000;
/** The most spans a row carries (the server keeps as many). */
export const SPANS_MAX = 200;

/** The spans' total, in whole minutes. */
export const spanMinutes = (spans: readonly Span[]): number => Math.round(spans.reduce((a, [f, t]) => a + (t - f), 0) / 60);

/** Sorted, overlapping or touching spans joined, empty ones dropped. */
export function joinSpans(spans: readonly Span[]): Span[] {
    const sorted = spans.filter(([f, t]) => Number.isFinite(f) && Number.isFinite(t) && t > f).sort((a, b) => a[0] - b[0]);
    const out: Span[] = [];
    for (const [f, t] of sorted) {
        const last = out[out.length - 1];
        if (last && f <= last[1]) last[1] = Math.max(last[1], t);
        else out.push([f, t]);
    }
    return out;
}

/** The counted time of a chat (see the head of this file). */
export function countedSpans(stamps: readonly Stamp[]): Span[] {
    const s = stamps
        .map((x) => ({ t: Math.floor(Date.parse(x.at) / 1000), k: x.k ?? 'e' }))
        .filter((x) => Number.isFinite(x.t))
        .sort((a, b) => a.t - b.t);
    const spans: Span[] = [];
    for (let i = 1; i < s.length; i++) {
        const prev = s[i - 1]!;
        const max = (prev.k === 'p' ? TURN_MAX_MS : GAP_MAX_MS) / 1000;
        const gap = s[i]!.t - prev.t;
        if (gap > 0) spans.push([prev.t, prev.t + Math.min(gap, max)]);
    }
    return joinSpans(spans);
}

/** At most SPANS_MAX: the two neighbours with the smallest gap between them become one, until they fit. */
export function fitSpans(spans: readonly Span[], max: number = SPANS_MAX): Span[] {
    const out = joinSpans(spans);
    while (out.length > max) {
        let best = 0;
        for (let i = 1; i < out.length - 1; i++) if (out[i + 1]![0] - out[i]![1] < out[best + 1]![0] - out[best]![1]) best = i;
        out.splice(best, 2, [out[best]![0], out[best + 1]![1]]);
    }
    return out;
}

/** One day's stretch of one kind of a chat: one row on the server. */
export interface DayPiece {
    /** The day on this computer's clock, YYYY-MM-DD. */
    day: string;
    /** 0 = the day's first stretch; a change of what the chat is starts the next. */
    n: number;
    /** What the chat was here, when someone said so (null: its folder's kind). */
    part: ChatPart | null;
    spans: Span[];
    minutes: number;
    /** ISO: the first span's start and the last span's end. */
    from: string;
    to: string;
}

const RANK: Record<ChatPart['by'], number> = { agent: 1, chat: 2 };
const pad2 = (n: number) => String(n).padStart(2, '0');
/** The day of a moment on this computer's clock. */
export const localDayOf = (sec: number): string => {
    const d = new Date(sec * 1000);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
/** The next local midnight after a moment (seconds). */
const nextMidnightSec = (sec: number): number => {
    const d = new Date(sec * 1000);
    return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() / 1000);
};

/**
 * Where the chat changed what it is (EASY_SETUP_PLAN §7, the rules of `splitSession`): a part from the chat's start
 * (or before it) covers the start; the same kind twice in a row is one part, the stronger word kept.
 */
export function partBounds(parts: readonly ChatPart[], folderKind: FolderKind, startedAt: string): Array<{ t: number; part: ChatPart | null }> {
    const start = Math.floor(Date.parse(startedAt) / 1000);
    const marks = parts
        .map((p) => ({ part: p, t: Math.max(start, Math.floor(Date.parse(p.at) / 1000)) }))
        .filter((m) => Number.isFinite(m.t))
        .sort((a, b) => a.t - b.t);
    const bounds: Array<{ t: number; part: ChatPart | null }> = [{ t: Number.isFinite(start) ? start : -Infinity, part: null }];
    for (const m of marks) {
        const last = bounds[bounds.length - 1]!;
        const lastKind = last.part?.kind ?? folderKind;
        if (m.t <= last.t) last.part = m.part;
        else if (m.part.kind === lastKind) {
            if (!last.part || RANK[m.part.by] > RANK[last.part.by]) last.part = { ...m.part, at: new Date(last.t * 1000).toISOString() };
        } else bounds.push({ t: m.t, part: m.part });
    }
    return bounds;
}

/**
 * The spans cut at each local midnight and at each change of what the chat is, grouped as day pieces. A piece under
 * `minMinutes` is dropped **before** the day's stretches are numbered (review F7, 12-04): a chat that says `/study` a few
 * seconds after its start has one stretch, `n: 0`, so its row is the key the agent was told. A stretch that is over
 * never grows, so the numbers of those after it never shift.
 */
export function dayPieces(spans: readonly Span[], parts: readonly ChatPart[], folderKind: FolderKind, startedAt: string, minMinutes = 0): DayPiece[] {
    const bounds = partBounds(parts, folderKind, startedAt);
    const segOf = (t: number) => {
        let seg = 0;
        for (let j = 1; j < bounds.length; j++) if (bounds[j]!.t <= t) seg = j;
        return seg;
    };
    // Every span cut into slices that stay in one day and one part.
    const slices: Array<{ day: string; seg: number; span: Span }> = [];
    for (const [f, t] of joinSpans(spans)) {
        let from = f;
        while (from < t) {
            const seg = segOf(from);
            const nextBound = seg + 1 < bounds.length ? bounds[seg + 1]!.t : Infinity;
            const to = Math.min(t, nextMidnightSec(from), nextBound);
            slices.push({ day: localDayOf(from), seg, span: [from, to] });
            from = to;
        }
    }
    // A day's slices in order; a new part segment on that day starts the next stretch.
    const groups: Array<{ day: string; seg: number; spans: Span[] }> = [];
    for (const s of slices) {
        const cur = groups[groups.length - 1];
        if (cur && cur.day === s.day && cur.seg === s.seg) cur.spans.push(s.span);
        else groups.push({ day: s.day, seg: s.seg, spans: [s.span] });
    }
    const pieces: DayPiece[] = [];
    for (const g of groups) {
        const sp = joinSpans(g.spans);
        const minutes = spanMinutes(sp);
        if (minutes < minMinutes) continue;
        const prev = pieces[pieces.length - 1];
        pieces.push({
            day: g.day,
            n: prev && prev.day === g.day ? prev.n + 1 : 0,
            part: bounds[g.seg]!.part,
            spans: sp,
            minutes,
            from: new Date(sp[0]![0] * 1000).toISOString(),
            to: new Date(sp[sp.length - 1]![1] * 1000).toISOString(),
        });
    }
    return pieces;
}
