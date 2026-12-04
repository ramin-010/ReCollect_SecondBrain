// TIME_TRUTH_PLAN stage 4: the chat's time on the PC (one appended line a stamp) and the worker that sends it while
// the chat is open: whole turns, a row a day, a stretch taken back when the chat is marked otherwise from its start,
// a stuck worker told to the agent, a log that stays small.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadHookConfig, readStamps, rebuildOnce, runHook, runSync } from '../../src/hook.js';
import { KaagaApi } from '../../src/api.js';

interface Call {
    method: string;
    url: string;
    body: Record<string, unknown> | undefined;
}

let home = '';
afterEach(() => {
    vi.unstubAllGlobals();
    if (home) rmSync(home, { recursive: true, force: true });
    home = '';
});

function setup(away: () => boolean = () => false) {
    home = mkdtempSync(path.join(os.tmpdir(), 'kaaga-sync-'));
    const root = home.replace(/\\/g, '/');
    const project = `${root}/work/proj`;
    mkdirSync(project, { recursive: true });
    writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ url: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, allow: [`${root}/work/`], brief: false }));
    const calls: Call[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        const c: Call = { method: init?.method ?? 'GET', url: String(url), body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined };
        calls.push(c);
        if (c.method === 'PUT' && away()) throw new TypeError('fetch failed');
        // The server's folder rules (EASY_SETUP_PLAN): the folder is personal, decided; parts (/study, /work) count.
        const data = c.url.includes('/api/projects/rules') ? { newFolders: 'ask', folders: [{ key: 'proj', name: 'proj', kind: 'personal', tracking: 'full', decided: true }] } : { session: {} };
        return new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    return { env: { KAAGA_HOOKS_HOME: home } as Record<string, string>, calls, project };
}

const t = (m: number) => new Date(Date.UTC(2026, 11, 4, 4, 30) + m * 60_000);
const sessionPuts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/sessions/by-key/'));
const lastBody = (calls: Call[], key: string) => sessionPuts(calls).filter((c) => c.url.endsWith(`/by-key/${encodeURIComponent(key)}`)).at(-1)?.body;

