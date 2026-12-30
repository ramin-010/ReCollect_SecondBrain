// The walk of stages 2 to 4, in the laptop's browser view: first as a new person from an empty
// account (sign-in, an empty Home, the conversation, Library, You, Settings, Look, sign out), then
// on the seeded account for the screens that need a life in them. Every element is touched.
// The chat runs on the backend's scripted model; the buddy's cap is 0: no AI is called.
// Run: N=2030 node scripts/walk-rest.mjs
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { FRESH, SEEDED, assertFakeBackend, client, emptyAccount, enterApp, noSpend, noteShows, ok, openPhone, realSpend, shot, signIn, summary, tid, typeInto } from './lib.mjs';

await assertFakeBackend();
// A check that stops the walk leaves a picture of where it stopped (outside the repo's screens).
let current = null;
process.on('uncaughtException', async (err) => {
  console.log(String(err?.message ?? err).split('\n').slice(0, 4).join('\n'));
  await current?.screenshot({ path: path.join(os.tmpdir(), 'kaaga-walk-stopped.png') }).catch(() => undefined);
  process.exit(1);
});
const text = (loc) => loc.innerText().catch(() => '');
const say = async (page, words) => {
  await typeInto(tid(page, 'composer-field'), words);
  await tid(page, 'composer-send').click();
};
const settled = async (page) => {
  await page.waitForTimeout(250); // Send shows only with words: finished is Stop gone
  await tid(page, 'composer-stop').waitFor({ state: 'detached', timeout: 40_000 });
  await page.waitForTimeout(400);
};
const hold = async (page, loc) => {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const box = await loc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
};
const toastSays = async (page, words) => {
  await page.waitForFunction((w) => document.querySelector('[data-testid="toast"]')?.textContent?.includes(w), words, { timeout: 15_000 });
  return true;
};

// ================= 1. A new person, from an empty account =================
const fresh = client();
await fresh.enter(FRESH);
await emptyAccount(fresh);
await noSpend(fresh);
await fresh.patch('/api/learning/settings', { timezone: 'Asia/Kolkata' });
const freshSpent = await realSpend(fresh);

