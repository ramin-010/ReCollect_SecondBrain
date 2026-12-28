// Sets the seeded test account for the phone app's checks to the same everyday life every time:
// a few tasks, a focus line, reminders, a subject with reviews, notes, things Kaaga follows.
// The account is made once and then only put back (the server allows five sign-ups an hour), so
// this can run as often as the checks need. No AI is called (the buddy's cap is 0).
// Run: node scripts/seed.mjs [line|ask|none] [note-only]
//   line | ask | none   what Kaaga says on Home (default: line)
//   note-only           leave the account as it is; only set what Kaaga says again
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SEEDED, client, noSpend } from './lib.mjs';

const note = ['line', 'ask', 'none'].includes(process.argv[2]) ? process.argv[2] : 'line';
const noteOnly = process.argv.includes('note-only');
const BACKEND = path.resolve(import.meta.dirname, '..', '..', 'backend');

if (!noteOnly) {
  const c = client();
  await c.enter(SEEDED);
  await noSpend(c);
  await c.patch('/api/learning/settings', { timezone: 'Asia/Kolkata' });

  const must = (r, what) => {
    if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.json)?.slice(0, 300)}`);
    return r.data;
  };
  const list = (d, key) => (Array.isArray(d) ? d : (d?.[key] ?? []));
  const inHours = (h) => new Date(Date.now() + h * 3600_000).toISOString();
  const daysAgo = (d) => new Date(Date.now() - d * 86_400_000).toISOString();

  // Put back: what the checks change is removed, then made again.
  for (const r of list((await c.get('/api/reminders')).data, 'items')) await c.post(`/api/reminders/${r._id}/cancel`);
  for (const t of list((await c.get('/api/todos')).data, 'todos')) await c.del(`/api/todos/${t._id}`);
  for (const f of (await c.get('/api/today')).data?.focus?.items ?? []) await c.del(`/api/focus/${f._id}`);
  for (const t of list((await c.get('/api/assistant/threads')).data, 'threads')) await c.del(`/api/assistant/threads/${t._id}`);
  for (const t of list((await c.get('/api/buddy/threads?limit=50')).data, 'threads')) await c.del(`/api/buddy/threads/${t._id}`);
  for (const m of (await c.get('/api/buddy/you')).data?.memories ?? []) await c.del(`/api/buddy/memories/${m._id}`);
  const docs = list((await c.get('/api/docs')).data, 'docs');
  for (const d of docs.filter((x) => /walk|untitled/i.test(x.title ?? ''))) await c.del(`/api/docs/${d._id}`);

  // Tasks: one due today, one two days late, one for tomorrow (not on Home), one done today.
  must(await c.post('/api/todos', { title: 'Renew the passport', dueDate: inHours(3) }), 'task');
  must(await c.post('/api/todos', { title: 'Pay the electricity bill', dueDate: daysAgo(2) }), 'task');
  must(await c.post('/api/todos', { title: 'Call the dentist', dueDate: inHours(30) }), 'task');
  const watered = must(await c.post('/api/todos', { title: 'Water the plants', dueDate: inHours(1) }), 'task');
  must(await c.patch(`/api/todos/${watered._id ?? watered.todo?._id}`, { status: 'complete' }), 'task done');

  must(await c.post('/api/focus', { text: 'Finish the slides for Monday' }), 'focus');

  // Reminders: one that rings, one silent that repeats.
  must(await c.post('/api/reminders', { title: 'Take the medicine', at: inHours(2), ring: true }), 'reminder');
  must(await c.post('/api/reminders', { title: 'Stretch for five minutes', at: inHours(5), ring: false, repeat: 'daily' }), 'reminder');

  // A subject with three lessons (made once); two of their reviews are put on today by the database step below.
  if (!docs.some((d) => d.title === 'Past tense verbs')) {
    const subject = must(await c.post('/api/subjects', { name: 'Spanish' }), 'subject');
    for (const title of ['Past tense verbs', 'Ordering food', 'Numbers to a hundred']) {
      const doc = must(await c.post('/api/docs', { title }), 'lesson doc');
      must(await c.post('/api/topics', { subjectId: subject._id, docId: doc._id, startRevisions: true }), 'topic');
    }
    // Notes of his own.
    for (const title of ['Packing list for the hills', 'Books to read this year', 'Dal tadka, the way Amma makes it']) must(await c.post('/api/docs', { title }), 'doc');
  }

  // What Kaaga follows, and a few things it keeps.
  for (const title of ['Walk every evening', 'Sleep before midnight', 'Save for the new laptop']) await c.post('/api/buddy/threads', { title });
  for (const [text, kind] of [
    ['Prefers mornings for anything that needs thought', 'preference'],
    ['Sister’s birthday is on 14 March', 'fact'],
    ['Is learning Spanish for the trip in June', 'aim'],
    ['Does not eat mushrooms', 'fact'],
  ])
    await c.post('/api/buddy/memories', { text, kind });
}

// The parts no route makes without AI (reviews due today, Kaaga's line or question for now) are written by
// seed-db.ts, fed to the backend's own ts-node from inside backend/ so its import is the backend's database client.
execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['ts-node', '--transpile-only'], {
  cwd: BACKEND,
  input: fs.readFileSync(path.resolve(import.meta.dirname, 'seed-db.ts')),
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
  env: { ...process.env, SEED_EMAIL: SEEDED.email, SEED_NOTE: note },
});
console.log(`${SEEDED.email}: ${noteOnly ? 'what Kaaga says set again' : 'put back'} (Kaaga says: ${note})`);