describe('the worker sends while the chat is open (TIME_TRUTH_PLAN stage 4)', () => {
    it('one message and a 30-minute reply is a row of 30 minutes (the old hook logged nothing: one prompt)', async () => {
        const { env, calls, project } = setup();
        const input = { session_id: 'one', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: 'Build the whole stage please' }, env, t(1));
        await runHook('stop', input, env, t(31));
        expect(lastBody(calls, 'cc_one')).toMatchObject({ minutes: 31, startedAt: t(0).toISOString(), endedAt: t(31).toISOString() });
    });

    it('a stamp line cut by a crash is skipped; the others count', async () => {
        const { env, project } = setup();
        await runHook('start', { session_id: 'c1', cwd: project, source: 'startup' }, env, t(0));
        await runHook('prompt', { session_id: 'c1', cwd: project, prompt: 'go on please' }, env, t(1));
        appendFileSync(path.join(home, 'open', 'c1.time.jsonl'), '{"at":"2026-12-04T04:4');
        const stamps = readStamps(path.join(home, 'open'), 'c1');
        expect(stamps.map((x) => x.k)).toEqual(['s', 'p']);
    });

    it('marked study from its start after three stretches were sent: the stretch that no longer exists is taken back', async () => {
        const { env, calls, project } = setup();
        const input = { session_id: 'k', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: 'start on the parser please' }, env, t(1));
        await runHook('stop', input, env, t(10));
        await runHook('prompt', { ...input, prompt: '/study' }, env, t(11));
        await runHook('prompt', { ...input, prompt: 'explain how a tokenizer works' }, env, t(12));
        await runHook('stop', input, env, t(14));
        await runHook('prompt', { ...input, prompt: '/build' }, env, t(15));
        await runHook('prompt', { ...input, prompt: 'now back to the parser' }, env, t(16));
        await runHook('stop', input, env, t(20));
        const keys = (cs: Call[]) => new Set(sessionPuts(cs).filter((c) => !c.body?.['retire']).map((c) => decodeURIComponent(c.url.split('/by-key/')[1]!)));
        expect(keys(calls)).toEqual(new Set(['cc_k', 'cc_k:s1', 'cc_k:s2']));
        // "/study all": study from the start, so the first two stretches are one; the third stretch's row goes.
        await runHook('prompt', { ...input, prompt: '/study all' }, env, t(25));
        await runHook('stop', input, env, t(30));
        const retire = calls.filter((c) => c.body?.['retire'] === true);
        expect(retire.map((c) => decodeURIComponent(c.url.split('/by-key/')[1]!))).toEqual(['cc_k:s2']);
        expect(retire[0]!.body).toMatchObject({ source: 'hook', localDay: '2026-12-04' });
        expect(lastBody(calls, 'cc_k')).toMatchObject({ minutes: 15, chatKind: 'study', kindBy: 'chat' });
        expect(lastBody(calls, 'cc_k:s1')).toMatchObject({ chatKind: 'personal' });
    });

    it('nothing sent for a day while time waits: the agent hears it once a day', async () => {
        let away = true;
        const { env, project } = setup(() => away);
        await runHook('start', { session_id: 'w', cwd: project, source: 'startup' }, env, t(0));
        await runHook('prompt', { session_id: 'w', cwd: project, prompt: 'keep going on the build' }, env, t(1));
        await runHook('stop', { session_id: 'w', cwd: project }, env, t(40));
        const next = new Date(t(40).getTime() + 26 * 3600_000);
        const out = await runHook('start', { session_id: 'x', cwd: project, source: 'startup' }, env, next);
        expect(out).toMatch(/Kaaga has not been able to send 0\.7 h of the user's time from this PC/);
        expect(await runHook('start', { session_id: 'y', cwd: project, source: 'startup' }, env, new Date(next.getTime() + 60_000))).not.toMatch(/not been able to send/);
        away = false;
    });

    it('the last 14 days are rebuilt by hand, once, after a dry run: whole turns, one row a chat a day, the old parts taken back', async () => {
        const { env, calls, project } = setup();
        // What 0.5.x left: two chats' turns on 2 Dec in the clock, and their rows on the server (cc_a; cc_a:r1 for a
        // resumed part; cc_a:k1 that an agent wrote first; cc_b), none with spans.
        const clock = path.join(home, 'times', 'proj');
        mkdirSync(clock, { recursive: true });
        const at = (h: number, m: number) => new Date(2026, 11, 2, h, m).toISOString();
        const lines = [
            { at: at(10, 0), sid: 'a', head: 'Build the parser' },
            { at: at(10, 40), sid: 'a', end: true },
            { at: at(14, 0), sid: 'a', head: 'and the tests' },
            { at: at(14, 20), sid: 'a', end: true },
            { at: at(11, 0), sid: 'b', head: 'Plan the week' },
            { at: at(11, 10), sid: 'b', end: true },
        ];
        writeFileSync(path.join(clock, '2026-12-02.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
        const serverRows: Record<string, Array<{ key: string; day: string; source: string; spans: boolean; project: string }>> = {
            cc_a: [
                { key: 'cc_a', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' },
                { key: 'cc_a:r1', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' },
                { key: 'cc_a:k1', day: '2026-12-02', source: 'agent', spans: false, project: 'proj' },
            ],
            cc_b: [{ key: 'cc_b', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' }],
        };
        const real = globalThis.fetch;
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            const u = new URL(String(url));
            if (u.pathname === '/api/sessions/keys') {
                calls.push({ method: 'GET', url: String(url), body: undefined });
                return new Response(JSON.stringify({ success: true, data: serverRows[u.searchParams.get('prefix')!] ?? [] }), { status: 200, headers: { 'content-type': 'application/json' } });
            }
            return real(url, init);
        });
        // The worker never rebuilds on its own.
        await runHook('start', { session_id: 'now', cwd: project, source: 'startup' }, env, t(0));
        expect(calls.filter((c) => c.url.includes('/api/sessions/keys'))).toEqual([]);

        const api = new KaagaApi({ baseUrl: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, agentName: 'test', timeoutMs: 3000 });
        const config = loadHookConfig(env)!;
        // A dry run says what it would do and changes nothing.
        const dry = await rebuildOnce(api, config, env, t(1), true);
        expect(dry).toEqual([
            '2026-12-02 proj: cc_a 65 min',
            '2026-12-02 proj: take back cc_a:r1 (written by hook)',
            '2026-12-02 proj: take back cc_a:k1 (written by agent)',
            '2026-12-02 proj: cc_b 10 min',
            "would rebuild the 14 days before this PC's upgrade from its clock: 2 rows on 1 days, 2 old rows taken back, 0 kept (already timed)",
        ]);
        expect(calls.filter((c) => c.method === 'PUT' && c.body?.['localDay'] === '2026-12-02')).toEqual([]);

        await rebuildOnce(api, config, env, t(2), false);
        expect(lastBody(calls, 'cc_a')).toMatchObject({ localDay: '2026-12-02', minutes: 40 + 5 + 20, titleIfNew: 'Build the parser', project: 'proj' });
        expect((lastBody(calls, 'cc_a')!['spans'] as unknown[]).length).toBe(2);
        expect(lastBody(calls, 'cc_b')).toMatchObject({ localDay: '2026-12-02', minutes: 10 });
        const retired = calls.filter((c) => c.body?.['retire'] === true).map((c) => decodeURIComponent(c.url.split('/by-key/')[1]!));
        expect(retired).toEqual(['cc_a:r1', 'cc_a:k1']);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/rebuilt the 14 days before this PC's upgrade from its clock: 2 rows on 1 days, 2 old rows taken back, 0 kept/);
        // Once.
        expect((await rebuildOnce(api, config, env, t(3), false))[0]).toMatch(/^already rebuilt on /);
    });

    it('the hook log is cut to its last 2,000 lines past 1 MB', async () => {
        const { env, project } = setup();
        writeFileSync(path.join(home, 'hook.log'), Array.from({ length: 30_000 }, (_, i) => `2026-12-04T00:00:00.000Z line ${i} ${'x'.repeat(30)}`).join('\n'));
        await runHook('start', { session_id: 'l', cwd: project, source: 'startup' }, env, t(0));
        const lines = readFileSync(path.join(home, 'hook.log'), 'utf8').split('\n').filter(Boolean);
        expect(lines.length).toBeLessThanOrEqual(2001);
        expect(lines.at(-1)).toContain('line 29999');
    });
});

describe('review fixes (12-04)', () => {
    const apiOf = () => new KaagaApi({ baseUrl: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, agentName: 'test', timeoutMs: 3000, retryDelayMs: 1 });
    const keysOf = (cs: Call[]) => sessionPuts(cs).map((c) => decodeURIComponent(c.url.split('/by-key/')[1]!));

    it('F4: a compaction in the middle of a turn does not cut it: the whole turn counts', async () => {
        const { env, calls, project } = setup();
        const input = { session_id: 'cp', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: 'Build the whole worker please' }, env, t(1));
        await runHook('start', { ...input, source: 'compact' }, env, t(20));
        await runHook('stop', input, env, t(50));
        expect(readStamps(path.join(home, 'open'), 'cp').map((x) => x.k)).toEqual(['s', 'p', 'e']);
        expect(lastBody(calls, 'cc_cp')).toMatchObject({ minutes: 50 });
    });

    it('F5: a chat file that cannot be read is left alone with its stamps; one untouched for 14 days goes', async () => {
        const { env, project } = setup();
        await runHook('start', { session_id: 'u', cwd: project, source: 'startup' }, env, t(0));
        await runHook('prompt', { session_id: 'u', cwd: project, prompt: 'keep going on the build' }, env, t(1));
        const file = path.join(home, 'open', 'u.json');
        writeFileSync(file, '{"key":');
        utimesSync(file, t(5), t(5));
        const config = loadHookConfig(env)!;
        await runSync(apiOf(), config, env, t(10));
        expect(existsSync(file)).toBe(true);
        expect(existsSync(path.join(home, 'open', 'u.time.jsonl'))).toBe(true);
        const old = new Date(t(20).getTime() - 15 * 86_400_000);
        utimesSync(file, old, old);
        await runSync(apiOf(), config, env, t(20));
        expect(existsSync(file)).toBe(false);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/dropped u: its chat file could not be read for 14 days/);
    });

    it('F6: a window opened and closed with no prompt sends nothing; one prompt and a reply is a row', async () => {
        const { env, calls, project } = setup();
        await runHook('start', { session_id: 'n', cwd: project, source: 'startup' }, env, t(0));
        await runHook('end', { session_id: 'n', cwd: project }, env, t(3));
        expect(sessionPuts(calls)).toEqual([]);
        await runHook('start', { session_id: 'm', cwd: project, source: 'startup' }, env, t(10));
        await runHook('prompt', { session_id: 'm', cwd: project, prompt: 'one thing please' }, env, t(11));
        await runHook('stop', { session_id: 'm', cwd: project }, env, t(14));
        expect(keysOf(calls)).toEqual(['cc_m']);
    });

    it('F7: a chat that begins with /study is one row under the key the agent was told', async () => {
        const { env, calls, project } = setup();
        const input = { session_id: 'st', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: '/study' }, env, t(1));
        await runHook('prompt', { ...input, prompt: 'explain how a tokenizer works' }, env, t(1));
        await runHook('stop', input, env, t(31));
        expect(new Set(keysOf(calls))).toEqual(new Set(['cc_st']));
        expect(lastBody(calls, 'cc_st')).toMatchObject({ minutes: 30, chatKind: 'study', kindBy: 'chat' });
    });

    it('F9: a server that never answers is asked once a run and told once in the log; three chats’ time waits', async () => {
        let away = true;
        const { env, calls, project } = setup(() => away);
        for (const id of ['a1', 'a2', 'a3']) {
            await runHook('start', { session_id: id, cwd: project, source: 'startup' }, env, t(0));
            await runHook('prompt', { session_id: id, cwd: project, prompt: 'build the next part please' }, env, t(1));
            await runHook('stop', { session_id: id, cwd: project }, env, t(11));
        }
        const config = loadHookConfig(env)!;
        writeFileSync(path.join(home, 'hook.log'), '');
        rmSync(path.join(home, 'open', '.sync-state.json'), { force: true });
        const before = sessionPuts(calls).length;
        await runSync(apiOf(), config, env, t(20));
        const tried = sessionPuts(calls).slice(before);
        expect(new Set(tried.map((c) => c.url)).size).toBe(1);
        await runSync(apiOf(), config, env, t(21));
        const log = readFileSync(path.join(home, 'hook.log'), 'utf8');
        expect(log.match(/the server does not answer/g)).toHaveLength(1);
        expect(log).not.toMatch(/could not send/);
        const state = JSON.parse(readFileSync(path.join(home, 'open', '.sync-state.json'), 'utf8')) as { waiting: number };
        expect(state.waiting).toBe(33);
        away = false;
        await runSync(apiOf(), config, env, t(22));
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/the server answers again/);
        expect(new Set(keysOf(calls))).toEqual(new Set(['cc_a1', 'cc_a2', 'cc_a3']));
    });

    it('F9: words a paused AI held are tried again after 30 minutes, not at every run', async () => {
        const { env: base, project } = setup();
        // A folder read in full (its words go to the buddy), and the flush in this process.
        writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ url: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, allow: [{ path: `${home.replace(/\\/g, '/')}/work/`, kind: 'personal' }], brief: false }));
        const env = { ...base, KAAGA_HOOKS_FLUSH: 'inline' };
        writeFileSync(path.join(home, 'server.json'), JSON.stringify({ url: 'http://kaaga.test', capture: 2 }));
        let posts = 0;
        const real = globalThis.fetch;
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            if (String(url).includes('/api/buddy/words')) {
                posts++;
                return new Response(JSON.stringify({ success: false, code: 'AI_PAUSED', message: 'paused' }), { status: 503, headers: { 'content-type': 'application/json' } });
            }
            return real(url, init);
        });
        const input = { session_id: 'w', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: 'I want to call my sister about the trip this weekend' }, env, t(1));
        await runHook('end', input, env, t(3));
        const config = loadHookConfig(env)!;
        posts = 0;
        await runSync(apiOf(), config, env, t(10));
        await runSync(apiOf(), config, env, t(20));
        expect(posts).toBe(0);
        await runSync(apiOf(), config, env, t(40));
        expect(posts).toBeGreaterThan(0);
    });

    it('F10: the same chat given up on two days is two files in failed/, two lines told', async () => {
        const { env, project } = setup();
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            const method = init?.method ?? 'GET';
            if (method === 'PUT') return new Response(JSON.stringify({ message: 'no', code: 'INVALID_INPUT' }), { status: 400, headers: { 'content-type': 'application/json' } });
            const data = String(url).includes('/api/projects/rules') ? { newFolders: 'ask', folders: [{ key: 'proj', name: 'proj', kind: 'personal', tracking: 'full', decided: true }] } : {};
            return new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'content-type': 'application/json' } });
        });
        const local = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m);
        const input = { session_id: 'f', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, local(3, 22, 0));
        await runHook('prompt', { ...input, prompt: 'late work on the parser' }, env, local(3, 22, 1));
        await runHook('stop', input, env, local(3, 22, 30));
        await runHook('prompt', { ...input, prompt: 'next morning on the parser' }, env, local(4, 9, 0));
        await runHook('stop', input, env, local(4, 9, 30));
        const config = loadHookConfig(env)!;
        for (let i = 0; i < 3; i++) await runSync(apiOf(), config, env, local(4, 10, i));
        expect(readdirSync(path.join(home, 'failed')).sort()).toEqual(['cc_f-2026-12-03.json', 'cc_f-2026-12-04.json']);
        const out = await runHook('start', { session_id: 'g', cwd: project, source: 'startup' }, env, local(4, 11, 0));
        expect(out.match(/could not log/g)).toHaveLength(2);
    });

    it('F11: time waiting is told after 24 hours, not at the first failure', async () => {
        const { env, project } = setup(() => true);
        await runHook('start', { session_id: 'x1', cwd: project, source: 'startup' }, env, t(0));
        await runHook('prompt', { session_id: 'x1', cwd: project, prompt: 'keep going on the build' }, env, t(1));
        await runHook('stop', { session_id: 'x1', cwd: project }, env, t(40));
        expect(await runHook('start', { session_id: 'x2', cwd: project, source: 'startup' }, env, t(100))).not.toMatch(/not been able to send/);
    });

    it('F12: a chat across this PC’s midnight is two rows, two local days, each day’s own title and commits', async () => {
        const { env, calls, project } = setup();
        const g = (date: Date, ...args: string[]) =>
            execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: date.toISOString(), GIT_COMMITTER_DATE: date.toISOString() } });
        const local = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m);
        g(local(4, 20, 0), 'init', '-q');
        g(local(4, 20, 0), 'commit', '-q', '--allow-empty', '-m', 'Before the chat');
        const input = { session_id: 'mn', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, local(4, 23, 30));
        await runHook('prompt', { ...input, prompt: 'Evening part of the parser' }, env, local(4, 23, 40));
        g(local(4, 23, 50), 'commit', '-q', '--allow-empty', '-m', 'Evening commit');
        await runHook('stop', input, env, local(4, 23, 55));
        await runHook('prompt', { ...input, prompt: 'After midnight on the parser' }, env, local(5, 0, 5));
        g(local(5, 0, 20), 'commit', '-q', '--allow-empty', '-m', 'Night commit');
        await runHook('stop', input, env, local(5, 0, 30));
        await runHook('end', input, env, local(5, 0, 31));
        const byDay = new Map<string, Record<string, unknown>>();
        for (const c of sessionPuts(calls)) byDay.set(String(c.body!['localDay']), c.body!);
        expect([...byDay.keys()].sort()).toEqual(['2026-12-04', '2026-12-05']);
        expect(byDay.get('2026-12-04')).toMatchObject({ titleIfNew: 'Evening part of the parser', details: { commits: ['Evening commit'] } });
        expect(byDay.get('2026-12-05')).toMatchObject({ titleIfNew: 'After midnight on the parser', details: { commits: ['Night commit'] } });
    });

    it('F8: the rebuild takes only what came before the upgrade, a whole night turn, an open chat’s earlier part, and never a timed row', async () => {
        const { env, calls, project } = setup();
        void project;
        const local = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();
        const clock = path.join(home, 'times', 'proj');
        mkdirSync(clock, { recursive: true });
        const day = (d: number) => path.join(clock, `2026-12-0${d}.jsonl`);
        const w = (file: string, lines: object[]) => appendFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
        // n: a turn across midnight (23:50 -> 00:20); o: open on this PC since 14:00 (its 10:00 turn is the clock's);
        // t: a day 0.6.0 already timed; late: after the upgrade (3 Dec 12:00).
        w(day(1), [{ at: local(1, 23, 50), sid: 'n', head: 'Night parser' }]);
        w(day(2), [
            { at: local(2, 0, 20), sid: 'n', end: true },
            { at: local(2, 10, 0), sid: 'o', head: 'Morning part' },
            { at: local(2, 10, 30), sid: 'o', end: true },
            { at: local(2, 14, 0), sid: 'o', head: 'Afternoon part' },
            { at: local(2, 14, 30), sid: 'o', end: true },
            { at: local(2, 9, 0), sid: 't', head: 'Timed' },
            { at: local(2, 9, 20), sid: 't', end: true },
        ]);
        w(day(3), [
            { at: local(3, 13, 0), sid: 'late', head: 'After the upgrade' },
            { at: local(3, 13, 30), sid: 'late', end: true },
        ]);
        const open = path.join(home, 'open');
        mkdirSync(open, { recursive: true });
        writeFileSync(path.join(open, '.v2-since'), local(3, 12, 0));
        writeFileSync(path.join(open, 'o.json'), JSON.stringify({ key: 'cc_o:rabc', sessionId: 'o', cwd: 'x', project: 'proj', startedAt: local(2, 14, 0), prompts: 1, heads: [] }));
        const serverRows: Record<string, Array<{ key: string; day: string; source: string; spans: boolean; project: string }>> = {
            cc_n: [{ key: 'cc_n', day: '2026-12-01', source: 'hook', spans: false, project: 'proj' }, { key: 'cc_nx', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' }],
            cc_o: [
                { key: 'cc_o', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' },
                { key: 'cc_o:rabc', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' },
                { key: 'cc_o:r1', day: '2026-12-01', source: 'hook', spans: false, project: 'proj' },
                { key: 'cc_o:k1', day: '2026-12-02', source: 'agent', spans: false, project: 'proj' },
                { key: 'cc_o:s9', day: '2026-12-02', source: 'hook', spans: true, project: 'proj' },
            ],
            cc_t: [{ key: 'cc_t', day: '2026-12-02', source: 'hook', spans: true, project: 'proj' }, { key: 'cc_t:r9', day: '2026-12-02', source: 'hook', spans: false, project: 'proj' }],
        };
        const real = globalThis.fetch;
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            const u = new URL(String(url));
            if (u.pathname === '/api/sessions/keys') return new Response(JSON.stringify({ success: true, data: serverRows[u.searchParams.get('prefix')!] ?? [] }), { status: 200, headers: { 'content-type': 'application/json' } });
            return real(url, init);
        });
        const config = loadHookConfig(env)!;
        const out = await rebuildOnce(apiOf(), config, env, new Date(2026, 11, 4, 9, 0), false);
        const sent = sessionPuts(calls).filter((c) => !c.body?.['retire']).map((c) => [decodeURIComponent(c.url.split('/by-key/')[1]!), c.body!['localDay'], c.body!['minutes']]);
        expect(sent).toEqual([
            ['cc_n', '2026-12-01', 10],
            ['cc_n', '2026-12-02', 20],
            ['cc_o', '2026-12-02', 30],
        ]);
        const retired = calls.filter((c) => c.body?.['retire'] === true).map((c) => decodeURIComponent(c.url.split('/by-key/')[1]!));
        // cc_nx is another chat; cc_o:rabc is the open chat's own key; cc_o:r1 is another day; cc_o:s9 has spans;
        // cc_t's day was kept. cc_o:k1 (no spans, a rebuilt day) is the one taken back.
        expect(retired).toEqual(['cc_o:k1']);
        expect(out).toContain('2026-12-02 proj: cc_t kept (already timed)');
        expect(out.at(-1)).toMatch(/3 rows on 2 days, 1 old rows taken back, 1 kept/);
    });

    it('F9: words the server cannot take never hold back the time: the row is still sent', async () => {
        const { env: base, calls, project } = setup();
        writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ url: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, allow: [{ path: `${home.replace(/\\/g, '/')}/work/`, kind: 'personal' }], brief: false }));
        const env = { ...base, KAAGA_HOOKS_FLUSH: 'inline' };
        const real = globalThis.fetch;
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            if (String(url).includes('/api/buddy/words')) return new Response(JSON.stringify({ message: 'boom' }), { status: 500, headers: { 'content-type': 'application/json' } });
            return real(url, init);
        });
        const input = { session_id: 'wb', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, t(0));
        await runHook('prompt', { ...input, prompt: 'I want to call my sister about the trip this weekend' }, env, t(1));
        await runHook('end', input, env, t(20));
        expect(lastBody(calls, 'cc_wb')).toMatchObject({ minutes: 20 });
    });

    it('F11: a past day already sent costs no git and no send; a row that was never sent is forgotten', async () => {
        const { env, calls, project } = setup();
        const local = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m);
        const g = (date: Date, ...args: string[]) =>
            execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: date.toISOString(), GIT_COMMITTER_DATE: date.toISOString() } });
        g(local(3, 9, 0), 'init', '-q');
        g(local(3, 9, 0), 'commit', '-q', '--allow-empty', '-m', 'Start');
        const input = { session_id: 'pd', cwd: project };
        await runHook('start', { ...input, source: 'startup' }, env, local(3, 10, 0));
        await runHook('prompt', { ...input, prompt: 'Yesterday work on the parser' }, env, local(3, 10, 1));
        await runHook('stop', input, env, local(3, 10, 30));
        const day3 = () => sessionPuts(calls).filter((c) => c.body?.['localDay'] === '2026-12-03').length;
        // Today's first prompt closes yesterday's last pause (up to 5 minutes): yesterday's row is sent a last time.
        await runHook('prompt', { ...input, prompt: 'Today work on the parser' }, env, local(4, 10, 0));
        await runHook('stop', input, env, local(4, 10, 5));
        const sentBefore = day3();
        expect(sentBefore).toBeGreaterThan(0);
        // A commit dated yesterday appears now: the old worker ran git for yesterday every run and sent its row again.
        g(local(3, 11, 0), 'commit', '-q', '--allow-empty', '-m', 'Late commit dated yesterday');
        // A record row of a stretch that no longer exists and was never sent.
        const syncFile = path.join(home, 'open', 'pd.sync.json');
        const rec = JSON.parse(readFileSync(syncFile, 'utf8')) as { rows: Record<string, unknown> };
        rec.rows['cc_pd:s5|2026-12-03'] = { key: 'cc_pd:s5', day: '2026-12-03', minutes: 3, hash: '' };
        writeFileSync(syncFile, JSON.stringify(rec));
        await runHook('prompt', { ...input, prompt: 'More work on the parser' }, env, local(4, 10, 10));
        await runHook('stop', input, env, local(4, 10, 20));
        expect(day3()).toBe(sentBefore);
        expect(sessionPuts(calls).some((c) => c.body?.['localDay'] === '2026-12-04')).toBe(true);
        expect(calls.some((c) => c.body?.['retire'])).toBe(false);
        expect(Object.keys((JSON.parse(readFileSync(syncFile, 'utf8')) as { rows: Record<string, unknown> }).rows)).not.toContain('cc_pd:s5|2026-12-03');
    });
});