let phone = await openPhone({ home: 'tab' });
let { page } = phone;
current = page;
await page.goto(phone.url('/'), { waitUntil: 'domcontentloaded', timeout: 240_000 });
await tid(page, 'email').waitFor({ timeout: 120_000 });
await shot(page, 'sign-in');
ok('signed out, the app opens on its own sign-in screen', (await tid(page, 'submit').count()) === 1);
await tid(page, 'submit').click();
ok('an empty form says what is missing', (await text(tid(page, 'sign-error'))).includes('email'));
await typeInto(tid(page, 'email'), FRESH.email);
await typeInto(tid(page, 'password'), 'not-the-password');
await tid(page, 'submit').click();
await tid(page, 'sign-error').waitFor({ timeout: 15_000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="sign-error"]')?.textContent?.includes('Enter your'), null, { timeout: 15_000 });
ok('a wrong password is said plainly, on the same screen', (await tid(page, 'email').count()) === 1 && (await text(tid(page, 'sign-error'))).length > 5, await text(tid(page, 'sign-error')));
await shot(page, 'sign-in-wrong');
await tid(page, 'forgot').click();
ok('“Forgot your password?” asks for the email only', (await tid(page, 'password').count()) === 0 && (await text(tid(page, 'submit'))).includes('Send the code'));
await shot(page, 'sign-in-forgot');
await tid(page, 'to-sign-in').click();
await tid(page, 'password').fill('');
await typeInto(tid(page, 'password'), FRESH.password);
await tid(page, 'show-password').click();
ok('the password can be shown', (await tid(page, 'password').getAttribute('type')) !== 'password' && (await tid(page, 'password').inputValue()) === FRESH.password);
await tid(page, 'submit').click();
await tid(page, 'home-date').waitFor({ timeout: 30_000 });
ok('complaint 3: signing in lands on the home screen, never on a web page', page.url().startsWith('http://localhost:5173') && (await tid(page, 'tab-index').getAttribute('aria-selected')) === 'true');
await tid(page, 'home-empty').waitFor({ timeout: 30_000 });
ok('an empty day says so and says what to do', (await text(tid(page, 'home-empty'))).includes('Nothing planned'));
ok('nothing of Kaaga’s shows when it has nothing to say', (await tid(page, 'note').count()) === 0);
await shot(page, 'new-home');

// The conversation.
await tid(page, 'tab-kaaga').click();
await tid(page, 'chat-empty').waitFor({ timeout: 20_000 });
await shot(page, 'new-chat-empty');
await say(page, 'show a long answer');
await page.waitForTimeout(600);
await settled(page);
const long = await text(tid(page, 'kaaga-says').last());
ok('Markdown is shown properly (no raw ** or ##)', !long.includes('**') && !long.includes('##') && long.includes('A long answer') && long.includes('Monday:'));
await shot(page, 'chat-markdown');
await say(page, 'show a long answer');
await tid(page, 'composer-stop').waitFor({ timeout: 15_000 });
await page.waitForTimeout(1500);
await tid(page, 'composer-stop').click();
await tid(page, 'turn-note').last().waitFor({ timeout: 20_000 });
await settled(page);
const threads = (await fresh.get('/api/assistant/threads')).data ?? [];
const kept = (await fresh.get(`/api/assistant/threads/${threads[0]?._id}`)).data?.messages ?? [];
ok('Stop ends the turn on the server: the kept answer is the part that had arrived', (await text(tid(page, 'turn-note').last())).includes('Stopped') && kept[kept.length - 1]?.role === 'assistant' && kept[kept.length - 1].text.length < 500, `${kept[kept.length - 1]?.text.length} characters kept`);
await shot(page, 'chat-stopped');
await say(page, 'make a note on the walk to the lake');
await tid(page, 'receipt').last().waitFor({ timeout: 30_000 });
await settled(page);
ok('a change comes with a receipt and Undo', (await tid(page, 'receipt-undo').count()) >= 1);
// Something has to be in the trash for Kaaga to ask about emptying it: the new note goes there for a moment.
const made = ((await fresh.get('/api/docs')).data ?? []).find((d) => /walk to the lake/i.test(d.title));
await fresh.post(`/api/docs/${made?._id}/trash`);
await say(page, 'empty my trash');
await tid(page, 'action-card').waitFor({ timeout: 30_000 });
await settled(page);
ok('what needs his yes waits with “Do it” and “Dismiss”', (await tid(page, 'action-do').count()) === 1 && (await tid(page, 'action-dismiss').count()) === 1);
await shot(page, 'chat-needs-yes');
await tid(page, 'action-dismiss').click();
await page.waitForFunction(() => document.querySelector('[data-testid="action-card"]')?.textContent?.includes('Dismissed'), null, { timeout: 15_000 });
ok('Dismiss is kept, and nothing was deleted', (await tid(page, 'action-do').count()) === 0 && (await fresh.post(`/api/docs/${made?._id}/restore`)).status === 200);
// And with his yes it is done: a throwaway note, deleted for good.
const old = (await fresh.post('/api/docs', { title: 'An old list to throw away' })).data;
await fresh.post(`/api/docs/${old?._id}/trash`);
await say(page, 'empty my trash');
await tid(page, 'action-do').waitFor({ timeout: 30_000 });
await settled(page);
await tid(page, 'action-do').click();
await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="action-card"]')].at(-1)?.textContent?.includes('Done, on your yes'), null, { timeout: 15_000 });
ok('“Do it” does it: the note is gone for good, the restored one is not', (await fresh.post(`/api/docs/${old?._id}/restore`)).status !== 200 && (await fresh.get(`/api/docs/${made?._id}`)).status === 200);
await say(page, 'log 20m reading');
ok('“log 20m reading” logs the time instead of sending', await toastSays(page, 'Logged 20 min of study: Reading'));
ok('and the field is emptied', (await tid(page, 'composer-field').inputValue()) === '');

// Earlier chats.
await tid(page, 'chat-new').click();
await tid(page, 'chat-empty').waitFor({ timeout: 10_000 });
ok('a new chat starts empty', true);
await say(page, 'what is due today?');
await page.waitForTimeout(600);
await settled(page);
await tid(page, 'chat-earlier').click();
await tid(page, 'chats').waitFor({ timeout: 20_000 });
ok('earlier chats are listed', (await tid(page, 'chat-row').count()) === 2, `${await tid(page, 'chat-row').count()} chats`);
await shot(page, 'chats');
await hold(page, tid(page, 'chat-row').last());
await tid(page, 'chat-delete').waitFor({ timeout: 10_000 });
await shot(page, 'chats-sheet');
await tid(page, 'chat-delete').click();
await toastSays(page, 'Chat deleted');
ok('a chat is deleted from its sheet', (await tid(page, 'chat-row').count()) === 1);
await tid(page, 'chat-row').first().click();
await tid(page, 'mine').first().waitFor({ timeout: 20_000 });
ok('a tap opens the chat', (await text(tid(page, 'mine').first())).includes('what is due today'));

