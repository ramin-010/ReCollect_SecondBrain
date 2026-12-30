// The app's pure logic, without a screen: words for times and days, the day's rows, the typed
// log line, a shared link, Markdown, and the stream's events.
// Run: npm test   (node --test with the app's TypeScript read as it is)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TodayData } from '../src/api/types';
import { takeFrames } from '../src/logic/frames';
import { parseBlocks, parseInline } from '../src/logic/markdown';
import { dayAfter, dayRows, daySummary, estimateMinutes } from '../src/logic/rows';
import { parseSessionLog, sharedForLog } from '../src/logic/sessionLog';
import { LOOKS, type Palette } from '../src/theme/tokens';
import { agoWords, buddyName, clockWords, dateWords, dayOfLocal, dayWords, firstName, hhmmWords, minutesWords, parseClock, repeatWords, reviewWords } from '../src/logic/words';

const at = (h: number, m = 0, day = 25) => new Date(2026, 11, day, h, m, 0, 0);

describe('words', () => {
  it('says a clock time the way a person does', () => {
    assert.equal(clockWords(at(21, 30)), '9:30 pm');
    assert.equal(clockWords(at(0, 5)), '12:05 am');
    assert.equal(clockWords(at(12, 0)), '12:00 pm');
    assert.equal(hhmmWords('07:05'), '7:05 am');
  });
  it('names the date without a locale table', () => {
    assert.equal(dateWords(at(9)), 'Friday 25 December');
    assert.equal(dayOfLocal(at(9)), '2026-12-25');
  });
  it('names a day against today', () => {
    const now = at(10);
    assert.equal(dayWords('2026-12-25', now), 'today');
    assert.equal(dayWords('2026-12-24', now), 'yesterday');
    assert.equal(dayWords('2026-12-26', now), 'tomorrow');
    assert.equal(dayWords('2026-12-22', now), 'Tuesday');
    assert.equal(dayWords('2026-11-04', now), '4 Nov');
  });
  it('says how long ago', () => {
    const now = at(15);
    assert.equal(agoWords(at(14, 59, 25).getTime() + 30_000, now), 'just now');
    assert.equal(agoWords(at(14, 40).getTime(), now), '20 minutes ago');
    assert.equal(agoWords(at(12).getTime(), now), '3 hours ago');
    assert.equal(agoWords(at(22, 0, 24).getTime(), now), 'yesterday');
  });
  it('counts reviews in words, and a repeating one by its number', () => {
    assert.equal(reviewWords(2, 4), 'Second review of four');
    assert.equal(reviewWords(1), 'First review of four');
    assert.equal(reviewWords(6, null), 'Review 6');
    assert.equal(reviewWords(14, 20), 'Review 14 of 20');
  });
  it('says a repeat', () => {
    assert.equal(repeatWords('daily'), 'every day');
    assert.equal(repeatWords('weekdays'), 'on weekdays');
    assert.equal(repeatWords('mo,we'), 'on Mon, Wed');
  });
  it('says minutes', () => {
    assert.equal(minutesWords(40), '40 min');
    assert.equal(minutesWords(60), '1 h');
    assert.equal(minutesWords(80), '1 h 20 min');
  });
  it('reads a typed time, and refuses what is not one', () => {
    const day = at(9);
    assert.equal(parseClock('8:30 pm', day)?.getHours(), 20);
    assert.equal(parseClock('8:30 pm', day)?.getMinutes(), 30);
    assert.equal(parseClock('20:30', day)?.getHours(), 20);
    assert.equal(parseClock('9', day)?.getHours(), 9);
    assert.equal(parseClock('9pm', day)?.getHours(), 21);
    assert.equal(parseClock('12 am', day)?.getHours(), 0);
    assert.equal(parseClock('0730', day)?.getMinutes(), 30);
    assert.equal(parseClock('half past nine', day), null);
    assert.equal(parseClock('25:00', day), null);
    assert.equal(parseClock('13 pm', day), null);
    assert.equal(parseClock('9:75', day), null);
  });
  it('names people and Kaaga', () => {
    assert.equal(firstName('Asha Rao'), 'Asha');
    assert.equal(firstName(''), '');
    assert.equal(buddyName(null), 'Kaaga');
    assert.equal(buddyName('  Mitra '), 'Mitra');
  });
});

