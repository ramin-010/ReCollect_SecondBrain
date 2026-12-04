// TIME_TRUTH_PLAN stage 2: a chat's time as spans (whole turns, 5-minute pauses), cut by day and by what the chat is.
import { describe, expect, it } from 'vitest';
import { activeMinutes } from '../../src/hook.js';
import { countedSpans, dayPieces, fitSpans, spanMinutes, type Span, type Stamp } from '../../src/time.js';

/** A local time on this computer, as ISO. */
const at = (h: number, m: number, day = 4) => new Date(2026, 11, day, h, m).toISOString();
const p = (h: number, m: number, day?: number): Stamp => ({ at: at(h, m, day), k: 'p' });
const e = (h: number, m: number, day?: number): Stamp => ({ at: at(h, m, day), k: 'e' });
const mins = (stamps: Stamp[]) => spanMinutes(countedSpans(stamps));

describe('countedSpans: a turn counts whole, a pause 5 minutes', () => {
    it('a 40-minute reply is 40 minutes (the old rule counted 5)', () => {
        expect(mins([p(10, 0), e(10, 40)])).toBe(40);
        expect(countedSpans([p(10, 0), e(10, 40)])).toHaveLength(1);
    });
    it('a turn counts 60 minutes at most', () => {
        expect(mins([p(10, 0), e(12, 30)])).toBe(60);
    });
    it('a second message sent while the agent worked keeps the turn going', () => {
        expect(mins([p(10, 0), p(10, 10), e(10, 25)])).toBe(25);
    });
    it('after a reply, a pause counts 5 minutes; two turns are two spans', () => {
        const stamps = [e(10, 0), p(12, 0), e(12, 2)];
        expect(mins(stamps)).toBe(5 + 2);
        expect(countedSpans(stamps)).toHaveLength(2);
    });
    it('the chat start counts like an end', () => {
        expect(mins([{ at: at(9, 0), k: 's' }, p(9, 20), e(9, 30)])).toBe(5 + 10);
    });
    it('stamps without a kind give exactly the old activeMinutes', () => {
        let seed = 7;
        const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
        for (let run = 0; run < 200; run++) {
            const n = 1 + Math.floor(rnd() * 30);
            let t = Date.UTC(2026, 11, 4, 4, 0, 0);
            const stamps: string[] = [];
            for (let i = 0; i < n; i++) {
                t += Math.floor(rnd() * 20 * 60) * 1000;
                stamps.push(new Date(t).toISOString());
            }
            expect(mins(stamps.map((s) => ({ at: s })))).toBe(activeMinutes(stamps));
        }
    });
});

describe('dayPieces: one piece per day and per stretch of one kind', () => {
    it('a turn across this computer’s midnight is two pieces on two days', () => {
        const pieces = dayPieces(countedSpans([p(23, 50, 4), e(0, 20, 5)]), [], 'personal', at(23, 50, 4));
        expect(pieces.map((x) => [x.day, x.n, x.minutes])).toEqual([
            ['2026-12-04', 0, 10],
            ['2026-12-05', 0, 20],
        ]);
    });
    it('build, then /study, then /build again on one day: three stretches', () => {
        const stamps = [p(10, 0), e(10, 30), p(11, 0), e(11, 30), p(12, 0), e(12, 30)];
        const parts = [
            { at: at(11, 0), kind: 'study' as const, by: 'chat' as const },
            { at: at(12, 0), kind: 'personal' as const, by: 'chat' as const },
        ];
        const pieces = dayPieces(countedSpans(stamps), parts, 'personal', at(10, 0));
        expect(pieces.map((x) => [x.n, x.part?.kind ?? 'folder', x.minutes])).toEqual([
            [0, 'folder', 35],
            [1, 'study', 35],
            [2, 'personal', 30],
        ]);
    });
    it('a part said "from the start" covers the whole chat: one piece', () => {
        const pieces = dayPieces(countedSpans([p(10, 0), e(10, 30)]), [{ at: at(8, 0), kind: 'study', by: 'chat' }], 'personal', at(10, 0));
        expect(pieces).toHaveLength(1);
        expect(pieces[0]).toMatchObject({ n: 0, part: { kind: 'study' }, minutes: 30, from: at(10, 0), to: at(10, 30) });
    });
    it('a stretch under the minimum is not numbered: /study seconds after the start is the chat’s only stretch (review F7)', () => {
        const start = new Date(2026, 11, 4, 10, 0, 0).toISOString();
        const studyAt = new Date(2026, 11, 4, 10, 0, 20).toISOString();
        const stamps: Stamp[] = [{ at: start, k: 's' }, { at: studyAt, k: 'p' }, e(10, 30)];
        const pieces = dayPieces(countedSpans(stamps), [{ at: studyAt, kind: 'study', by: 'chat' }], 'personal', start, 2);
        expect(pieces.map((x) => [x.n, x.part?.kind, x.minutes])).toEqual([[0, 'study', 30]]);
        // Without a minimum the 20 seconds are their own stretch.
        expect(dayPieces(countedSpans(stamps), [{ at: studyAt, kind: 'study', by: 'chat' }], 'personal', start).map((x) => x.n)).toEqual([0, 1]);
    });
    it('the pieces add up to the chat’s minutes', () => {
        const stamps = [p(22, 0, 4), e(22, 50, 4), p(23, 40, 4), e(0, 30, 5), p(1, 0, 5), e(1, 10, 5)];
        const spans = countedSpans(stamps);
        const pieces = dayPieces(spans, [], 'personal', at(22, 0, 4));
        expect(pieces.reduce((a, x) => a + x.minutes, 0)).toBe(spanMinutes(spans));
    });
});

describe('fitSpans', () => {
    it('300 spans become 200, from the same first start to the same last end, joining the closest neighbours', () => {
        const spans: Span[] = Array.from({ length: 300 }, (_, i) => [i * 1000, i * 1000 + 600 + (i % 3) * 100] as Span);
        const fitted = fitSpans(spans);
        expect(fitted).toHaveLength(200);
        expect(fitted[0]![0]).toBe(0);
        expect(fitted.at(-1)![1]).toBe(spans.at(-1)![1]);
        for (let i = 1; i < fitted.length; i++) expect(fitted[i]![0]).toBeGreaterThan(fitted[i - 1]![1]);
    });
    it('fewer than the most: unchanged', () => {
        expect(fitSpans([[0, 10], [20, 30]])).toEqual([[0, 10], [20, 30]]);
    });
});
