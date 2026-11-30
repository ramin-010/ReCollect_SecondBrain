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
    const commit = (subject: string) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', subject], { cwd: project, stdio: 'ignore' });
    return { env: { KAAGA_HOOKS_HOME: home }, calls, project, commit };
}

const t = (m: number) => new Date(Date.UTC(2026, 10, 27, 4, 30) + m * 60_000);
const puts = (calls: Call[], key = 'cc_s1') => calls.filter((c) => c.method === 'PUT' && c.url.endsWith(`/api/sessions/by-key/${encodeURIComponent(key)}`));
const openFiles = () => readdirSync(path.join(home, 'open')).filter((n) => n.endsWith('.json') && !n.includes('.flush') && !n.includes('.kind'));
const failedFiles = () => (existsSync(path.join(home, 'failed')) ? readdirSync(path.join(home, 'failed')) : []);

async function chat(env: Record<string, string>, project: string, id: string, from: number, to: number) {
    const input = { session_id: id, cwd: project, source: 'startup' };
    await runHook('start', input, env, t(from));
    for (let m = from + 2; m <= to; m += 2) await runHook('prompt', { ...input, prompt: 'Carry on with the hook fixes please' }, env, t(m));
}

describe('the hook when the server refuses or is away (ECOSYSTEM_AUDIT_PLAN)', () => {
    it('commit subjects and the branch go cut to what the server keeps (200, 120), at most 10', async () => {
        const { env, calls, project, commit } = setup(() => undefined, { git: true });
        await chat(env, project, 's1', 0, 6);
        commit(`MCP: ${'what an AI adds it can take back '.repeat(25)}`);
        for (let i = 0; i < 11; i++) commit(`Commit ${i}`);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        const body = puts(calls)[0]!.body!;
        const details = body['details'] as { branch?: string; commits: string[] };
        expect(details.commits).toHaveLength(10);
        expect(Math.max(...details.commits.map((c) => c.length))).toBeLessThanOrEqual(200);
    }, 60_000);

    it('a refused close is tried once more bare, then kept in failed/ and told once at a start', async () => {
        const { env, calls, project } = setup((c) => (c.method === 'PUT' ? { status: 400, message: 'details.commits.0: Too big: expected string to have <=500 characters' } : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        expect(puts(calls)).toHaveLength(1);
        expect(puts(calls)[0]!.body).toHaveProperty('titleIfNew');
        expect(JSON.parse(readFileSync(path.join(home, 'open', 's1.json'), 'utf8'))).toMatchObject({ refused: true, failures: 1 });

        // The next start (another chat) sweeps it: the bare row (no title, no commits); refused again: given up and kept.
        const out = await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(60));
        expect(puts(calls)).toHaveLength(2);
        expect(puts(calls)[1]!.body).not.toHaveProperty('titleIfNew');
        expect(puts(calls)[1]!.body!['details']).toEqual({});
        expect(openFiles()).toEqual(['s2.json']);
        expect(failedFiles()).toEqual(['cc_s1.json']);
        expect(out).toContain('Kaaga could not log the user’s'.replace('’', "'"));
        expect(out).toContain('Too big');
        expect(out).toContain('~/.kaaga/failed/');

        // Told once; never sent again.
        const again = await runHook('start', { session_id: 's3', cwd: project, source: 'startup' }, env, t(70));
        expect(again).not.toContain('could not log');
        expect(puts(calls)).toHaveLength(2);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/gave up closing cc_s1 after 2 tries/);
    });

    it('a refused close that the bare row fixes is logged, and nothing is kept in failed/', async () => {
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && c.body && 'titleIfNew' in c.body ? { status: 400, message: 'titleIfNew: Too big' } : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(60));
        expect(puts(calls)).toHaveLength(2);
        expect(puts(calls)[1]!.body).toMatchObject({ minutes: 8 });
        expect(openFiles()).toEqual(['s2.json']);
        expect(failedFiles()).toEqual([]);
        expect(readFileSync(path.join(home, 'hook.log'), 'utf8')).toMatch(/closed cc_s1 on try 2 \(bare/);
    });

    it('a server that is away is tried again at every start, never given up within 14 days', async () => {
        let away = true;
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && away ? 'away' : undefined));
        await chat(env, project, 's1', 0, 6);
        await runHook('end', { session_id: 's1', cwd: project }, env, t(8));
        for (let i = 0; i < 4; i++) await runHook('start', { session_id: `o${i}`, cwd: project, source: 'startup' }, env, t(60 + i * 60));
        expect(openFiles()).toContain('s1.json');
        expect(JSON.parse(readFileSync(path.join(home, 'open', 's1.json'), 'utf8')).failures).toBe(5);
        expect(failedFiles()).toEqual([]);
        // Back: the full row (title and all), with the time it had.
        away = false;
        await runHook('start', { session_id: 'back', cwd: project, source: 'startup' }, env, t(400));
        const last = puts(calls).at(-1)!.body!;
        expect(last).toMatchObject({ minutes: 8, endedAt: t(8).toISOString() });
        expect(last).toHaveProperty('titleIfNew');
        expect(openFiles()).not.toContain('s1.json');
    }, 30_000);

    it('a chat that goes on after a failed close is logged to its last stamp, not to the end the failure kept', async () => {
        let away = true;
        const { env, calls, project } = setup((c) => (c.method === 'PUT' && away ? 'away' : undefined));
        await chat(env, project, 's1', 0, 6);
        // A sweep fails (the window looked idle), and the chat goes on in the same window.
        await runHook('start', { session_id: 'other', cwd: project, source: 'startup' }, env, t(40));
        expect(JSON.parse(readFileSync(path.join(home, 'open', 's1.json'), 'utf8')).endedAt).toBe(t(6).toISOString());
        for (let m = 42; m <= 50; m += 2) await runHook('prompt', { session_id: 's1', cwd: project, prompt: 'And the next part of it' }, env, t(m));
        away = false;
        await runHook('start', { session_id: 'later', cwd: project, source: 'startup' }, env, t(120));
        const last = puts(calls).at(-1)!.body!;
        expect(last['endedAt']).toBe(t(50).toISOString());
        // 6 minutes, the 5-minute gap cap across the pause, then 8.
        expect(last['minutes']).toBe(6 + 5 + 8);
    }, 30_000);

    it('time after a logged close that kept the file for its words goes in a part of its own, not lost', async () => {
        const { env, calls, project } = setup(() => undefined);
        await chat(env, project, 's1', 0, 6);
        // What a close leaves when its words could not all be sent: the line logged, the file kept for the words.
        const file = path.join(home, 'open', 's1.json');
        writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), logged: true, endedAt: t(8).toISOString() }));
        for (let m = 40; m <= 50; m += 2) await runHook('prompt', { session_id: 's1', cwd: project, prompt: 'Next part of the work please' }, env, t(m));
        await runHook('end', { session_id: 's1', cwd: project }, env, t(52));
        const put = calls.filter((c) => c.method === 'PUT').at(-1)!;
        expect(put.url).toMatch(/cc_s1%3Ar[0-9a-z]+$/);
        expect(put.body).toMatchObject({ minutes: 12, startedAt: t(40).toISOString() });
    }, 60_000);

    it('a refused brief (a token without read) is told to the agent once a day; the time is still kept', async () => {
        const { env, project } = setup((c) => (c.url.includes('/api/brief') ? { status: 403, message: 'This token cannot read' } : undefined));
        const first = await runHook('start', { session_id: 's1', cwd: project, source: 'startup' }, env, t(0));
        expect(first).toContain('Kaaga’s brief could not load'.replace('’', "'"));
        expect(first).toContain('HTTP 403');
        const second = await runHook('start', { session_id: 's2', cwd: project, source: 'startup' }, env, t(30));
        expect(second).toBe('');
        expect(openFiles().sort()).toEqual(['s1.json', 's2.json']);
    });
});