describe('the day’s rows', () => {
  const data: TodayData = {
    today: dayOfLocal(new Date()),
    timezone: 'Asia/Kolkata',
    plan: {
      planned: [
        { _id: 'r1', title: 'Ordering food', cycleNumber: 1, cycles: 4, docId: 'd1' },
        { _id: 'r2', title: 'Past tense', cycleNumber: 2, cycles: 4, minutes: 5 },
      ],
      doneToday: [{ _id: 'r3', title: 'Numbers', cycleNumber: 1, cycles: null }],
    },
    focus: { items: [{ _id: 'f1', text: 'Finish the slides', done: false }] },
    tasks: [
      { _id: 't1', title: 'Due now', status: 'pending', dueDate: new Date().toISOString(), completedAt: null },
      { _id: 't2', title: 'Two days late', status: 'pending', dueDate: new Date(Date.now() - 2 * 86_400_000).toISOString(), completedAt: null },
      { _id: 't3', title: 'Next week', status: 'pending', dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString(), completedAt: null },
      { _id: 't4', title: 'No day', status: 'pending', dueDate: null, completedAt: null },
      { _id: 't5', title: 'Done today', status: 'complete', dueDate: null, completedAt: new Date().toISOString() },
      { _id: 't6', title: 'Done last week', status: 'complete', dueDate: null, completedAt: new Date(Date.now() - 7 * 86_400_000).toISOString() },
    ],
  };
  const rows = dayRows(data);
  it('lists open rows first, then what was done today', () => {
    assert.deepEqual(
      rows.map((r) => r.key),
      ['rr1', 'rr2', 'ff1', 'tt1', 'tt2', 'rr3', 'tt5'],
    );
    assert.deepEqual(
      rows.filter((r) => r.done).map((r) => r.title),
      ['Numbers', 'Done today'],
    );
  });
  it('says what each row is', () => {
    assert.equal(rows[0]?.meta, 'First review of four');
    assert.equal(rows[0]?.docId, 'd1');
    assert.equal(rows[0]?.minutes, 8);
    assert.equal(rows[1]?.minutes, 5);
    assert.equal(rows[3]?.meta, 'Task · due today');
    assert.equal(rows[4]?.meta, 'Task · 2 days late');
    assert.equal(rows[5]?.meta, 'Review 1');
  });
  it('sums what is left in words', () => {
    assert.equal(daySummary(rows), '5 left · about 13 min');
    assert.equal(daySummary(rows.map((r) => ({ ...r, done: true }))), 'All 7 done');
    assert.equal(daySummary([]), '');
  });
  it('reads an older server that sends no plan', () => {
    const old = dayRows({ today: data.today, timezone: 'UTC', revisions: { dueToday: [{ _id: 'a', title: 'A', cycleNumber: 1 }], overdue: [{ _id: 'b', title: 'B', cycleNumber: 3 }], doneToday: [] } });
    assert.deepEqual(
      old.map((r) => r.title),
      ['A', 'B'],
    );
  });
  it('estimates a review and finds the day after', () => {
    assert.equal(estimateMinutes({ cycleNumber: 1 }), 8);
    assert.equal(estimateMinutes({ cycleNumber: 3 }), 5);
    assert.equal(estimateMinutes({ cycleNumber: 3, minutes: 12 }), 12);
    assert.equal(dayAfter('2026-12-31', 1), '2027-01-01');
    assert.equal(dayAfter('2026-12-25', 7), '2027-01-01');
  });
  it('answers nothing for no data', () => {
    assert.deepEqual(dayRows(undefined), []);
  });
});

describe('a typed log line and a shared link', () => {
  it('reads "log 40m graphs"', () => {
    assert.deepEqual(parseSessionLog('log 40m graphs'), { minutes: 40, kind: 'study', title: 'Graphs' });
    assert.deepEqual(parseSessionLog('log 1.5h build the garden plan'), { minutes: 90, kind: 'build', title: 'The garden plan' });
    assert.deepEqual(parseSessionLog('Log 25 min review'), { minutes: 25, kind: 'review', title: 'Review' });
  });
  it('leaves anything else as a message', () => {
    assert.equal(parseSessionLog('logged in at nine'), null);
    assert.equal(parseSessionLog('log 0m nothing'), null);
    assert.equal(parseSessionLog('remind me to log 40m'), null);
  });
  it('reads a shared problem as practice and a video as study', () => {
    const p = sharedForLog('https://leetcode.com/problems/two-sum/description/');
    assert.equal(p?.kind, 'practice');
    assert.equal(p?.problem, 'Two Sum');
    assert.equal(p?.title, 'LeetCode: Two Sum');
    const v = sharedForLog('How bread rises https://youtu.be/abc123');
    assert.equal(v?.kind, 'study');
    assert.equal(v?.title, 'How bread rises');
    assert.equal(sharedForLog('https://www.youtube.com/watch?v=abc')?.title, 'A YouTube link');
    assert.equal(sharedForLog('no link here'), null);
  });
});

