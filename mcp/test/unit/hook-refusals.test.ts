// ECOSYSTEM_AUDIT_PLAN (11-29): the hook against a server that refuses or is away. Over 11-27..29 one session was refused
// 32 times (a commit subject over the server's door limit), retried at every start, and its end stayed frozen while the
// chat went on for two more days; nobody was told. Here: commit subjects go cut; a refusal is tried once more bare and
// then kept on the PC and told once; a server that is away is tried again, not given up; the end is the last stamp.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runHook } from '../../src/hook.js';

type Reply = { status: number; data?: unknown; message?: string } | 'away';
interface Call {
    method: string;
    url: string;
    body: Record<string, unknown> | undefined;
}

const BRIEF = {
    now: { day: '2026-11-27', weekday: 'Fri', time: '10:00', timezone: 'Asia/Kolkata' },
    profile: null,
    goals: [],
    today: { revisions: { planned: 0, estMinutes: 0, done: 0, waiting: 0 }, focus: [] },
    next: [],
    recent: [],
    recall: { days: 7, finished: 0, weakTopics: [] },
    project: null,
    session: { key: 'cc_x' },
};

let home = '';
afterEach(() => {
    vi.unstubAllGlobals();
    if (home) rmSync(home, { recursive: true, force: true });
    home = '';
});

/** A scratch ~/.kaaga, a project folder (a git repo when asked) and a fake server answering by `reply`. */
function setup(reply: (c: Call) => Reply | undefined, opts: { git?: boolean } = {}) {
    home = mkdtempSync(path.join(os.tmpdir(), 'kaaga-refusals-'));
    const root = home.replace(/\\/g, '/');
    const project = `${root}/work/proj`;
    mkdirSync(project, { recursive: true });
    if (opts.git) {
        const g = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project, stdio: 'ignore' });
        g('init', '-q');
        g('commit', '-q', '--allow-empty', '-m', 'First');
    }
    writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ url: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, allow: [`${root}/work/`], brief: true }));
    const calls: Call[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        const c: Call = { method: init?.method ?? 'GET', url: String(url), body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined };
        calls.push(c);
        const r = reply(c) ?? (c.url.includes('/api/brief') ? { status: 200, data: BRIEF } : { status: 200, data: { session: {} } });
        if (r === 'away') throw new TypeError('fetch failed');
        const json = r.status < 300 ? { success: true, data: r.data } : { message: r.message ?? 'no', code: 'INVALID_INPUT' };
        return new Response(JSON.stringify(json), { status: r.status, headers: { 'content-type': 'application/json' } });
    });
    /** A commit, dated `at` when given (git's own format: seconds and the zone). */
    const commit = (subject: string, at?: Date) => {
        const date = at ? `${Math.floor(at.getTime() / 1000)} +0000` : null;
        const env = date ? { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : process.env;
        execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', subject], { cwd: project, stdio: 'ignore', env });
    };
    return { env: { KAAGA_HOOKS_HOME: home }, calls, project, commit };
}

const t = (m: number) => new Date(Date.UTC(2026, 10, 27, 4, 30) + m * 60_000);
const puts = (calls: Call[], key = 'cc_s1') => calls.filter((c) => c.method === 'PUT' && c.url.endsWith(`/api/sessions/by-key/${encodeURIComponent(key)}`));
const openFiles = () => readdirSync(path.join(home, 'open')).filter((n) => n.endsWith('.json') && !n.includes('.flush') && !n.includes('.kind') && !n.includes('.sync') && !n.startsWith('.'));
const failedFiles = () => (existsSync(path.join(home, 'failed')) ? readdirSync(path.join(home, 'failed')) : []);

async function chat(env: Record<string, string>, project: string, id: string, from: number, to: number) {
    const input = { session_id: id, cwd: project, source: 'startup' };
    await runHook('start', input, env, t(from));
    for (let m = from + 2; m <= to; m += 2) await runHook('prompt', { ...input, prompt: 'Carry on with the hook fixes please' }, env, t(m));
}

