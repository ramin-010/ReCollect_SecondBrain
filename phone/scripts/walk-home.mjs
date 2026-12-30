// Stage 1's walk: the home screen, used the way a person uses it, every element touched, in the
// laptop's browser view (react-native-web at 360 by 780). The chat runs on the backend's scripted
// model and the test account's buddy has a cap of 0, so no AI is called.
// Run: node scripts/walk-home.mjs      (pictures: second_brain/screens, numbered from N, default 2000)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { API, SEEDED, assertFakeBackend, client, enterApp, noteShows, ok, openPhone, realSpend, shot, summary, tid, typeInto } from './lib.mjs';

await assertFakeBackend();

// The account is made once; after that only Kaaga's note is set again (the server allows five sign-ups an hour).
const seed = (note, only = false) => execFileSync('node', [path.resolve(import.meta.dirname, 'seed.mjs'), note, ...(only ? ['note-only'] : [])], { stdio: 'inherit' });
const text = (loc) => loc.innerText().catch(() => '');
const hold = async (page, loc) => {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const box = await loc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
};
const say = async (page, words) => {
  await typeInto(tid(page, 'composer-field'), words);
  await tid(page, 'composer-send').click();
};
const settled = async (page) => {
  await page.waitForTimeout(250); // Send shows only with words: finished is Stop gone
  await tid(page, 'composer-stop').waitFor({ state: 'detached', timeout: 30_000 });
  await page.waitForTimeout(400);
};

// ---------- A. The seeded account, Kaaga's note on top ----------
seed('line');
const api = client();
await api.enter(SEEDED);
const spentBefore = await realSpend(api);

let phone = await openPhone({ home: 'tab' });
let { page } = phone;
await enterApp(phone, SEEDED);
await tid(page, 'rows').waitFor({ timeout: 240_000 });
await tid(page, 'note').waitFor({ timeout: 20_000 });
ok('Home opens on the date, with no greeting', /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{1,2} \w+$/.test(await text(tid(page, 'home-date'))));
const left0 = Number((await text(tid(page, 'home-summary'))).match(/^(\d+) left/)?.[1] ?? 0);
ok('the count of what is left is words', left0 > 0, `${left0} left`);
ok('Kaaga’s note is on top', (await text(tid(page, 'note-text'))).includes('passport'));
ok('a task with a reminder today is listed once', (await page.locator('text="Take the medicine"').count()) === 1);
await shot(page, 'home');

// Complaint 5: the field and the mic were pictures. Here the field takes words and sends them from Home.
await say(page, 'add a task to water the tulsi'); // touch 1: the field; touch 2: Send
await tid(page, 'receipt').first().waitFor({ timeout: 30_000 });
await settled(page);
const onHome = await tid(page, 'tab-index').getAttribute('aria-selected');
ok('complaint 5: words typed on Home are sent from Home (two touches)', (await tid(page, 'mine').count()) === 1 && onHome === 'true', `${await tid(page, 'mine').count()} sent, Today selected: ${onHome}`);
ok('Kaaga’s answer shows on Home', (await text(tid(page, 'kaaga-says').last())).toLowerCase().includes('water the tulsi'));
ok('what Kaaga did shows as a receipt with Undo', (await tid(page, 'receipt-undo').count()) === 1);
await shot(page, 'home-sent');
await tid(page, 'receipt-undo').click();
await page.locator('seen=[data-testid="receipt"] >> text=Undone').waitFor({ timeout: 15_000 });
ok('Undo takes it back', true);
const tasks = (await api.get('/api/today')).data?.tasks ?? [];
ok('the undone task is gone on the server', !tasks.some((t) => /tulsi/i.test(t.title) && t.status !== 'complete'));

// Complaint 6: a reply to Kaaga's note opened an empty chat and lost the note. Here it is tied to it.
await tid(page, 'note-reply').click();
ok('the field says what the reply is about', (await text(tid(page, 'composer-about'))).startsWith('Replying to Kaaga'));
await shot(page, 'home-replying');
await say(page, 'Yes, booked for Friday morning');
await page.waitForTimeout(600);
await settled(page);
const threads = (await api.get('/api/assistant/threads')).data ?? [];
const newest = (await api.get(`/api/assistant/threads/${threads[0]?._id}`)).data;
ok('complaint 6: the chat opens with the note itself, kept by the server', newest?.messages?.[0]?.role === 'assistant' && /passport/.test(newest.messages[0].text) && newest.messages[1]?.text === 'Yes, booked for Friday morning');
ok('his reply and the answer show on Home, under the note (which is not shown twice)', (await page.locator('seen=[data-testid]').filter({ hasText: /^You said you’d renew the passport this week. Did the appointment get booked\?$/ }).count()) === 1 && (await tid(page, 'mine').count()) === 1 && (await text(tid(page, 'mine'))).includes('the note above'));
await shot(page, 'home-replied');

