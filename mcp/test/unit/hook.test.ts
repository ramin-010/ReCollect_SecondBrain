// Claude Code hooks (SYNC_SPINE_SPEC 1.4): the pure parts, and the whole flow against a fake API in
// a scratch folder (no network, no ~/.kaaga).
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeMinutes, isAllowed, projectOf, projectRoot, promptTitle, runHook } from '../../src/hook.js';

describe('the pure parts', () => {
    it('allowed folders: a prefix, any case, either slash', () => {
        expect(isAllowed('E:\\PERSONAL_PROJECTS\\second_brain', ['E:/PERSONAL_PROJECTS/'])).toBe(true);
        expect(isAllowed('e:/personal_projects', ['E:/PERSONAL_PROJECTS/'])).toBe(true);
        expect(isAllowed('E:/PERSONAL_PROJECTSX/x', ['E:/PERSONAL_PROJECTS/'])).toBe(false);
        expect(isAllowed('C:/work/job-repo', ['E:/PERSONAL_PROJECTS/'])).toBe(false);
    });

    it('active minutes: gaps between stamps, none over 5 minutes', () => {
        const at = (m: number) => new Date(Date.UTC(2026, 10, 14, 10, m)).toISOString();
        expect(activeMinutes([at(0), at(3), at(4), at(30), at(32)])).toBe(3 + 1 + 5 + 2);
        expect(activeMinutes([at(0)])).toBe(0);
    });

    it('the project is the folder name, lower case', () => {
        expect(projectOf('E:\\PERSONAL_PROJECTS\\Second_Brain\\')).toBe('second_brain');
    });

    it('a subfolder belongs to the first folder under its allow root', () => {
        const allow = ['E:/PERSONAL_PROJECTS/'];
        expect(projectOf('E:\\PERSONAL_PROJECTS\\second_brain\\backend\\src', allow)).toBe('second_brain');
        expect(projectRoot('E:\\PERSONAL_PROJECTS\\second_brain\\backend', allow)).toBe('E:/PERSONAL_PROJECTS/second_brain');
        expect(projectOf('e:/personal_projects/Upfly', allow)).toBe('upfly');
        expect(projectOf('E:/PERSONAL_PROJECTS', allow)).toBe('personal_projects');
        expect(projectOf('C:/elsewhere/tool', allow)).toBe('tool');
    });

    it('a session is named by its first real prompt: the first line, not a slash command or a one-word reply', () => {
        expect(promptTitle('Fix the hook sweep so a swept window keeps logging\nand add a test')).toBe('Fix the hook sweep so a swept window keeps logging');
        expect(promptTitle('/compact')).toBeNull();
        expect(promptTitle('go')).toBeNull();
        expect(promptTitle(42)).toBeNull();
        expect(promptTitle('x'.repeat(200))).toHaveLength(120);
    });
});

