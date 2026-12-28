// A quick tour for building: every screen once, signed in as a test account, pictures saved to
// a folder outside the repo. Run: node scripts/tour.mjs <outDir> [look] [home] [seeded|fresh]
import path from 'node:path';
import { FRESH, SEEDED, enterApp, openPhone, tid } from './lib.mjs';

const [out = '.', look = 'paper-light', home = '', who = 'seeded'] = process.argv.slice(2);
const phone = await openPhone({ look, home: home || undefined });
const { page } = phone;
await enterApp(phone, who === 'fresh' ? FRESH : SEEDED, '/');
await tid(page, 'home-date').waitFor({ timeout: 120_000 });
const snap = async (name, full = false) => {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full });
  console.log('shot', name);
};
await snap('home');
for (const tab of ['kaaga', 'library', 'you']) {
  const t = tid(page, `tab-${tab}`);
  if (await t.count()) {
    await t.click();
    await snap(tab);
  }
}
if (await tid(page, 'you-settings').count()) {
  await tid(page, 'you-settings').click();
  await snap('settings');
  await tid(page, 'set-look').click();
  await snap('look');
}
if (phone.errors.length) console.log('page errors:\n' + [...new Set(phone.errors)].slice(0, 10).join('\n'));
await phone.browser.close();