// Text shared into the app.
await page.goto(phone.url(`/kaaga?q=${encodeURIComponent('https://leetcode.com/problems/two-sum/')}`), { waitUntil: 'domcontentloaded' });
await tid(page, 'share-log').waitFor({ timeout: 60_000 });
ok('shared text waits in the field', (await tid(page, 'composer-field').inputValue()).includes('leetcode.com'));
await shot(page, 'chat-shared-link');
await tid(page, 'share-log-30').click();
ok('a shared link is logged as time in one tap', await toastSays(page, 'Logged 30 min of practice'));

// Library, from nothing.
await tid(page, 'tab-library').click();
await page.waitForTimeout(1500);
ok('the note Kaaga made is in the library', (await page.locator('seen=[data-testid="lib-row"]', { hasText: 'walk to the lake' }).count()) === 1);
if (!(await tid(page, 'lib-new').count())) {
  // Seen once (12-30): the tap on Library changed nothing. Say what was there instead.
  await shot(page, 'library-not-open');
  console.log('  not open:', page.url(), await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].map((e) => `${e.dataset.testid}=${e.ariaSelected}`).join(' ')), phone.errors.join(' | '));
}
await tid(page, 'lib-new').click();
await typeInto(tid(page, 'lib-title'), 'A note from the walk');
await shot(page, 'library-new-note');
await tid(page, 'lib-create').click();
await tid(page, 'back').waitFor({ timeout: 20_000 });
const newNote = await noteShows(page, 'A note from the walk');
ok('a new note opens inside the app (the note’s page itself, signed in), under a bar with back', newNote.ok, JSON.stringify(newNote));
await page.waitForTimeout(800);
await shot(page, 'doc-new');
await tid(page, 'back').click();
await page.locator('seen=[data-testid="lib-row"]', { hasText: 'A note from the walk' }).waitFor({ timeout: 20_000 });
ok('back returns to the library, which lists it', true);
await typeInto(tid(page, 'lib-search'), 'lake');
await tid(page, 'lib-hit').first().waitFor({ timeout: 20_000 });
ok('search finds a note', (await text(tid(page, 'lib-hit').first())).toLowerCase().includes('lake'));
await shot(page, 'library-search');
await tid(page, 'lib-clear').click();
await typeInto(tid(page, 'lib-search'), 'zzqqxx');
await tid(page, 'lib-none').waitFor({ timeout: 20_000 });
ok('a search with no result says so', (await text(tid(page, 'lib-none'))).includes('Nothing found'));
await tid(page, 'lib-clear').click();

// You, with nothing in it yet.
await tid(page, 'tab-you').click();
await tid(page, 'you-empty').waitFor({ timeout: 20_000 });
ok('You says what will show here, and lists no wall of memories', (await tid(page, 'you-memory').count()) === 0 && (await text(tid(page, 'you-count'))).includes('keeps nothing'));
await shot(page, 'new-you');

