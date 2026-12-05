// REVISION_SCHEDULE_PLAN §7: chosen schedules for the AI tools: the text forms, set_revision_schedule, a page's own
// schedule through schedule_revision, and the review count in the words.
import { afterEach, describe, expect, it } from 'vitest';
import { cycleText } from '../../src/format.js';
import { parseScheduleText } from '../../src/schedule.js';
import { connect, ok, type Harness } from './harness.js';

let h: Harness | undefined;
afterEach(async () => {
    await h?.close();
    h = undefined;
});

const LESSON = { topicId: 'tL', docId: 'docL', title: 'How the web works', subjectId: 'subjWeb', subjectName: 'Web basics' };
const pending = (days: string[], cycles: number | null = days.length) =>
    days.map((d, i) => ({ _id: `r${i + 1}`, cycleNumber: i + 1, cycles, intervalDays: 0, scheduledFor: d, status: 'pending', completedAt: null }));

describe('the schedule text', () => {
    it('reads the six forms', () => {
        expect(parseScheduleText('1, 3, 7, 21')).toEqual({ kind: 'spaced', days: [1, 3, 7, 21] });
        expect(parseScheduleText('2027-02-01,2027-01-05')).toEqual({ kind: 'dates', dates: ['2027-01-05', '2027-02-01'] });
        expect(parseScheduleText('weekly: Thu, mon')).toEqual({ kind: 'weekly', weekdays: [1, 4] });
        expect(parseScheduleText('monthly:15')).toEqual({ kind: 'monthly', day: 15 });
        expect(parseScheduleText('every:14')).toEqual({ kind: 'every', days: 14 });
        expect(parseScheduleText('default')).toBeNull();
    });

    it('a line it cannot read names the forms', () => {
        expect(() => parseScheduleText('fortnightly')).toThrow(/weekly:mon,thu/);
        expect(() => parseScheduleText('weekly:someday')).toThrow(/can't be read/);
    });

    it('cycleText says the schedule’s count, repeating, or 4 for an older server', () => {
        expect(cycleText(2, 5)).toBe('cycle 2/5');
        expect(cycleText(6, null)).toBe('cycle 6, repeating');
        expect(cycleText(1)).toBe('cycle 1/4');
    });
});

describe('set_revision_schedule', () => {
    it('a page inside a lesson: filed under the lesson’s subject with the schedule', async () => {
        h = await connect({
            'GET /api/topics/by-doc/docP': ok({ topic: null, chain: [], nextAction: { kind: 'start' }, lesson: LESSON }),
            'POST /api/topics': ok({ topic: { _id: 'tP', subjectId: 'subjWeb', docId: 'docP', title: 'DNS lookups' }, chain: pending(['2026-12-07'], null) }, 201),
        });
        const res = await h.call('set_revision_schedule', { docId: 'docP', schedule: 'weekly:mon,thu' });
        expect(h.requests[1]).toMatchObject({ method: 'POST', path: '/api/topics', body: { docId: 'docP', subjectId: 'subjWeb', startRevisions: true, schedule: { kind: 'weekly', weekdays: [1, 4] } } });
        expect(res.text).toContain('Scheduled "DNS lookups" on its own (under Web basics): reviews on next 2026-12-07, then repeating.');
    });

    it('a scheduled doc: the coming reviews change (PUT), done ones stay', async () => {
        h = await connect({
            'GET /api/topics/by-doc/docA': ok({ topic: { _id: 'tA', subjectId: 's', docId: 'docA', title: 'Heaps' }, chain: pending(['2026-12-06']), nextAction: { kind: 'early', next: pending(['2026-12-06'])[0] } }),
            'PUT /api/revisions/schedule': ok({ chain: pending(['2026-12-10', '2026-12-20']) }),
        });
        const res = await h.call('set_revision_schedule', { docId: 'docA', schedule: '5,15' });
        expect(h.requests[1]).toMatchObject({ method: 'PUT', path: '/api/revisions/schedule', body: { topicId: 'tA', schedule: { kind: 'spaced', days: [5, 15] } } });
        expect(res.text).toContain('coming reviews on 2026-12-10, 2026-12-20 (done ones stay)');
    });

    it('a stopped doc starts again with the schedule and joined pages', async () => {
        h = await connect({
            'GET /api/topics/by-doc/docA': ok({ topic: { _id: 'tA', subjectId: 's', docId: 'docA', title: 'Course' }, chain: [], nextAction: { kind: 'completed', stopped: true } }),
            'POST /api/revisions/start': ok({ chain: pending(['2026-12-08']), joined: [{ title: 'Part A' }] }, 201),
        });
        const res = await h.call('set_revision_schedule', { docId: 'docA', schedule: '3', pages: 'join' });
        expect(h.requests[1]).toMatchObject({ body: { topicId: 'tA', schedule: { kind: 'spaced', days: [3] }, pages: 'join' } });
        expect(res.text).toContain('1 page inside now revised with it ("Part A")');
    });
});

describe('schedule_revision on a page inside a lesson', () => {
    it('needs no subject: the lesson’s is used', async () => {
        h = await connect({
            'GET /api/topics/by-doc/docP': ok({ topic: null, chain: [], nextAction: { kind: 'start' }, lesson: LESSON }),
            'POST /api/topics': ok({ topic: { _id: 'tP', subjectId: 'subjWeb', docId: 'docP', title: 'DNS lookups' }, chain: pending(['2026-12-06', '2026-12-08'], 2) }, 201),
        });
        const res = await h.call('schedule_revision', { docId: 'docP' });
        expect(h.requests[1]).toMatchObject({ method: 'POST', path: '/api/topics', body: { docId: 'docP', subjectId: 'subjWeb', startRevisions: true } });
        expect(res.text).toContain('on its own (under Web basics)');
        expect(res.text).toContain('It leaves "How the web works"\'s reviews while it runs.');
    });
});