describe('Markdown, the part replies use', () => {
  it('reads blocks', () => {
    const blocks = parseBlocks('## A plan\n\nFirst line\nsecond line\n\n1. One\n2. Two\n- a point\n  - a deeper one\n- [ ] to do\n- [x] done\n\n> quoted\n> more\n\n```ts\nconst a = 1;\n```\n\n---\nlast');
    assert.deepEqual(
      blocks.map((b) => b.kind),
      ['h', 'p', 'li', 'li', 'li', 'li', 'li', 'li', 'quote', 'code', 'rule', 'p'],
    );
    assert.deepEqual(blocks[1], { kind: 'p', text: 'First line\nsecond line' });
    assert.deepEqual(blocks[2], { kind: 'li', depth: 0, mark: '1.', text: 'One' });
    assert.deepEqual(blocks[5], { kind: 'li', depth: 1, mark: '•', text: 'a deeper one' });
    assert.deepEqual(blocks[6], { kind: 'li', depth: 0, mark: '☐', text: 'to do' });
    assert.deepEqual(blocks[7], { kind: 'li', depth: 0, mark: '☑', text: 'done' });
    assert.deepEqual(blocks[8], { kind: 'quote', text: 'quoted\nmore' });
    assert.deepEqual(blocks[9], { kind: 'code', text: 'const a = 1;' });
  });
  it('reads runs: bold, italic, code and links', () => {
    assert.deepEqual(parseInline('Added **Water the tulsi** now'), [{ text: 'Added ' }, { text: 'Water the tulsi', bold: true }, { text: ' now' }]);
    assert.deepEqual(parseInline('use `write-through` here'), [{ text: 'use ' }, { text: 'write-through', code: true }, { text: ' here' }]);
    assert.deepEqual(parseInline('see [your docs](https://kaaga.in/docs).'), [{ text: 'see ' }, { text: 'your docs', href: 'https://kaaga.in/docs' }, { text: '.' }]);
    assert.deepEqual(parseInline('a link to [your docs](/docs).'), [{ text: 'a link to ' }, { text: 'your docs', href: '/docs' }, { text: '.' }]);
    assert.deepEqual(parseInline('*softly* said'), [{ text: 'softly', italic: true }, { text: ' said' }]);
    assert.deepEqual(parseInline('at https://kaaga.in today'), [{ text: 'at ' }, { text: 'https://kaaga.in', href: 'https://kaaga.in' }, { text: ' today' }]);
  });
  it('leaves what it does not know as the text it is', () => {
    assert.deepEqual(parseInline('2 * 3 * 4 and snake_case_name'), [{ text: '2 * 3 * 4 and snake_case_name' }]);
    assert.deepEqual(parseBlocks(''), []);
  });
});

describe('the stream’s events', () => {
  it('cuts whole events and keeps the rest for later', () => {
    const first = takeFrames('event: thread\ndata: {"_id":"t1"}\n\nevent: delta\ndata: {"text":"Go');
    assert.deepEqual(first.frames, [{ event: 'thread', data: '{"_id":"t1"}' }]);
    const second = takeFrames(`${first.rest}od","round":1}\n\n`);
    assert.deepEqual(second.frames, [{ event: 'delta', data: '{"text":"Good","round":1}' }]);
    assert.equal(second.rest, '');
  });
  it('skips keep-alive comments and reads Windows line ends', () => {
    const r = takeFrames(': keep-alive\n\nevent: done\r\ndata: {"stopped":"done"}\r\n\r\n');
    assert.deepEqual(r.frames, [{ event: 'done', data: '{"stopped":"done"}' }]);
  });
});

// The inks on the grounds the screens put them on, in the four looks (PHONE_APP_RN_PLAN A7: text at 4.5 to 1 or better;
// an icon, a switch or a border that carries meaning at 3 to 1).
describe('the four looks can be read', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const TEXT: Array<[keyof Palette, Array<keyof Palette>]> = [
    ['ink1', ['ground', 'surface', 'group', 'raised', 'track', 'tint', 'tint2', 'accentTint']],
    ['ink2', ['ground', 'surface', 'group', 'track', 'tint']],
    ['ink3', ['ground', 'surface', 'group', 'tint']],
    ['accent', ['ground', 'surface', 'group', 'accentTint']],
    ['danger', ['ground', 'surface', 'group']],
    ['attention', ['ground', 'surface', 'group', 'attentionTint']],
    ['good', ['ground', 'surface', 'group']],
    ['mainInk', ['main']],
  ];
  const SHAPES: Array<[keyof Palette, Array<keyof Palette>]> = [['icon', ['ground', 'surface', 'group']]];
  for (const look of ['paper', 'slate'] as const)
    for (const mode of ['light', 'dark'] as const)
      it(`${look} ${mode}`, () => {
        const p = LOOKS[look][mode];
        const weak: string[] = [];
        for (const [pairs, least] of [[TEXT, 4.5], [SHAPES, 3]] as const) for (const [ink, grounds] of pairs) for (const g of grounds) if (contrast(p[ink], p[g]) < least) weak.push(`${ink} on ${g} ${contrast(p[ink], p[g]).toFixed(2)}`);
        assert.deepEqual(weak, []);
      });
});
