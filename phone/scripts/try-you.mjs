// A scratch check for building: the search under You, with what the page shows printed.
import { SEEDED, enterApp, openPhone, tid, typeInto } from './lib.mjs';

const phone = await openPhone({ home: 'tab' });
const { page } = phone;
await enterApp(phone, SEEDED);
await tid(page, 'home-date').waitFor({ timeout: 240_000 });
await tid(page, 'tab-you').click();
await tid(page, 'you-search').waitFor({ timeout: 30_000 });
if (process.env.STOP) {
  await page.locator('[data-testid="you-thread"]', { hasText: 'Walk every evening' }).click();
  await tid(page, 'th-stop').click();
  await tid(page, 'toast-action').click();
  await page.locator('[data-testid="you-thread"]', { hasText: 'Walk every evening' }).waitFor({ timeout: 20_000 });
}
await tid(page, 'you-search').click();
await page.waitForTimeout(300);
console.log('active after click:', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') + ' / ' + document.activeElement?.tagName + ' / modals:' + document.querySelectorAll('[role=dialog],[aria-modal]').length));
await tid(page, 'you-search').pressSequentially('mush', { delay: 12 });
await page.waitForTimeout(1500);
console.log('value:', await tid(page, 'you-search').inputValue());
console.log('found:', await tid(page, 'you-memory').count(), 'none:', await tid(page, 'you-none').count());
await page.screenshot({ path: process.argv[2] ?? 'try-you.png' });
console.log((await page.evaluate(() => document.body.innerText)).slice(0, 700));
if (phone.errors.length) console.log('page errors:\n' + [...new Set(phone.errors)].slice(0, 8).join('\n'));
await phone.browser.close();