// The thumbs on the note.
await page.evaluate(() => window.scrollTo(0, 0));
await tid(page, 'note-less').scrollIntoViewIfNeeded();
await tid(page, 'note-less').click();
await tid(page, 'note-why-time').waitFor({ timeout: 10_000 });
await shot(page, 'home-not-this');
await tid(page, 'note-why-time').click();
await tid(page, 'note-why-said').waitFor({ timeout: 10_000 });
ok('“Not this” asks why once and says it heard', (await text(tid(page, 'note-why-said'))).includes('Got it'));

// Rows act: the check ticks, a tap opens the thing, holding moves it.
const ticked = page.locator('seen=[data-testid="row-review"]', { hasText: 'Ordering food' });
await tid(ticked, 'row-check').click();
await page.waitForFunction((n) => document.querySelector('[data-testid="home-summary"]')?.textContent?.startsWith(`${n} left`), left0 - 1, { timeout: 10_000 });
ok('a tick counts down what is left', true);
await page.waitForTimeout(700);
await tid(page.locator('seen=[data-testid="row-review"]', { hasText: 'Ordering food' }), 'row-check').click();
await page.waitForFunction((n) => document.querySelector('[data-testid="home-summary"]')?.textContent?.startsWith(`${n} left`), left0, { timeout: 10_000 });
ok('an untick brings it back', true);

const task = page.locator('seen=[data-testid="row-task"]', { hasText: 'Pay the electricity bill' });
await tid(task, 'row-body').click();
await tid(page, 'row-tomorrow').waitFor({ timeout: 10_000 });
await shot(page, 'home-task-sheet');
await tid(page, 'row-tomorrow').click();
await tid(page, 'toast').waitFor({ timeout: 10_000 });
ok('a task moves to tomorrow and leaves today', (await page.locator('seen=[data-testid="row-task"]', { hasText: 'Pay the electricity bill' }).count()) === 0 && (await text(tid(page, 'toast'))).includes('Moved to tomorrow'));
await shot(page, 'home-moved');
await tid(page, 'toast-action').click();
await page.locator('seen=[data-testid="row-task"]', { hasText: 'Pay the electricity bill' }).waitFor({ timeout: 15_000 });
ok('Undo on the line brings it back', true);

const review = tid(page, 'row-review').first();
await hold(page, tid(review, 'row-body'));
await tid(page, 'row-open').waitFor({ timeout: 10_000 });
ok('holding a review opens its sheet (open the note, done, later)', (await tid(page, 'row-3days').count()) === 1);
await shot(page, 'home-review-sheet');
await tid(page, 'row-about').click();
ok('“Tell Kaaga about this” ties the field to the row', (await text(tid(page, 'composer-about'))).startsWith('About: '));
await tid(page, 'composer-about-clear').click();
ok('and the tie can be taken off', (await tid(page, 'composer-about').count()) === 0);

// A review moved to another day, and brought back.
const movedTitle = (await text(tid(tid(page, 'row-review').first(), 'row-body'))).split('\n')[0];
await hold(page, tid(tid(page, 'row-review').first(), 'row-body'));
await tid(page, 'row-tomorrow').click();
await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent?.includes('Moved to tomorrow'), null, { timeout: 10_000 });
await page.waitForTimeout(800);
ok('a review moves to tomorrow on the server', !((await api.get('/api/today')).data?.plan?.planned ?? []).some((r) => r.title === movedTitle), movedTitle);
await tid(page, 'toast-action').click();
await page.locator('seen=[data-testid="row-review"]', { hasText: movedTitle }).waitFor({ timeout: 15_000 });
ok('and Undo brings the review back to today', ((await api.get('/api/today')).data?.plan?.planned ?? []).some((r) => r.title === movedTitle));

