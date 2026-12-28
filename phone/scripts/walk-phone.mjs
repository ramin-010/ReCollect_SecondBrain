// The rows that need the phone, touched in the browser view on a pretend phone (src/device/pretend.ts:
// a development build with ?device=...). It proves the screens, not the phone: alarms, pictures and
// notifications are only real on one. About a minute.
// Run: N=2060 node scripts/walk-phone.mjs
import { SEEDED, enterApp, ok, openPhone, shot, summary, tid } from './lib.mjs';

const open = async (device, look = 'paper-light') => {
  const phone = await openPhone({ look, home: 'tab' });
  const url = phone.url;
  phone.url = (route) => `${url(route)}&device=${device}`;
  await enterApp(phone, SEEDED, '/');
  await tid(phone.page, 'home-date').waitFor({ timeout: 120_000 });
  return phone;
};
const settle = (page, ms = 1300) => page.waitForTimeout(ms);

// A phone not connected yet: asked once, and Settings has Connect.
let phone = await open('off');
let { page } = phone;
await tid(page, 'offer-yes').waitFor({ timeout: 20_000 });
await shot(page, 'phone-offer');
await tid(page, 'offer-no').click();
await settle(page, 700);
ok('“Not now” closes the offer', (await tid(page, 'offer-yes').count()) === 0);
await page.reload({ waitUntil: 'domcontentloaded' });
await tid(page, 'home-date').waitFor({ timeout: 60_000 });
await settle(page, 1500);
ok('and it is not asked again', (await tid(page, 'offer-yes').count()) === 0);
await phone.browser.close();

// A connected phone.
phone = await open('1');
page = phone.page;
await tid(page, 'tab-you').click();
await settle(page, 700);
await tid(page, 'you-settings').click();
await tid(page, 'phone-refresh').waitFor({ timeout: 20_000 });
await shot(page, 'phone-settings');
await tid(page, 'phone-refresh').click();
await settle(page);
const pressed = async (id) => (await tid(page, id).getAttribute('aria-checked')) === 'true';
for (const id of ['phone-reminders', 'phone-notes', 'phone-quiet']) {
  await tid(page, id).scrollIntoViewIfNeeded();
  const before = await pressed(id);
  await tid(page, id).click();
  await settle(page, 300);
  ok(`${id} switches`, (await pressed(id)) !== before);
  await tid(page, id).click();
}
await tid(page, 'phone-widget').scrollIntoViewIfNeeded();
await tid(page, 'phone-widget').click();
await settle(page, 300);
ok('the widget says it is placed', (await tid(page, 'phone-widget').count()) === 0);
await tid(page, 'allow-battery').scrollIntoViewIfNeeded();
await shot(page, 'phone-allows');
await tid(page, 'allow-battery').click();
await settle(page, 300);
ok('a permission row shows its new state', (await tid(page, 'allow-battery').count()) === 0);
await tid(page, 'phone-permissions').click();
await settle(page, 300);
ok('and stands with the ones that are fine', (await tid(page, 'allow-battery').innerText()).includes('On'));
await tid(page, 'phone-diagnostics').scrollIntoViewIfNeeded();
await tid(page, 'phone-diagnostics').click();
await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent?.includes('Sent'), null, { timeout: 5000 });
ok('diagnostics say they were sent', true);

await tid(page, 'back').click();
await settle(page, 700);
await tid(page, 'you-look').click();
await tid(page, 'screens-lock').waitFor({ timeout: 20_000 });
await settle(page, 4000);
await shot(page, 'phone-look-page');
await tid(page, 'screens-lock').click();
await tid(page, 'layout-stack').waitFor({ timeout: 20_000 });
await settle(page, 5000);
ok('nothing to set while nothing changed', (await tid(page, 'screens-apply').count()) === 0);
ok('the preview shows the server’s own picture', await page.evaluate(() => [...document.querySelectorAll('img')].some((i) => i.src.includes('/api/ambient/wallpaper') && i.naturalWidth > 100)));
await shot(page, 'phone-wallpaper');
await tid(page, 'layout-stack').click();
ok('the button that sets it is in view without a scroll', await tid(page, 'screens-apply').evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight));
await tid(page, 'screens-apply').click();
await settle(page);
ok('Apply sets the look and goes', (await tid(page, 'screens-apply').count()) === 0);
ok('no error on the page', phone.errors.length === 0, [...new Set(phone.errors)].slice(0, 2).join(' | '));
await phone.browser.close();

// An alarm that was silenced waits for its answer when the app opens.
phone = await open('alarm', 'slate-dark');
page = phone.page;
await tid(page, 'alarm-stop').waitFor({ timeout: 20_000 });
await shot(page, 'phone-alarm');
await tid(page, 'alarm-stop').click();
await settle(page, 700);
ok('Stop closes the alarm', (await tid(page, 'alarm-stop').count()) === 0);
await phone.browser.close();
process.exit(summary() ? 0 : 1);