// Settings.
await tid(page, 'you-settings').click();
await tid(page, 'set-email').waitFor({ timeout: 20_000 });
ok('Settings names the account', (await text(tid(page, 'set-email'))) === FRESH.email && (await text(tid(page, 'set-name'))) === FRESH.name);
await tid(page, 'set-buddy-name').waitFor({ timeout: 20_000 });
await typeInto(tid(page, 'set-buddy-name'), 'Mitra');
await tid(page, 'set-buddy-name').press('Enter');
await tid(page, 'seg-gentle').click();
await tid(page, 'set-asks').click();
await page.waitForTimeout(1500);
const saved = (await fresh.get('/api/buddy/you')).data?.settings ?? {};
ok('Kaaga’s name, voice and questions are saved', saved.name === 'Mitra' && saved.tone === 'gentle' && saved.asksOn === false, JSON.stringify({ name: saved.name, tone: saved.tone, asksOn: saved.asksOn }));
await tid(page, 'set-ai').click();
await page.waitForTimeout(1200);
const pausedNow = (await fresh.get('/api/buddy/you')).data?.settings?.paused;
await tid(page, 'set-ai').click();
await page.waitForTimeout(1200);
ok('its AI is paused and taken up again from Settings', pausedNow === true && (await fresh.get('/api/buddy/you')).data?.settings?.paused === false);
await shot(page, 'settings');
await tid(page, 'set-feedback-open').scrollIntoViewIfNeeded();
await tid(page, 'set-feedback-open').click();
await tid(page, 'set-feedback').waitFor({ timeout: 10_000 });
await typeInto(tid(page, 'set-feedback'), 'The field on Home is a real field now.');
await tid(page, 'set-feedback-send').click();
ok('feedback is sent', await toastSays(page, 'Sent'));
await tid(page, 'seg-stream').scrollIntoViewIfNeeded();
await tid(page, 'seg-stream').click();
await tid(page, 'back').click();
await page.waitForTimeout(800);
ok('the test switch moves the conversation onto Home (no Kaaga tab)', (await tid(page, 'tab-kaaga').count()) === 0);
await tid(page, 'tab-index').click();
await tid(page, 'home-chat').waitFor({ timeout: 20_000 });
ok('and Home then shows the conversation with “Earlier chats”', (await tid(page, 'home-earlier').count()) === 1);
await shot(page, 'new-home-stream');
ok('Kaaga’s new name is used on Home', (await tid(page, 'composer-field').getAttribute('placeholder')) === 'Tell Mitra something');
await tid(page, 'tab-you').click();
await tid(page, 'you-settings').click();
await tid(page, 'seg-tab').scrollIntoViewIfNeeded();
await tid(page, 'seg-tab').click();
await tid(page, 'back').click();
await page.waitForTimeout(800);
ok('and back again', (await tid(page, 'tab-kaaga').count()) === 1);

// Look.
await tid(page, 'you-look').click();
await tid(page, 'look-slate').waitFor({ timeout: 20_000 });
const ground = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="look-slate"]').closest('div[style*="background-color"]') ?? document.body).backgroundColor);
await shot(page, 'look');
await tid(page, 'look-slate').click();
await tid(page, 'seg-dark').click();
await page.waitForTimeout(500);
ok('the look changes at once', (await page.evaluate(() => [...document.querySelectorAll('div')].some((d) => getComputedStyle(d).backgroundColor === 'rgb(25, 25, 25)'))) === true, await ground());
await shot(page, 'look-slate-dark');
await tid(page, 'look-paper').click();
await tid(page, 'seg-light').click();
await tid(page, 'back').click();

// Sign out.
await tid(page, 'you-settings').click();
await tid(page, 'set-signout').click();
await tid(page, 'set-signout-yes').waitFor({ timeout: 10_000 });
await shot(page, 'sign-out');
await tid(page, 'set-signout-yes').click();
await tid(page, 'email').waitFor({ timeout: 20_000 });
await page.waitForTimeout(1500);
// The cache's own key may stay, empty; what counts is that nothing of the person is in it, and nobody is remembered.
const keptAfter = await page.evaluate(() => {
  const raw = localStorage.getItem('kaaga:cache');
  const queries = raw ? (JSON.parse(raw).clientState?.queries ?? []).length : 0;
  return { queries, user: localStorage.getItem('kaaga:user') };
});
ok('sign out returns to sign-in and wipes what the phone kept', keptAfter.queries === 0 && keptAfter.user === null, JSON.stringify(keptAfter));
ok('no error on the page', phone.errors.length === 0, [...new Set(phone.errors)].slice(0, 3).join(' | '));
await phone.browser.close();
ok('the new account spent no AI money', (await realSpend(fresh)) === freshSpent);
await emptyAccount(fresh);

// ================= 2. The seeded account: the screens that need a life in them =================
execFileSync('node', [path.resolve(import.meta.dirname, 'seed.mjs'), 'line'], { stdio: 'inherit' });
const api = client();
await api.enter(SEEDED);
const spent = await realSpend(api);
phone = await openPhone({ home: 'tab' });
page = phone.page;
current = page;
await enterApp(phone, SEEDED);
await tid(page, 'rows').waitFor({ timeout: 120_000 });

await tid(page, 'tab-library').click();
await tid(page, 'lib-due').waitFor({ timeout: 20_000 });
ok('Library lists what is due today and the recent notes, nothing twice', (await tid(page, 'lib-due-row').filter({ hasText: 'Ordering food' }).count()) === 1 && (await tid(page, 'lib-row').filter({ hasText: 'Ordering food' }).count()) === 0 && (await tid(page, 'lib-row').count()) >= 3);
await shot(page, 'library');
await tid(page, 'lib-due-row').first().click();
await tid(page, 'doc-done').waitFor({ timeout: 20_000 });
ok('a review due today is started from the library', true);
await tid(page, 'back').click();