describe('the hook when the server refuses or is away (ECOSYSTEM_AUDIT_PLAN, TIME_TRUTH_PLAN stage 4)', () => {
    it('commit subjects and the branch go cut to what the server keeps (200, 120), at most 10', async () => {
        const { env, calls, project, commit } = setup(() => undefined, { git: true });
        // Each day's row carries that day's commits (git log on the chat's local day). The chat and its commits are on
        // the test's own clock: commits made by the real clock missed a chat that started before midnight (failed at 00:10).
        await runHook('start', { session_id: 's1', cwd: project, source: 'startup' }, env, t(0));
        await runHook('prompt', { session_id: 's1', cwd: project, prompt: 'Carry on with the hook fixes please' }, env, t(2));
        for (let i = 0; i < 11; i++) commit(`Commit ${i}`, t(4));
        // The long subject last: among the ten newest, so its cut is what is checked.
        commit(`MCP: ${'what an AI adds it can take back '.repeat(25)}`, t(5));
        await runHook('stop', { session_id: 's1', cwd: project }, env, t(8));
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        const body = puts(calls).at(-1)!.body!;
        const details = body['details'] as { branch?: string; commits: string[] };
        expect(details.commits).toHaveLength(10);
        expect(details.commits.some((c) => c.startsWith('MCP: '))).toBe(true);
        expect(Math.max(...details.commits.map((c) => c.length))).toBeLessThanOrEqual(200);
    }, 60_000);

    it('a refused row is tried once more bare, then kept in failed/ and told once at a start', async () => {
        const { env, calls, project } = setup((c) => (c.method === 'PUT' ? { status: 400, message: 'details.commits.0: Too big: expected string to have <=500 characters' } : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        expect(puts(calls)).toHaveLength(2);
        expect(puts(calls)[0]!.body).toHaveProperty('titleIfNew');
        // The next run sends the bare row (no title, no commits, no spans); refused again: given up and kept.
        expect(puts(calls)[1]!.body).not.toHaveProperty('titleIfNew');
        expect(puts(calls)[1]!.body!['spans']).toEqual([]);
        expect(failedFiles()).toEqual(['cc_s1-2026-11-27.json']);
        const out = await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(60));
        expect(out).toContain('Kaaga could not log the user’s'.replace('’', "'"));
        expect(out).toContain('Too big');
        expect(out).toContain('~/.kaaga/failed/');
        // Told once; never sent again.
        const again = await runHook('start', { session_id: 's3', cwd: project, source: 'startup' }, env, t(70));
        expect(again).not.toContain('could not log');
        expect(puts(calls)).toHaveLength(2);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/gave up sending cc_s1 \(2026-11-27\) after 2 tries/);
    });

    it('a refused row that the bare row fixes is logged, and nothing is kept in failed/', async () => {
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && c.body && 'titleIfNew' in c.body ? { status: 400, message: 'titleIfNew: Too big' } : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        expect(puts(calls).at(-1)!.body).toMatchObject({ minutes: 8 });
        expect(failedFiles()).toEqual([]);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/sent cc_s1 \(2026-11-27\) on try 2 \(bare/);
    });

    it('a server that is away is tried again at every run, never given up within 14 days; back, it gets the whole day', async () => {
        let away = true;
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && away ? 'away' : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        for (let i = 0; i < 4; i++) await runHook('start', { session_id: `o${i}`, cwd: project, source: 'startup' }, env, t(60 + i * 60));
        expect(openFiles()).toContain('s1.json');
        expect(failedFiles()).toEqual([]);
        // Back: the full row (title and all), with all its time.
        away = false;
        await runHook('start', { session_id: 'back', cwd: project, source: 'startup' }, env, t(400));
        const last = puts(calls).at(-1)!.body!;
        expect(last).toMatchObject({ minutes: 8, endedAt: t(8).toISOString() });
        expect(last).toHaveProperty('titleIfNew');
    }, 30_000);

    it('a server older than this hook (it refuses the new fields) is waited for, never given up', async () => {
        let old = true;
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && old && c.body && 'spans' in c.body ? { status: 400, message: 'Unrecognized keys: "spans", "localDay", "tz"' } : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(30));
        expect(failedFiles()).toEqual([]);
        old = false;
        await runHook('start', { session_id: 's3', cwd: project, source: 'startup' }, env, t(40));
        expect(puts(calls).at(-1)!.body).toMatchObject({ minutes: 8 });
        expect(puts(calls).at(-1)!.body).toHaveProperty('titleIfNew');
    });

    it('time after a 0.5.x close that kept the file for its words goes in a part of its own, not lost', async () => {
        const { env, calls, project } = setup(() => undefined);
        // What a 0.5.x close left when its words could not all be sent: the line logged, the file kept for the words.
        mkdirSync(path.join(home, 'open'), { recursive: true });
        writeFileSync(
            path.join(home, 'open', 's1.json'),
            JSON.stringify({ key: 'cc_s1', sessionId: 's1', cwd: project, project: 'proj', startedAt: t(0).toISOString(), stamps: [t(0).toISOString(), t(6).toISOString()], prompts: 3, heads: [], logged: true, endedAt: t(8).toISOString() })
        );
        for (let m = 40; m <= 50; m += 2) await runHook('prompt', { session_id: 's1', cwd: project, prompt: 'Next part of the work please' }, env, t(m));
        await runHook('end', { session_id: 's1', cwd: project }, env, t(52));
        const put = calls.filter((c) => c.method === 'PUT').at(-1)!;
        expect(put.url).toMatch(/cc_s1%3Ar[0-9a-z]+$/);
        expect(put.body).toMatchObject({ minutes: 12, startedAt: t(40).toISOString() });
    }, 60_000);

    it('a 0.5.x chat file (its stamps inside, a failed close) is moved to the new files and sent in full', async () => {
        const { env, calls, project } = setup(() => undefined);
        mkdirSync(path.join(home, 'open'), { recursive: true });
        const stamps = [0, 2, 4, 6, 40, 42].map((m) => t(m).toISOString());
        writeFileSync(
            path.join(home, 'open', 'old.json'),
            JSON.stringify({ key: 'cc_old', sessionId: 'old', cwd: project, project: 'proj', startedAt: stamps[0], stamps, prompts: 5, heads: [], endedAt: t(6).toISOString(), failures: 3 })
        );
        await runHook('start', { session_id: 'new', cwd: project, source: 'startup' }, env, t(60));
        const put = puts(calls, 'cc_old').at(-1)!;
        // Stamps without a kind count the old way: every gap at most 5 minutes (2+2+2+5+2).
        expect(put.body).toMatchObject({ minutes: 13, endedAt: t(42).toISOString() });
        expect(JSON.parse(readFileSync(path.join(home, 'open', 'old.json'), 'utf8')).stamps).toBeUndefined();
    });

    it('a refused brief (a token without read) is told to the agent once a day; the time is still kept', async () => {
        const { env, project } = setup((c) => (c.url.includes('/api/brief') ? { status: 403, message: 'This token cannot read' } : undefined));
        const first = await runHook('start', { session_id: 's1', cwd: project, source: 'startup' }, env, t(0));
        expect(first).toContain('Kaaga’s brief could not load'.replace('’', "'"));
        expect(first).toContain('HTTP 403');
        const second = await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(30));
        expect(second).not.toContain('could not load');
        // TIME_TRUTH_PLAN stage 1: the key is told whether or not the brief loads.
        expect(second).toContain('key cc_s2');
        expect(openFiles().sort()).toEqual(['s1.json', 's2.json']);
    });
});