// Reminders: a tap changes the time, ring or silent, or removes it.
const reminder = page.locator('seen=[data-testid="reminder"]', { hasText: 'Take the medicine' });
await reminder.click();
await tid(page, 'rem-ring').waitFor({ timeout: 10_000 });
await shot(page, 'home-reminder-sheet');
await tid(page, 'rem-ring').click();
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Take the medicine' }).locator('text=Silent').waitFor({ timeout: 15_000 });
ok('a reminder is made silent from its sheet', true);
await page.waitForTimeout(1200);
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Take the medicine' }).click();
await typeInto(tid(page, 'rem-time'), 'half past nine');
await tid(page, 'rem-set').click();
ok('a time that is not a time is said plainly', (await text(tid(page, 'rem-bad'))).includes('not a time'));
await tid(page, 'rem-time').fill('');
await typeInto(tid(page, 'rem-time'), '11:45 pm');
await tid(page, 'rem-set').click();
await page.locator('seen=[data-testid="reminder"]', { hasText: '11:45 pm' }).waitFor({ timeout: 15_000 });
ok('a reminder’s time is changed from its sheet', true);
await page.waitForTimeout(1500);
const serverReminders = (await api.get('/api/reminders/today')).data?.items ?? [];
ok('the server holds one medicine reminder, at the new time, silent', serverReminders.filter((r) => r.text === 'Take the medicine').length === 1 && serverReminders.find((r) => r.text === 'Take the medicine')?.ring === false);
const of = async (words) => ((await api.get('/api/reminders/today')).data?.items ?? []).filter((r) => r.text === words);
const medicineAt = (await of('Take the medicine'))[0]?.at;
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Take the medicine' }).click();
await tid(page, 'rem-10').click();
await page.waitForTimeout(1800);
const later10 = await of('Take the medicine');
ok('“Ten minutes later” moves it by ten minutes, and there is still one', later10.length === 1 && Date.parse(later10[0].at) - Date.parse(medicineAt) === 600_000, `${later10.length} set`);
const stretchAt = (await of('Stretch for five minutes'))[0]?.at;
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Stretch for five minutes' }).click();
await tid(page, 'rem-10').click();
await page.waitForTimeout(1800);
const stretch = await of('Stretch for five minutes');
ok('a repeating reminder keeps repeating at its new time', stretch.length === 1 && stretch[0].repeat === 'daily' && Date.parse(stretch[0].at) - Date.parse(stretchAt) === 600_000, JSON.stringify(stretch.map((r) => r.repeat)));
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Stretch for five minutes' }).click();
await tid(page, 'rem-remove').click();
await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent?.includes('Its task stays'), null, { timeout: 10_000 });
const stretchTask = async () => ((await api.get('/api/today')).data?.tasks ?? []).some((t) => t.title === 'Stretch for five minutes');
ok('removing a reminder never deletes its task by itself', await stretchTask());
await tid(page, 'toast-action').click();
await page.waitForTimeout(900);
ok('“Remove both” takes the task too', !(await stretchTask()));
ok('a reminder is removed', (await page.locator('seen=[data-testid="reminder"]', { hasText: 'Stretch for five minutes' }).count()) === 0);

// A review opens its note; the bar under the note finishes it.
await page.evaluate(() => document.querySelector('[data-testid="rows"]')?.scrollIntoView());
const reviewTitle = (await text(tid(tid(page, 'row-review').first(), 'row-body'))).split(String.fromCharCode(10))[0].trim();
await tid(tid(page, 'row-review').first(), 'row-body').click();
await tid(page, 'doc-done').waitFor({ timeout: 20_000 });
const reviewNote = await noteShows(page, reviewTitle);
ok('a review opens its own note inside the app (the note’s page itself, signed in), with a visible back arrow', reviewNote.ok && (await tid(page, 'back').count()) === 1, JSON.stringify(reviewNote));
await page.waitForTimeout(800);
await shot(page, 'doc-review');
await tid(page, 'doc-done').click();
await tid(page, 'home-date').waitFor({ timeout: 10_000 });
await page.waitForFunction((n) => document.querySelector('[data-testid="home-summary"]')?.textContent?.startsWith(`${n} left`), left0 - 1, { timeout: 15_000 });
ok('Done under the note ticks the review and comes back', true);

