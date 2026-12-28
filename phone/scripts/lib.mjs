// Helpers for the checks that run in the laptop's browser view (react-native-web at 360 by 780):
// a browser sized like the phone, sign-in through the app's own screen, numbered pictures into
// second_brain/screens, and a small API client for setting a test account up.
// Playwright and its Chromium come from the web app's install (nothing extra is fetched).
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const { chromium, selectors } = require(path.join(ROOT, 'recollect', 'node_modules', 'playwright'));

export const APP = process.env.APP_URL ?? 'http://localhost:5173';
export const API = process.env.API_URL ?? 'http://localhost:8002';
export const SCREENS = path.join(ROOT, 'screens');
const CHROME = process.env.CHROME_EXE ?? path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1234', 'chrome-win64', 'chrome.exe');

/** The two accounts of these checks. Both are named to the backend's fake model (ASSISTANT_FAKE), so no AI is called. */
export const SEEDED = { name: 'Asha Rao', email: 'phone@recollect.local', password: 'phonepass123' };
export const FRESH = { name: 'Noor Khan', email: 'phone-new@recollect.local', password: 'phonepass123' };

export async function openPhone({ look = 'paper-light', home, dark } = {}) {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true });
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text());
  });
  const query = [look ? `look=${look}` : '', home ? `home=${home}` : ''].filter(Boolean).join('&');
  const url = (route = '/') => `${APP}${route}${query ? (route.includes('?') ? '&' : '?') + query : ''}`;
  return { browser, context, page, errors, url };
}

/**
 * A part by its test id, as a person meets it: only where it can be seen. A tab that is not open keeps its screen in
 * the page, faded to nothing, so the plain "visible" test is not enough: the browser is asked whether the part, with
 * everything around it, is really drawn.
 */
await selectors.register('seen', () => {
  // Drawn, and not on a tab that waits behind the open one (those are kept ready, under it, at a depth below zero).
  const seen = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    for (let x = el; x && x !== document.body; x = x.parentElement) if (Number(getComputedStyle(x).zIndex) < 0) return false;
    return true;
  };
  return {
    query: (root, selector) => [...root.querySelectorAll(selector)].find(seen) ?? null,
    queryAll: (root, selector) => [...root.querySelectorAll(selector)].filter(seen),
  };
});
export const tid = (page, id) => page.locator(`seen=[data-testid="${id}"]`);

/** Types like a person: a pause between keys. */
export async function typeInto(locator, text) {
  await locator.click();
  // A person's thumb lands, then the first key comes.
  await locator.page().waitForTimeout(200);
  await locator.pressSequentially(text, { delay: 12 });
}

export async function signIn(phone, who) {
  const { page, url } = phone;
  await page.goto(url('/'), { waitUntil: 'domcontentloaded', timeout: 240_000 });
  await tid(page, 'email').waitFor({ timeout: 90_000 });
  await typeInto(tid(page, 'email'), who.email);
  await typeInto(tid(page, 'password'), who.password);
  await tid(page, 'submit').click();
  await tid(page, 'home-date').waitFor({ timeout: 30_000 });
}