describe('the start brief (TIME_TRUTH_PLAN stage 1)', () => {
    it('waits longer than the old 3 s for a slow brief, and names the key with it', async () => {
        const { env, calls, project } = setup(() => undefined);
        const real = globalThis.fetch;
        // The brief answers after 3.5 s (production took ~4.4 s on 12-04; the hook used to give up at 3 s, twice).
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            if (String(url).includes('/api/brief')) await new Promise((r) => setTimeout(r, 3500));
            return real(url, init);
        });
        const out = await runHook('start', { session_id: 's1', cwd: project, source: 'startup' }, env, t(0));
        expect(out).toContain('key cc_s1');
        expect(out).toContain('Where the user stands:');
        expect(calls.filter((c) => c.url.includes('/api/brief'))).toHaveLength(1);
    }, 30_000);

    it('a brief that never answers is asked once, and the key is still told', async () => {
        const { env, calls, project } = setup((c) => (c.url.includes('/api/brief') ? 'away' : undefined));
        const out = await runHook('start', { session_id: 's1', cwd: project, source: 'startup' }, env, t(0));
        expect(out).toContain('key cc_s1');
        expect(out).not.toContain('Where the user stands:');
        expect(calls.filter((c) => c.url.includes('/api/brief'))).toHaveLength(1);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/brief: /);
    });

    it('two workers at once: one sends, the other leaves at the lock', async () => {
        const { env, calls, project } = setup(() => undefined);
        await chat(env, project, 's1', 0, 6);
        const before = puts(calls).length;
        const { runSync, loadHookConfig } = await import('../../src/hook.js');
        const { KaagaApi } = await import('../../src/api.js');
        const api = new KaagaApi({ baseUrl: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, agentName: 'test', timeoutMs: 3000 });
        // The chat's time grew since the last send: one of the two workers sends it once.
        await runHook('prompt', { session_id: 's1', cwd: project, prompt: 'one more' }, env, t(9));
        const config = loadHookConfig(env)!;
        const ran = await Promise.all([runSync(api, config, env, t(20)), runSync(api, config, env, t(20))]);
        expect(ran.filter(Boolean)).toHaveLength(1);
        expect(puts(calls).length).toBe(before + 1);
        expect(existsSync(path.join(home, 'open', '.sync.lock'))).toBe(false);
    });
});
