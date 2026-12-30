// The short last walk of stages 2 to 4: an account with no AI, and the other looks on the other screens.
// On the seeded account, on its own (it needs nothing from walk-rest.mjs). About a minute.
// Run: N=2056 node scripts/walk-looks.mjs
import { SEEDED, assertFakeBackend, client, enterApp, ok, openPhone, realSpend, shot, summary, tid } from './lib.mjs';

await assertFakeBackend();
const api = client();
await api.enter(SEEDED);
const spent = await realSpend(api);

// An account with no AI: the server's answer is changed on its way to the page.
let phone = await openPhone({ home: 'tab' });
const { page } = phone;
await phone.context.route('**/api/ai/access', async (route) => {
  const response = await route.fetch();
  await route.fulfill({ response, body: JSON.stringify({ success: true, data: { source: 'none', state: 'off', keyId: null, since: null } }) });
});
await enterApp(phone, SEEDED);
await tid(page, 'rows').waitFor({ timeout: 120_000 });
await tid(page, 'ai-off').waitFor({ timeout: 20_000 });
ok('with no AI, Home says so in one line, with no field and no Reply that would only fail', (await tid(page, 'composer-field').count()) === 0 && (await tid(page, 'note-reply').count()) === 0);
await shot(page, 'home-ai-off');
await tid(page, 'tab-kaaga').click();
await page.waitForTimeout(900); // the fade between tabs
await tid(page, 'ai-off').waitFor({ timeout: 20_000 });
ok('and so does the conversation', (await tid(page, 'composer-field').count()) === 0);
await phone.browser.close();

// The other looks, one screen each.
for (const [look, tab, name] of [
  ['paper-dark', 'kaaga', 'chat'],
  ['slate-light', 'library', 'library'],
  ['slate-dark', 'you', 'you'],
]) {
  phone = await openPhone({ look, home: 'tab' });
  await enterApp(phone, SEEDED);
  await tid(phone.page, 'rows').waitFor({ timeout: 120_000 });
  await tid(phone.page, `tab-${tab}`).click();
  await phone.page.waitForTimeout(2500);
  await shot(phone.page, `${name}-${look}`);
  await phone.browser.close();
}

ok('no AI money was spent', (await realSpend(api)) === spent);
process.exit(summary() ? 0 : 1);