await tid(page, 'tab-you').click();
await tid(page, 'you-threads').waitFor({ timeout: 20_000 });
ok('You shows what Kaaga follows, and the count of what it keeps', (await tid(page, 'you-thread').count()) === 3 && (await text(tid(page, 'you-count'))).includes('keeps 4 things'));
await shot(page, 'you');
await page.locator('seen=[data-testid="you-thread"]', { hasText: 'Walk every evening' }).click();
await tid(page, 'th-less').waitFor({ timeout: 10_000 });
await page.waitForTimeout(900);
await shot(page, 'you-thread-sheet');
await tid(page, 'th-less').click();
ok('“Ask me less” says what it did', await toastSays(page, 'two weeks'));
await tid(page, 'th-pause').click();
await toastSays(page, 'Paused');
await tid(page, 'sheet-close').click();
ok('a paused thing says so in its row', (await text(page.locator('seen=[data-testid="you-thread"]', { hasText: 'Walk every evening' }))).includes('Paused'));
await page.locator('seen=[data-testid="you-thread"]', { hasText: 'Walk every evening' }).click();
await tid(page, 'th-resume').click();
await toastSays(page, 'Taken up again');
await tid(page, 'th-off').click();
await toastSays(page, 'off your screens');
await tid(page, 'th-noask').click();
await toastSays(page, 'won’t ask');
ok('each control changes to its opposite once used', (await tid(page, 'th-on').count()) === 1 && (await tid(page, 'th-ask').count()) === 1);
await tid(page, 'th-stop').click();
await toastSays(page, 'stopped following');
ok('“Stop following this” takes it off the list', (await page.locator('seen=[data-testid="you-thread"]', { hasText: 'Walk every evening' }).count()) === 0);
await tid(page, 'toast-action').click();
await page.locator('seen=[data-testid="you-thread"]', { hasText: 'Walk every evening' }).waitFor({ timeout: 20_000 });
ok('and Undo brings it back', true);

await typeInto(tid(page, 'you-search'), 'mush');
ok('the words typed are in the field', (await tid(page, 'you-search').inputValue()) === 'mush', await tid(page, 'you-search').inputValue());
await tid(page, 'you-memory').first().waitFor({ timeout: 10_000 });
ok('a search finds one thing Kaaga keeps', (await tid(page, 'you-memory').count()) === 1 && (await text(tid(page, 'you-memory').first())).includes('mushrooms'));
await shot(page, 'you-search');
await tid(page, 'you-memory').first().click();
await tid(page, 'memory-forget').click();
await shot(page, 'you-forget');
await tid(page, 'memory-forget-yes').click();
await toastSays(page, 'forgot it');
await page.waitForTimeout(1200);
ok('“Forget this” is asked once more, then forgotten for good', ((await api.get('/api/buddy/you')).data?.memories ?? []).every((m) => !/mushroom/.test(m.text)));
await tid(page, 'you-clear').click();
await typeInto(tid(page, 'you-search'), 'unicorns');
await tid(page, 'you-none').waitFor({ timeout: 10_000 });
ok('a search that finds nothing says so', true);
await tid(page, 'you-clear').click();

await page.locator('seen=[data-testid="you-thread"]', { hasText: 'Save for the new laptop' }).click();
await tid(page, 'th-tell').click();
await tid(page, 'composer-about').waitFor({ timeout: 20_000 });
ok('“Tell Kaaga about this” opens the conversation tied to it', (await text(tid(page, 'composer-about'))) === 'About: Save for the new laptop');
await say(page, 'I put two thousand aside this week');
await page.waitForTimeout(600);
await settled(page);
const last = (await api.get('/api/assistant/threads')).data?.[0];
const msgs = (await api.get(`/api/assistant/threads/${last?._id}`)).data?.messages ?? [];
ok('Kaaga receives what the words are about', msgs.some((m) => m.role === 'user' && m.text.startsWith('[About: Save for the new laptop]')) && (await text(tid(page, 'mine').last())).includes('About: Save for the new laptop'));
await shot(page, 'chat-about');
ok('no error on the page', phone.errors.length === 0, [...new Set(phone.errors)].slice(0, 3).join(' | '));
await phone.browser.close();

ok('the seeded account spent no AI money', (await realSpend(api)) === spent);
process.exit(summary() ? 0 : 1);