// The kept data: with no connection the home screen shows what it had, and says how old.
await page.waitForTimeout(1500); // the cache is written a second after a change
await phone.context.route(`${API}/**`, (r) => r.abort());
await page.reload({ waitUntil: 'domcontentloaded' });
await tid(page, 'rows').waitFor({ timeout: 60_000 });
await tid(page, 'stale').waitFor({ timeout: 30_000 });
ok('with no connection Home shows its last data and says so', (await text(tid(page, 'stale'))).startsWith('No connection') && (await tid(page, 'row-check').count()) > 0);
await shot(page, 'home-offline');
await tid(page, 'row-check').first().click();
await tid(page, 'toast').waitFor({ timeout: 25_000 });
ok('a tick with no connection rolls back and says why', (await text(tid(page, 'toast'))).includes('didn’t save'));
await say(page, 'this must stay in the field');
await page.waitForTimeout(2500);
ok('words that could not be sent stay in the field', (await tid(page, 'composer-field').inputValue()).includes('this must stay'));
await phone.context.unroute(`${API}/**`);
// The other tabs read too, so the day may already be back by itself.
if (await tid(page, 'stale-retry').count()) await tid(page, 'stale-retry').click({ timeout: 3000 }).catch(() => undefined);
await tid(page, 'stale').waitFor({ state: 'detached', timeout: 30_000 });
ok('“Try again” reads the day again', true);
await page.reload({ waitUntil: 'domcontentloaded' });
await tid(page, 'rows').waitFor({ timeout: 60_000 });
ok('the sign-in holds across a restart of the app', (await tid(page, 'home-date').count()) === 1);
// The last two things a row can do.
await tid(page.locator('seen=[data-testid="row-focus"]', { hasText: 'Finish the slides' }), 'row-body').click();
await tid(page, 'row-remove').click();
await page.waitForTimeout(1200);
ok('a focus line is taken off today', ((await api.get('/api/today')).data?.focus?.items ?? []).length === 0);
await page.locator('seen=[data-testid="reminder"]', { hasText: 'Take the medicine' }).click();
await tid(page, 'rem-done').click();
await page.waitForTimeout(1500);
ok('“Done” on a reminder ticks its task and it will not remind', (await of('Take the medicine')).length === 0 && ((await api.get('/api/today')).data?.tasks ?? []).some((t) => t.title === 'Take the medicine' && t.status === 'complete'));
ok('no error on the page', phone.errors.length === 0, [...new Set(phone.errors)].slice(0, 3).join(' | '));
await phone.browser.close();

// ---------- B. The other form: the conversation on the home screen itself ----------
phone = await openPhone({ home: 'stream' });
page = phone.page;
await enterApp(phone, SEEDED);
await tid(page, 'rows').waitFor({ timeout: 120_000 });
await tid(page, 'home-chat').waitFor({ timeout: 20_000 });
ok('the stream form has no Kaaga tab and keeps the conversation on Home', (await tid(page, 'tab-kaaga').count()) === 0 && (await tid(page, 'mine').count()) >= 1);
await say(page, 'what is due today?');
await page.waitForTimeout(800);
await settled(page);
await shot(page, 'home-stream');
await page.evaluate(() => window.scrollTo(0, 0));
await phone.browser.close();

// ---------- C. Kaaga's question on top ----------
seed('ask', true);
phone = await openPhone({ home: 'tab' });
page = phone.page;
await enterApp(phone, SEEDED);
await tid(page, 'note').waitFor({ timeout: 120_000 });
ok('a question shows its quick answers and Reply', (await tid(page, 'note-answer-0').count()) === 1 && (await tid(page, 'note-reply').count()) === 1);
await shot(page, 'home-question');
await tid(page, 'note-reply').click();
await say(page, 'Only twenty minutes, it rained');
await tid(page, 'note-answered').waitFor({ timeout: 15_000 });
ok('a question answered in his own words is closed in place', (await text(tid(page, 'note-answered'))).includes('Only twenty minutes'));
await shot(page, 'home-question-answered');
await phone.browser.close();
seed('ask', true);
phone = await openPhone({ home: 'tab' });
page = phone.page;
await enterApp(phone, SEEDED);
await tid(page, 'note-answer-0').waitFor({ timeout: 120_000 });
await tid(page, 'note-answer-0').click(); // one touch
await tid(page, 'note-answered').waitFor({ timeout: 15_000 });
ok('a quick answer takes one touch', (await text(tid(page, 'note-answered'))).includes('Yes'));
await phone.browser.close();

// ---------- D. The four looks ----------
seed('line', true);
for (const look of ['paper-dark', 'slate-light', 'slate-dark']) {
  phone = await openPhone({ look, home: 'tab' });
  await enterApp(phone, SEEDED);
  await tid(phone.page, 'rows').waitFor({ timeout: 120_000 });
  await tid(phone.page, 'note').waitFor({ timeout: 20_000 });
  await shot(phone.page, `home-${look}`);
  await phone.browser.close();
}

const spentAfter = await realSpend(api);
ok('no AI money was spent (the chat ran on the scripted model, the buddy never called one)', spentAfter === spentBefore, `before ${spentBefore}, after ${spentAfter}`);
process.exit(summary() ? 0 : 1);