describe('the flow', () => {
    let home = '';
    afterEach(() => {
        vi.unstubAllGlobals();
        if (home) rmSync(home, { recursive: true, force: true });
    });

    function setup() {
        home = mkdtempSync(path.join(os.tmpdir(), 'kaaga-hook-'));
        writeFileSync(path.join(home, 'hooks.json'), JSON.stringify({ url: 'http://kaaga.test', token: `rcl_${'a'.repeat(43)}`, allow: ['E:/PERSONAL_PROJECTS/'], brief: true }));
        const calls: Array<{ method: string; url: string; body: unknown }> = [];
        vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
            calls.push({ method: init?.method ?? 'GET', url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
            const data = String(url).includes('/api/brief')
                ? {
                      now: { day: '2026-11-14', weekday: 'Sat', time: '10:00', timezone: 'Asia/Kolkata' },
                      profile: null,
                      goals: [],
                      today: { revisions: { planned: 0, estMinutes: 0, done: 0, waiting: 0 }, focus: [] },
                      next: [],
                      recent: [],
                      recall: { days: 7, finished: 0, weakTopics: [] },
                      project: null,
                      session: { key: 'cc_s1' },
                  }
                : { session: {} };
            return new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'content-type': 'application/json' } });
        });
        return { env: { KAAGA_HOOKS_HOME: home }, calls };
    }

    const input = (over: Record<string, unknown> = {}) => ({ session_id: 's1', cwd: 'E:/PERSONAL_PROJECTS/second_brain', source: 'startup', ...over });

    /** The last body sent for each row key (the worker sends a row again whenever its time grows). */
    const lastPuts = (calls: Array<{ method: string; url: string; body: unknown }>) => {
        const rows = new Map<string, Record<string, unknown>>();
        for (const c of calls) if (c.method === 'PUT') rows.set(decodeURIComponent(c.url.split('/by-key/')[1]!) + '|' + String((c.body as Record<string, unknown>)['localDay']), c.body as Record<string, unknown>);
        return rows;
    };

    it('a long day is logged whole, each day of it a row the server takes (1440 at most)', async () => {
        const { env, calls } = setup();
        const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 6, 0) + m * 60_000);
        await runHook('start', input(), env, t(0));
        // A turn every 20 minutes for 13 hours, each with its reply: 780 minutes of work, across this PC's midnight or not.
        for (let m = 0; m < 780; m += 20) {
            await runHook('prompt', input(), env, t(m + 1));
            await runHook('stop', input(), env, t(m + 20));
        }
        await runHook('end', input({ reason: 'prompt_input_exit' }), env, t(780));
        const rows = [...lastPuts(calls).values()];
        expect(rows.reduce((a, r) => a + (r['minutes'] as number), 0)).toBe(780);
        for (const r of rows) expect(r['minutes'] as number).toBeLessThanOrEqual(1440);
    }, 60_000);

    it('start prints the brief and opens the session; each turn is stamped; the time is sent while the chat is open, under cc_<session>', async () => {
        const { env, calls } = setup();
        const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 10, m));
        const out = await runHook('start', input(), env, t(0));
        expect(out).toContain('Kaaga (session-start hook)');
        expect(out).toContain('Session key: cc_s1');
        // EASY_SETUP_PLAN: the start asks for the server's folder rules first (kept 10 minutes), then the brief.
        expect(calls[0]!.url).toBe('http://kaaga.test/api/projects/rules');
        expect(calls[1]!.url).toContain('/api/brief?project=second_brain&key=cc_s1');
        await runHook('prompt', input(), env, t(1));
        await runHook('stop', input(), env, t(4));
        // TIME_TRUTH_PLAN stage 4: the first reply's end already sends the time so far.
        expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
        await runHook('prompt', input(), env, t(5));
        await runHook('end', input({ reason: 'prompt_input_exit' }), env, t(9));
        const puts = calls.filter((c) => c.method === 'PUT');
        const put = puts[puts.length - 1]!;
        expect(put.url).toBe('http://kaaga.test/api/sessions/by-key/cc_s1');
        expect(put.body).toMatchObject({ kindIfNew: 'build', source: 'hook', project: 'second_brain', minutes: 9, startedAt: t(0).toISOString(), endedAt: t(9).toISOString(), localDay: '2026-11-14' });
        expect((put.body as { spans: unknown[] }).spans).toHaveLength(1);
        // The chat's files stay two days (a resume goes on under the same key), then go.
        expect(readdirSync(path.join(home, 'open')).filter((n) => n.startsWith('s1.'))).toEqual(['s1.json', 's1.sync.json', 's1.time.jsonl']);
        await runHook('start', input({ session_id: 'later' }), env, new Date(Date.UTC(2026, 10, 17, 10, 0)));
        expect(readdirSync(path.join(home, 'open')).filter((n) => n.startsWith('s1.'))).toEqual([]);
    });

    it('nothing outside the allowed folders, in subagents, or with KAAGA_HOOKS=off; too small is dropped quietly', async () => {
        const { env, calls } = setup();
        expect(await runHook('start', input({ cwd: 'C:/work/job-repo' }), env)).toBe('');
        expect(await runHook('start', input({ agent_id: 'a1' }), env)).toBe('');
        expect(await runHook('start', input(), { ...env, KAAGA_HOOKS: 'off' })).toBe('');
        expect(await runHook('start', input(), { ...env, RECOLLECT_HOOKS: 'off' })).toBe('');
        expect(calls).toHaveLength(0);
        const t = new Date();
        await runHook('start', input(), env, t);
        await runHook('end', input(), env, new Date(t.getTime() + 30_000));
        expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
    });

    it('a window closed without SessionEnd: its time is already on the server, up to its last reply', async () => {
        const { env, calls } = setup();
        const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 10, m));
        await runHook('start', input({ session_id: 'old' }), env, t(0));
        await runHook('prompt', input({ session_id: 'old' }), env, t(2));
        await runHook('stop', input({ session_id: 'old' }), env, t(6));
        // No SessionEnd, no other chat: the reply's end sent it.
        const put = calls.filter((c) => c.method === 'PUT').at(-1)!;
        expect(put.url).toContain('/cc_old');
        expect(put.body).toMatchObject({ minutes: 6, endedAt: t(6).toISOString() });
        await runHook('start', input({ session_id: 'new' }), env, t(60));
        expect(JSON.parse(readFileSync(path.join(home, 'open', 'new.json'), 'utf8')).key).toBe('cc_new');
    });

    it('a chat used again after a pause goes on under its own key: one row a day, its title from the day’s first prompt', async () => {
        const { env, calls } = setup();
        const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 6, m));
        await runHook('start', input({ session_id: 'old' }), env, t(0));
        await runHook('prompt', input({ session_id: 'old', prompt: 'Build the week targets API' }), env, t(2));
        await runHook('stop', input({ session_id: 'old' }), env, t(6));
        await runHook('start', input({ session_id: 'new' }), env, t(60));
        await runHook('prompt', input({ session_id: 'old', prompt: 'Now wire the targets into Home' }), env, t(63));
        await runHook('stop', input({ session_id: 'old' }), env, t(65));
        await runHook('end', input({ session_id: 'old' }), env, t(65));
        const rows = lastPuts(calls);
        expect([...rows.keys()]).toEqual(['cc_old|2026-11-14']);
        expect(rows.get('cc_old|2026-11-14')).toMatchObject({ minutes: 6 + 5 + 2, titleIfNew: 'Build the week targets API' });
    });

    it('the start hook names the project of a subfolder and tells the model how to keep its next step', async () => {
        const { env, calls } = setup();
        const out = await runHook('start', input({ cwd: 'E:/PERSONAL_PROJECTS/second_brain/backend' }), env, new Date(Date.UTC(2026, 10, 14, 10, 0)));
        expect(calls.find((c) => c.url.includes('/api/brief'))!.url).toContain('project=second_brain');
        expect(out).toContain('project "second_brain"');
        expect(out).toContain('nextStep');
    });
});