/** Opens the app already signed in (the session's cookie put into the browser): for every check that is not about signing in. */
export async function enterApp(phone, who, route = '/') {
  const c = client();
  await c.enter(who);
  // The two cookies a real sign-in sets: the session, and the hint the web app reads before it asks who is signed in
  // (a note opens in the web app's own page).
  await phone.context.addCookies([
    { name: 'token', value: c.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' },
    { name: 'auth_hint', value: '1', domain: 'localhost', path: '/', sameSite: 'Lax' },
  ]);
  await phone.page.goto(phone.url(route), { waitUntil: 'domcontentloaded', timeout: 240_000 });
  return c;
}

/** What the note's own page (the web app, in its frame) shows: its words and the values of its fields. Waits until `want` is there. */
export async function noteShows(page, want, timeout = 60_000) {
  const end = Date.now() + timeout;
  let seen = '';
  while (Date.now() < end) {
    const frame = page.frames().find((f) => /\/docs\//.test(f.url()) || /\/(welcome|login)/.test(f.url()));
    seen = frame ? await frame.evaluate(() => document.body.innerText + '\n' + [...document.querySelectorAll('input,textarea')].map((i) => i.value).join('\n')).catch(() => '') : '';
    if (seen.includes(want)) return { ok: true, url: frame.url() };
    await page.waitForTimeout(500);
  }
  return { ok: false, url: page.frames().at(-1)?.url() ?? '', seen: seen.slice(0, 120) };
}

let counter = Number(process.env.N ?? 2000);
/** A numbered picture in second_brain/screens. */
export async function shot(page, name) {
  const file = path.join(SCREENS, `${counter}-${name}.png`);
  await page.waitForTimeout(350);
  await page.screenshot({ path: file });
  console.log(`  screen ${counter}: ${name}`);
  counter += 1;
  return file;
}

const results = [];
export function ok(what, pass, detail = '') {
  results.push({ what, pass: !!pass });
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  return !!pass;
}
export function summary() {
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; failed: ${failed.map((f) => f.what).join(' | ')}` : ''}`);
  return failed.length === 0;
}

/**
 * The test accounts' sessions, kept between runs in the laptop's temp folder (never in the repo):
 * the server allows 10 sign-ins an email in 15 minutes and 5 sign-ups an hour, and the checks would use them up.
 */
const JAR = process.env.PHONE_COOKIES ?? path.join(os.tmpdir(), 'kaaga-phone-test-sessions.json');
const readJar = () => {
  try {
    return JSON.parse(fs.readFileSync(JAR, 'utf8'));
  } catch {
    return {};
  }
};
const writeJar = (jar) => fs.writeFileSync(JAR, JSON.stringify(jar));

/** A small client for the dev API with its own cookie (the test account's session). */
export function client() {
  let cookie = '';
  const call = async (method, route, body) => {
    const send = () => fetch(`${API}${route}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    // A kept connection the server closed while the script was busy elsewhere: once more on a new one.
    const res = await send().catch(() => new Promise((r) => setTimeout(r, 300)).then(send));
    const set = res.headers.getSetCookie?.() ?? [];
    const token = set.find((c) => c.startsWith('token=') && c.length > 20);
    if (token) cookie = token.split(';')[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json?.data ?? json, json };
  };
  return {
    call,
    get: (route) => call('GET', route),
    post: (route, body = {}) => call('POST', route, body),
    patch: (route, body = {}) => call('PATCH', route, body),
    del: (route, body) => call('DELETE', route, body),
    /** The session's cookie value (for the browser view). */
    get token() {
      return cookie.replace(/^token=/, '');
    },
    /** Signs in with the kept session when it still holds; else by password, making the account first when it is not there. */
    async enter(who, { create = true } = {}) {
      const jar = readJar();
      if (jar[who.email]) {
        cookie = jar[who.email];
        if ((await call('GET', '/api/get-me')).status === 200) return true;
        cookie = '';
      }
      let r = await call('POST', '/api/login', { email: who.email, password: who.password });
      if (r.status !== 200 && r.status !== 429 && create) {
        await call('POST', '/api/signup', who);
        r = await call('POST', '/api/login', { email: who.email, password: who.password });
      }
      if (r.status !== 200) {
        if (!create && r.status !== 429) return false;
        throw new Error(`could not sign in as ${who.email}: ${r.status} ${JSON.stringify(r.json)?.slice(0, 200)}`);
      }
      writeJar({ ...readJar(), [who.email]: cookie });
      return true;
    },
  };
}

/** Removes a test account with everything in it (ignored when it is not there). */
export async function removeAccount(who) {
  const c = client();
  if (!(await c.enter(who, { create: false }))) return false;
  const gone = await c.del('/api/account', { password: who.password });
  const jar = readJar();
  delete jar[who.email];
  writeJar(jar);
  return gone.status === 200;
}

/**
 * The chat checks run only against a backend that I started with the scripted model on (ASSISTANT_FAKE): its
 * process id is written to .toolchain/fake-backend.pid when it is started that way. A backend restarted by
 * anyone else has lost the variable, and a chat check against it would call the real model, so this stops first.
 */
export function assertFakeBackend() {
  const file = path.join(ROOT, 'phone', '.toolchain', 'fake-backend.pid');
  const want = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
  const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
  const pid = out.split(/\r?\n/).find((l) => /:8002\s/.test(l) && /LISTENING/.test(l))?.trim().split(/\s+/).pop() ?? '';
  if (!want || pid !== want) throw new Error(`the dev backend (pid ${pid || 'none'}) is not the one started with ASSISTANT_FAKE (pid ${want || 'unknown'}): restart it that way first (see PHONE_APP_RN_LOG, "How the checks avoid AI money")`);
}

/**
 * What the account's AI has cost outside the scripted chat. The scripted model books made-up token counts under
 * "assistant" (so the web page's cost line looks real); every other feature is a real model and must stay where it was.
 */
export async function realSpend(c) {
  const by = (await c.get('/api/ai/usage')).data?.byFeature ?? {};
  return Object.entries(by).reduce((sum, [feature, usd]) => sum + (feature === 'assistant' ? 0 : Number(usd) || 0), 0);
}

/**
 * No AI money: the account's buddy gets a cap of 0, so nothing it hears is ever sent to a model,
 * and the chat runs on the backend's scripted model. Answers what the account has spent, to compare after.
 */
export async function noSpend(c) {
  await c.patch('/api/buddy/settings', { capUsd: 0 });
  const usage = await c.get('/api/ai/usage');
  return Number(usage.data?.spentUsd ?? 0);
}

/** An account put back to empty: everything a walk made in it is removed (so the next walk meets a new account, without a new sign-up). */
export async function emptyAccount(c) {
  const list = (d, key) => (Array.isArray(d) ? d : (d?.[key] ?? []));
  for (const r of list((await c.get('/api/reminders')).data, 'items')) await c.post(`/api/reminders/${r._id}/cancel`);
  for (const t of list((await c.get('/api/todos')).data, 'todos')) await c.del(`/api/todos/${t._id}`);
  for (const f of (await c.get('/api/today')).data?.focus?.items ?? []) await c.del(`/api/focus/${f._id}`);
  for (const t of list((await c.get('/api/assistant/threads')).data, 'threads')) await c.del(`/api/assistant/threads/${t._id}`);
  for (const t of list((await c.get('/api/buddy/threads?limit=50')).data, 'threads')) await c.del(`/api/buddy/threads/${t._id}`);
  for (const m of (await c.get('/api/buddy/you')).data?.memories ?? []) await c.del(`/api/buddy/memories/${m._id}`);
  for (const d of list((await c.get('/api/docs')).data, 'docs')) await c.del(`/api/docs/${d._id}`);
  await c.patch('/api/buddy/settings', { name: null, tone: 'candid', asksOn: true });
}
