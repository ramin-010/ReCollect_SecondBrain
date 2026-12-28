// A scratch check for building: sends one message from Home and prints what the page shows.
// Run: node scripts/try.mjs "<words>" <out.png>
import { SEEDED, enterApp, openPhone, tid, typeInto } from './lib.mjs';

const [words = 'show a long answer', out = 'try.png'] = process.argv.slice(2);
const phone = await openPhone({ home: process.env.HOME_FORM ?? 'tab' });
const { page } = phone;
page.on('console', (m) => console.log('console:', m.type(), m.text().slice(0, 200)));
await enterApp(phone, SEEDED, process.env.ROUTE ?? '/');
await tid(page, 'composer-field').waitFor({ timeout: 240_000 });
await page.waitForTimeout(2500);
await typeInto(tid(page, 'composer-field'), words);
await tid(page, 'composer-send').click();
await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
await page.screenshot({ path: out });
console.log('---\n' + (await page.evaluate(() => document.body.innerText)).slice(-900));
if (phone.errors.length) console.log('page errors:\n' + [...new Set(phone.errors)].slice(0, 8).join('\n'));
await phone.browser.close();
