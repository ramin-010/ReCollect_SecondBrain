// A quick look at one route in the browser view, signed in as a test account, saved outside the
// repo's screens (for building; the numbered pictures for review come from the walk scripts).
// Run: node scripts/peek.mjs <route> <out.png> [look] [home] [seeded|fresh] [full]
import { FRESH, SEEDED, enterApp, openPhone } from './lib.mjs';

const [route = '/', out = 'peek.png', look = 'paper-light', home = '', who = 'seeded', full = ''] = process.argv.slice(2);
const phone = await openPhone({ look, home: home || undefined });
await enterApp(phone, who === 'fresh' ? FRESH : SEEDED, route);
await phone.page.waitForTimeout(Number(process.env.WAIT ?? 3500));
await phone.page.screenshot({ path: out, fullPage: full === 'full' });
if (phone.errors.length) console.log('page errors:\n' + [...new Set(phone.errors)].slice(0, 8).join('\n'));
console.log(await phone.page.evaluate(() => document.body.innerText.slice(0, 600)));
await phone.browser.close();
