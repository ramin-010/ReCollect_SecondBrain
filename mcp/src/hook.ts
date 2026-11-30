// Claude Code hooks for Kaaga (SYNC_SPINE_SPEC 1.4): coding sessions log themselves, and a
// session in an allowed folder starts knowing where the user stands. No model has to remember anything.
//
//   node <mcp>/dist/hook.js start    SessionStart       sweep stale sessions; open this one; print the brief
//   node <mcp>/dist/hook.js prompt   UserPromptSubmit   one timestamp (active minutes); in a "full" folder his
//                                                      words go to the session's words file; the buddy's note
//                                                      is printed once (no network)
//   node <mcp>/dist/hook.js stop     Stop               one timestamp; the agent's reply's start joins his last
//                                                      words; when a piece is due, a detached `flush` sends it
//   node <mcp>/dist/hook.js end      SessionEnd         flush, then close: PUT /api/sessions/by-key/cc_<session>
//   node <mcp>/dist/hook.js flush <session>             POST /api/buddy/words, then GET /api/buddy/note
//
// Config: ~/.kaaga/hooks.json { url, token, allow, brief: true }; the token needs only read +
// sessions:write. `allow` entries are a folder (today's meaning: logged, briefed, words not read) or
// { path, mode: "full" | "light" | "off", brief } (BUDDY_MEMORY_PLAN §3.1): the longest matching path
// wins, "*" matches any folder; full = his typed words are read for his buddy; brief: false = the
// session is logged (and read) but never shown his brief, portrait or the buddy's notes (a work folder).
// PERSONAL_OFFICE_PLAN (11-23): a rule may say what the folder is, `kind: "personal" | "study" | "work"`, which gives
// its defaults (work: light, no brief, the nudge, no commit subjects; personal and study: full, brief); the knobs above
// still override, and `brief: false` without a kind still means work. The session tells the server the kind as a first
// guess for a folder it has never seen (`projectKind`); the app's choice (Settings › Tracking) wins after that.
// Open sessions: ~/.kaaga/open/<session>.json (+ .words.jsonl, .flush.json). Folders no entry
// allows, subagents (their input has agent_id) and KAAGA_HOOKS=off do nothing. Never blocks Claude
// Code: every call has a 3 s limit, every failure is one line in ~/.kaaga/hook.log, and the exit
// code is always 0. The transcript is never read (its format is internal): his words come from the
// prompt hook's own input, the reply from the Stop hook's last_assistant_message.
// Stage 4 (ECOSYSTEM_V2_PLAN §4.11, §4.15): a server that says `capture: 2` (in the brief or in a words
// answer; kept in ~/.kaaga/server.json) gets every message with its own number in the session, sent
// at each prompt by a detached flush, the last message already read coming along as context with the end
// of the agent's reply; it answers how far it has read, so a lost answer loses and doubles nothing. While
// the person's AI is paused it answers 503 AI_PAUSED and the words wait on the PC; words a failed close
// left are sent at the next start; nothing older than 14 days is sent. While one of the buddy's questions
// is open in the session, a reply under 3 words is read too. An older server gets exactly today's pieces.
// EASY_SETUP_PLAN (11-23): `npx kaaga-setup` signs the PC in and writes ~/.kaaga/config.json { url, token };
// with no `allow` list (hooks.json) the folder rules are the server's (./folders.ts): what a folder is and what is
// logged there, a new folder asking once (the start hook tells the agent to ask, set_folder saves the answer; until
// then its time waits on the PC and nothing is read). hooks.json's `allow` list stays an override for power users (the
// server's word still decides a folder it knows; the stricter of the two decides what is read). A chat can say what it
// is (open/<session>.kind.jsonl: set_chat, or a typed /study, /build, /work; a part saying personal is building): its time is split where it changed,
// each part sent with what it is and who said so; their own word that a chat in a work folder is theirs reads its
// words from then on (an agent's guess never reads more).
// Test knobs: KAAGA_HOOKS_HOME (instead of ~/.kaaga), KAAGA_HOOKS_CONFIG,
// KAAGA_HOOKS_MIN_MINUTES (default 2), KAAGA_HOOKS_MIN_PROMPTS (default 2),
// KAAGA_HOOKS_FLUSH=inline (the stop hook flushes in its own process: tests).
// KAAGA_REBRAND_PLAN D7 (11-26): each knob may still be given by its older RECOLLECT_* name, and a PC that hasn't run
// `npx kaaga-setup` since the rename keeps its files in ~/.recollect (./config.js: kaagaHome).
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ApiError, KaagaApi } from './api.js';
import { LIMITS } from './limits.js';
import { envOf, kaagaHome } from './config.js';
import { addPart, folderOf, partAt, projectFolder, readParts, readRules, refreshRules, slashKind, workFolderAbove, type ChatPart, type RulesCache } from './folders.js';
import { briefText, type Brief } from './tools/record.js';

export type FolderMode = 'full' | 'light' | 'off';
/** PERSONAL_OFFICE_PLAN: what a folder is (its time counts as progress unless it is work). */
export type FolderKind = 'personal' | 'study' | 'work';
/** A folder (logged, briefed, words not read) or a rule. */
/**
 * `nudge` (B10): each prompt reminds the agent, with the clock, to save quietly what the user would want
 * later (a work folder: nothing else leaves the PC). `commits: false`: the session goes without its
 * branch and commit subjects (office repos: company text).
 */
export type AllowEntry = string | { path: string; kind?: FolderKind; mode?: FolderMode; brief?: boolean; nudge?: boolean; commits?: boolean };

export interface HookConfig {
    url: string;
    token: string;
    /** The PC's own folder rules (hooks.json); empty = the server's rules (EASY_SETUP_PLAN). */
    allow: AllowEntry[];
    brief: boolean;
}

/** What the hooks do in a folder. */
export interface FolderRule {
    path: string;
    /** PERSONAL_OFFICE_PLAN: personal, study or work (a rule without one: work when `brief: false`, else personal). */
    kind: FolderKind;
    mode: FolderMode;
    brief: boolean;
    /** B10: the per-prompt reminder to save (with the clock). */
    nudge: boolean;
    /** The branch and commit subjects go with the session (default true). */
    commits: boolean;
}

/** One Claude Code session while it is open (a file per session). */
export interface OpenSession {
    key: string;
    sessionId: string;
    cwd: string;
    project: string;
    startedAt: string;
    stamps: string[];
    prompts: number;
    /** Git repos at the start: the project folder's and its direct child repos, with their HEAD. */
    heads: Array<{ repo: string; head: string }>;
    /** The first real prompt (first line, ≤ 120): the title when there is no commit. */
    firstPrompt?: string;
    /** The session's own title, when the user gave it one (`session_title`). */
    sessionTitle?: string;
    /** Set when closing failed (the backend was down): the next sweep sends it. The end is never this alone: the
     *  last stamp wins when it is later (a chat that went on after a failed close kept three days behind a frozen end). */
    endedAt?: string;
    /** ECOSYSTEM_AUDIT_PLAN rule 2: how many closes failed, and when the last did. */
    failures?: number;
    failedAt?: string;
    /** The server refused the payload (a 4xx): the next close sends the bare row; a refused bare row is given up. */
    refused?: boolean;
    /** The buddy's notes already shown in this session (each is shown once). */
    notesShown?: string[];
    /** Stage 4: the buddy's open questions in this session's brief (a short reply is read while one is open). */
    asks?: Array<{ id: string; until: string }>;
    /** Stage 4: the session line is logged; only its words still wait to be sent (the next start sends them). */
    logged?: boolean;
    /** EASY_SETUP_PLAN: a new folder nobody has answered for yet: the session waits on this PC (14 days at most). */
    pending?: boolean;
}

/** One line of a session's words file: his words, or the agent's reply to them (its start, and its end when longer). */
type WordsLine = { at: string; text: string } | { at: string; reply: string; tail?: string };
/** What the flush has sent of a session's words file (`read`: how far the server has read, by message number). */
interface FlushState {
    sent: number;
    seq: number;
    read?: number;
}

/** A note from the buddy for his chats (GET /api/buddy/note), kept in ~/.kaaga/note.json. */
export interface BuddyNote {
    id: string;
    text: string;
    day: string;
}

const FIRST_PROMPT_MAX = 120;

type Env = Record<string, string | undefined>;

const GAP_MAX_MS = 5 * 60_000;
const STALE_MS = 30 * 60_000;
const NET_TIMEOUT_MS = 3000;
/** The most minutes an older server (before `capture: 2`) took for one session; today's backend MINUTES_MAX is 1440. */
export const SESSION_MINUTES_MAX = 600;
/** Stage 4: a server that speaks the second protocol takes a whole day. */
export const SESSION_MINUTES_DAY = 1440;
/** Words wait on the PC at most this long (a paused AI, a failed close). */
export const HOLD_MS = 14 * 86_400_000;
/** The protocol of message numbers. */
export const CAPTURE_V2 = 2;
/** A piece of words is sent when this much is waiting, or when its first words are this old. */
export const FLUSH_CHARS = 2000;
export const FLUSH_AGE_MS = 30 * 60_000;
const WORDS_PER_POST = 50;
const TEXT_MAX = 4000;
const REPLY_MAX = 300;
const LOCK_STALE_MS = 2 * 60_000;
/** A note older than this is not shown mid-session. */
const NOTE_FRESH_MS = 24 * 3600_000;

export const hooksHome = (env: Env = process.env): string => kaagaHome(env);
export const configPath = (env: Env = process.env): string => envOf('KAAGA_HOOKS_CONFIG', env) || path.join(hooksHome(env), 'hooks.json');
/** EASY_SETUP_PLAN: what `npx kaaga-setup` writes: { url, token } (the MCP server reads it too). */
export const userConfigPath = (env: Env = process.env): string => path.join(hooksHome(env), 'config.json');

/** "E:\\A\\b" → "e:/a/b/": compared case-insensitively, as Windows paths are. */
export const normalizePath = (p: string): string => `${p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`;

const KINDS: readonly FolderKind[] = ['personal', 'study', 'work'];
const safeName = (project: string) => project.toLowerCase().replace(/[^a-z0-9._-]+/g, '_').slice(0, 80) || 'home';

const ruleOf = (e: AllowEntry): FolderRule | null => {
    if (typeof e === 'string') return e.trim() ? { path: e, kind: 'personal', mode: 'light', brief: true, nudge: false, commits: true } : null;
    if (!e || typeof e.path !== 'string' || !e.path.trim()) return null;
    const named = e.kind !== undefined && KINDS.includes(e.kind);
    const kind: FolderKind = named ? e.kind! : e.brief === false ? 'work' : 'personal';
    const work = kind === 'work';
    // A named kind gives the defaults; a rule without one keeps the old ones (light, brief, no nudge, commits).
    const mode: FolderMode = e.mode === 'full' || e.mode === 'off' || e.mode === 'light' ? e.mode : named && !work ? 'full' : 'light';
    return {
        path: e.path,
        kind,
        mode,
        brief: e.brief !== undefined ? e.brief !== false : !work,
        nudge: e.nudge !== undefined ? e.nudge === true : named && work,
        commits: e.commits !== undefined ? e.commits !== false : !work,
    };
};

/** The rule for a folder: the longest matching entry ("*" matches any folder, last); null = none. */
export function folderRule(cwd: string, allow: readonly AllowEntry[]): FolderRule | null {
    const c = normalizePath(cwd);
    let best: { rule: FolderRule; len: number } | null = null;
    for (const e of allow) {
        const rule = ruleOf(e);
        if (!rule) continue;
        const len = rule.path.trim() === '*' ? 0 : c.startsWith(normalizePath(rule.path)) ? normalizePath(rule.path).length : -1;
        if (len >= 0 && (!best || len > best.len)) best = { rule, len };
    }
    return best?.rule ?? null;
}

/** The hooks act in this folder (a matching entry that is not "off"). */
export function isAllowed(cwd: string, allow: readonly AllowEntry[]): boolean {
    const rule = folderRule(cwd, allow);
    return !!rule && rule.mode !== 'off';
}

/** The folders the entries name (not "*"): the roots a project folder is found under. */
export const allowRoots = (allow: readonly AllowEntry[]): string[] =>
    allow.map(ruleOf).filter((r): r is FolderRule => !!r && r.path.trim() !== '*').map((r) => r.path);

const lineCount = (text: string) => text.split(/\r?\n/).length;

/**
 * His typed prompt as his buddy gets it, or null when it isn't worth reading: a slash command, a
 * reply under 3 words ("yes", "go on"). Pasted blocks and code become a marker with their size; the
 * IDE's attachments go; at most 4,000 characters (the start and the end of a long one).
 */
export function promptWords(prompt: unknown, opts: { short?: boolean } = {}): string | null {
    if (typeof prompt !== 'string') return null;
    let t = prompt
        .replace(/<(system-reminder|ide_selection|ide_opened_file|ide_diagnostics|command-[a-z-]+|local-command-[a-z-]+)\b[^>]*>[\s\S]*?<\/\1>/g, ' ')
        .replace(/<pasted_content\b[^>]*>([\s\S]*?)<\/pasted_content[^>]*>/g, (_m, body: string) => ` [pasted text, ${lineCount(body.trim())} lines] `)
        .replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_m, body: string) => ` [code, ${lineCount(body.trimEnd())} lines] `)
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ *\n */g, '\n')
        .trim();
    if (!t || t.startsWith('/')) return null;
    // A short reply ("yes", "did it") is read only while one of the buddy's questions is open (stage 4).
    if ((t.match(/[\p{L}\p{N}]+/gu) ?? []).length < (opts.short ? 1 : 3)) return null;
    if (t.length > TEXT_MAX) t = `${t.slice(0, 3000)} […] ${t.slice(-800)}`;
    return t;
}

/** Active minutes: the gaps between consecutive timestamps, none counted above 5 minutes. */
export function activeMinutes(stamps: readonly string[]): number {
    const t = stamps.map((s) => Date.parse(s)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    let ms = 0;
    for (let i = 1; i < t.length; i++) ms += Math.min(t[i]! - t[i - 1]!, GAP_MAX_MS);
    return Math.round(ms / 60_000);
}

/** Too small to be worth a line: under 2 active minutes, or fewer than 2 prompts. */
export function worthLogging(session: Pick<OpenSession, 'prompts'>, minutes: number, env: Env = process.env): boolean {
    const minMinutes = Number(envOf('KAAGA_HOOKS_MIN_MINUTES', env) ?? 2);
    const minPrompts = Number(envOf('KAAGA_HOOKS_MIN_PROMPTS', env) ?? 2);
    return minutes >= minMinutes && session.prompts >= minPrompts;
}

/**
 * The project folder of a working folder: the first folder under the allow root it is in
 * (`D:/code/app/backend` → `D:/code/app` under the root `D:/code/`); the folder
 * itself when it is a root, or under no root.
 */
export function projectRoot(cwd: string, allow: readonly AllowEntry[] = []): string {
    const orig = cwd.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
    const c = normalizePath(orig);
    const root = allowRoots(allow)
        .filter((a) => a.trim())
        .map(normalizePath)
        .filter((a) => c.startsWith(a))
        .sort((a, b) => b.length - a.length)[0];
    if (!root || c === root) return orig;
    const first = orig.slice(root.length).split('/')[0];
    return first ? `${orig.slice(0, root.length)}${first}` : orig;
}

/** The project of a folder: its project folder's name, lower case (the API finds or makes it). */
export const projectOf = (cwd: string, allow: readonly AllowEntry[] = []): string => path.basename(projectRoot(cwd, allow)).toLowerCase() || 'home';

/** A prompt worth naming a session by: its first line, not a slash command, not "go" or "yes". */
export function promptTitle(prompt: unknown): string | null {
    if (typeof prompt !== 'string') return null;
    const line = prompt.trim().split(/\r?\n/)[0]?.trim() ?? '';
    if (line.length < 12 || line.startsWith('/')) return null;
    return line.length > FIRST_PROMPT_MAX ? `${line.slice(0, FIRST_PROMPT_MAX - 1)}…` : line;
}

function log(env: Env, text: string): void {
    try {
        mkdirSync(hooksHome(env), { recursive: true });
        appendFileSync(path.join(hooksHome(env), 'hook.log'), `${new Date().toISOString()} ${text}\n`);
    } catch {
        // Nowhere to write: stay silent.
    }
}

function git(cwd: string, args: string[]): string | null {
    try {
        const out = execFileSync('git', args, { cwd, timeout: 2000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
        return out.trim() || null;
    } catch {
        return null;
    }
}

/** The cwd's repo and the repos directly inside it (a workspace of several repos), at most 6. */
function reposOf(cwd: string): string[] {
    const repos = existsSync(path.join(cwd, '.git')) ? [cwd] : [];
    try {
        for (const name of readdirSync(cwd)) {
            if (repos.length >= 6) break;
            const dir = path.join(cwd, name);
            if (existsSync(path.join(dir, '.git')) && statSync(dir).isDirectory()) repos.push(dir);
        }
    } catch {
        // An unreadable folder has no repos for us.
    }
    return repos;
}

function commitsSince(heads: OpenSession['heads']): { branch: string | null; commits: string[] } {
    const commits: string[] = [];
    let branch: string | null = null;
    for (const { repo, head } of heads) {
        branch ??= git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])?.slice(0, LIMITS.branch) ?? null;
        const log = git(repo, ['log', '--format=%s', '-n', '10', `${head}..HEAD`]);
        // Cut to what the server keeps: a subject over its door's limit refused the whole session (11-27..29).
        if (log) commits.push(...log.split('\n').filter(Boolean).map((s) => s.slice(0, LIMITS.commit)));
    }
    return { branch, commits: commits.slice(0, LIMITS.commitsKept) };
}

function readJson<T>(file: string): T | null {
    try {
        return JSON.parse(readFileSync(file, 'utf8')) as T;
    } catch {
        return null;
    }
}

/**
 * The hooks' settings: hooks.json (the older setup: url, token, its folder rules), else or beside it config.json (the
 * easy setup's url and token). hooks.json's url and token win when it has them; its rules always apply.
 */
export function loadHookConfig(env: Env = process.env): HookConfig | null {
    const c = readJson<Partial<HookConfig>>(configPath(env));
    const u = readJson<{ url?: string; token?: string }>(userConfigPath(env));
    const url = c?.url || u?.url;
    const token = c?.token || u?.token;
    if (!token || !url) return null;
    return { url, token, allow: Array.isArray(c?.allow) ? c.allow : [], brief: c?.brief !== false };
}

// ─── The folder's rule, with the server's word (EASY_SETUP_PLAN) ─────────

/** A folder's rule as this PC follows it. */
export interface ResolvedRule extends FolderRule {
    /** The folder's key (the server's Project.key), its own spelling, and its project folder on this PC. */
    key: string;
    name: string;
    root: string;
    /** A new folder nobody has answered for (the account asks): nothing read, no brief, its time waits on this PC. */
    ask: boolean;
    /** Its words and work lines are office work (the stricter of the PC's rule and the server's word). */
    office: boolean;
    /** What the server is told a folder it has never seen is (the PC's rule, or the account's default). */
    hint?: FolderKind;
    /** What is logged there is the folder's own choice (a chat's word never reads more than that). */
    trackingSet: boolean;
}

const STRICT: Record<FolderMode, number> = { off: 0, light: 1, full: 2 };
const stricter = (a: FolderMode, b: FolderMode): FolderMode => (STRICT[a] <= STRICT[b] ? a : b);
const kindDefaults = (kind: FolderKind, mode?: FolderMode): Omit<FolderRule, 'path'> => ({
    kind,
    mode: mode ?? (kind === 'work' ? 'light' : 'full'),
    brief: kind !== 'work',
    nudge: kind === 'work',
    commits: kind !== 'work',
});

/**
 * The rule for a working folder. With hooks.json's `allow` list: that list (a folder none names is not heard), and the
 * server's word on a folder it knows (its kind; the stricter of the two marks office and decides what is read). Without
 * one (the easy setup): the server's rule for the folder; a folder it has never seen (or nobody decided) follows the
 * account's default (ask, a kind, off). No rules on the PC yet (offline at the first start): it asks. An older server
 * without rules and no list: nothing is heard (as before).
 */
export function resolveRule(cwd: string, config: HookConfig, rules: RulesCache | null, home?: string): ResolvedRule | null {
    if (config.allow.length > 0) {
        const local = folderRule(cwd, config.allow);
        if (!local) return null;
        const root = projectRoot(cwd, config.allow);
        const key = projectOf(cwd, config.allow);
        const name = path.basename(root) || key;
        const server = rules && !rules.unsupported ? rules.folders[key] : undefined;
        const base = { key, name, root, ask: false, hint: local.kind };
        if (!server?.decided) return { ...local, ...base, office: local.kind === 'work', trackingSet: false };
        const office = local.kind === 'work' || server.kind === 'work';
        return {
            ...local,
            ...base,
            kind: server.kind,
            mode: stricter(local.mode, server.tracking),
            brief: local.brief && !office,
            nudge: local.nudge || office,
            commits: local.commits && !office,
            office,
            trackingSet: server.trackingSet === true,
        };
    }
    if (rules?.unsupported) return null;
    const root = projectFolder(cwd, home);
    const own = folderOf(cwd, home);
    // A project nobody decided on its own, inside a work folder, is part of that folder (workFolderAbove).
    const { key, name } = rules?.folders[own.key]?.decided ? own : (workFolderAbove(root, rules, home) ?? own);
    const server = rules?.folders[key];
    const base = { path: root, key, name, root };
    if (server?.decided) return { ...base, ...kindDefaults(server.kind, server.tracking), ask: false, office: server.kind === 'work', trackingSet: server.trackingSet === true };
    const fallback = rules?.newFolders ?? 'ask';
    if (fallback === 'off') return { ...base, ...kindDefaults('personal', 'off'), ask: false, office: false, trackingSet: false };
    if (fallback !== 'ask') return { ...base, ...kindDefaults(fallback), ask: false, office: fallback === 'work', hint: fallback, trackingSet: false };
    return { ...base, kind: 'personal', mode: 'light', brief: false, nudge: false, commits: false, ask: true, office: false, trackingSet: false };
}

/**
 * What is read in a chat now: its folder's rule, unless the chat says what it is. A chat marked work reads no words
 * (unless it is a work folder that reads everything by its own choice); their own word that a chat in a work folder is
 * theirs (study, personal) reads it in full, unless the folder's own choice says less. An agent's guess never reads more.
 */
export function chatMode(rule: ResolvedRule, part: ChatPart | null): FolderMode {
    if (!part || rule.mode === 'off' || rule.ask) return rule.mode;
    if (part.kind === 'work') return rule.kind === 'work' ? rule.mode : stricter(rule.mode, 'light');
    if (part.by === 'chat' && rule.office && !rule.trackingSet) return 'full';
    return rule.mode;
}

/** Whose a chat's words are now: office (its folder's), unless the chat says what it is (work: office; their own word: theirs). */
export const chatOffice = (rule: Pick<ResolvedRule, 'office'>, part: ChatPart | null): boolean => (part ? part.kind === 'work' || (part.by === 'agent' && rule.office) : rule.office);

/** The server speaks the easy setup (its folder rules answered): the new fields go with the session and the words. */
const speaksSetup = (rules: RulesCache | null): boolean => !!rules && !rules.unsupported;

/** The rules as a hook may read them: from the PC (a prompt never waits for the network). */
export const rulesOnPc = (config: Pick<HookConfig, 'url'>, env: Env = process.env): RulesCache | null => readRules(config.url, env);

// ─── A chat split where it changed (EASY_SETUP_PLAN §7) ───────────────

/** One part of a session: from, to, its active minutes, and what it is when someone said so (null: its folder's). */
export interface SessionPart {
    from: string;
    to: string;
    minutes: number;
    part: ChatPart | null;
}

const RANK: Record<ChatPart['by'], number> = { agent: 1, chat: 2 };

/** The next midnight after a moment, on this computer's clock (the user's day). */
const nextMidnight = (t: number): number => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

/**
 * A session's time split by what the chat was: each change starts a part (one from the chat's start, or before it,
 * says what it was from the beginning); two parts in a row that are the same thing are one (the stronger word kept).
 * Each gap between stamps (at most 5 minutes) counts for the part its end falls in (a gap that ends at the change, the
 * prompt that made it, is the part before).
 */
export function splitSession(stamps: readonly string[], startedAt: string, end: string, parts: readonly ChatPart[], folderKind: FolderKind): SessionPart[] {
    const start = Date.parse(startedAt);
    const marks = parts
        .map((p) => ({ part: p, t: Math.max(start, Date.parse(p.at)) }))
        .filter((m) => Number.isFinite(m.t))
        .sort((a, b) => a.t - b.t);
    const bounds: Array<{ t: number; part: ChatPart | null }> = [{ t: start, part: null }];
    for (const m of marks) {
        const last = bounds[bounds.length - 1]!;
        const lastKind = last.part?.kind ?? folderKind;
        if (m.t <= last.t) last.part = m.part;
        else if (m.part.kind === lastKind) {
            // The same thing again: one part, the stronger word (their own over the agent's) kept.
            if (!last.part || RANK[m.part.by] > RANK[last.part.by]) last.part = { ...m.part, at: new Date(last.t).toISOString() };
        } else bounds.push({ t: m.t, part: m.part });
    }
    // A chat that runs past midnight is cut there too (11-26: a day's time belongs to that day, not the day it began).
    const endT = Date.parse(end);
    for (let i = 0; i < bounds.length; i++) {
        const stop = i + 1 < bounds.length ? bounds[i + 1]!.t : endT;
        const midnight = nextMidnight(bounds[i]!.t);
        if (midnight < stop) bounds.splice(i + 1, 0, { t: midnight, part: bounds[i]!.part });
    }
    const t = [...stamps, end].map((x) => Date.parse(x)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    const ms = bounds.map(() => 0);
    for (let i = 1; i < t.length; i++) {
        let seg = 0;
        for (let j = 1; j < bounds.length; j++) if (bounds[j]!.t < t[i]!) seg = j;
        ms[seg]! += Math.min(t[i]! - t[i - 1]!, GAP_MAX_MS);
    }
    return bounds.map((b, i) => ({
        from: new Date(b.t).toISOString(),
        to: i + 1 < bounds.length ? new Date(bounds[i + 1]!.t).toISOString() : end,
        minutes: Math.round(ms[i]! / 60_000),
        part: b.part,
    }));
}

// ─── A new folder asks once ──────────────────────────────────────────

const askedFile = (key: string, env: Env) => path.join(hooksHome(env), 'asked', `${safeName(key)}.txt`);
/** The folder's question was put today (in any chat here): not again until tomorrow. */
function askedToday(key: string, env: Env, now: Date): boolean {
    try {
        return readFileSync(askedFile(key, env), 'utf8').trim() === localDay(now);
    } catch {
        return false;
    }
}
function markAsked(key: string, env: Env, now: Date): void {
    try {
        mkdirSync(path.dirname(askedFile(key, env)), { recursive: true });
        writeFileSync(askedFile(key, env), localDay(now));
    } catch {
        // It may ask once more.
    }
}

/** The start hook's line in a new folder: the agent asks the one question, set_folder keeps the answer. */
export const askText = (name: string): string =>
    `Kaaga (session-start hook): this folder, "${name}", is new to Kaaga, so nothing from this chat is read; only its time is kept on this PC until the user says what the folder is. ` +
    'Early in this chat, at a natural point, ask them once in one short line: is this folder for building something of their own, for learning, or for their job, or should Kaaga ignore it? ' +
    'Then call set_folder with their answer (it holds for every chat in this folder). If they don’t want to say, drop it.';

// ─── The day's clock (B10, BUDDY_MEMORY_PLAN §12.4) ───────────────────────────
// ~/.kaaga/times/<project>/<YYYY-MM-DD>.jsonl, by the PC's local day: a line per prompt
// { at, sid, head } (head: its first 60 characters, so a time can be matched to its turn after a
// compaction) and per reply's end { at, sid, end: true }. Local only: no code path sends it. log_work
// reads it for the turn times; <day>.logged marks a day logged; <day>.asked-evening and
// <day>.asked-morning keep the reminders to log to once a day.

export interface ClockLine {
    at: string;
    sid: string;
    head?: string;
    end?: true;
}

const CLOCK_KEEP_DAYS = 14;
/** Stamps no further apart than this are one stretch of work. */
const SPAN_GAP_MS = 30 * 60_000;
/** The evening reminder to log: after 17:30 local, with an hour of work today. */
const EVENING_AT_MIN = 17 * 60 + 30;
const EVENING_WORK_MIN = 60;
/** The next morning's reminder: the last day with work, within 3 days, with half an hour of it. */
const MORNING_DAYS = 3;
const MORNING_WORK_MIN = 30;
const HEAD_MAX = 60;

const pad2 = (n: number) => String(n).padStart(2, '0');
/** The PC's local day of a moment (YYYY-MM-DD). */
export const localDay = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** The PC's local time (HH:mm). */
export const localTime = (d: Date): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
/** "Mon 16 Nov" (the PC's zone). */
export const dayLabel = (d: Date): string => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const clockDir = (project: string, env: Env = process.env): string => path.join(hooksHome(env), 'times', safeName(project));
export const clockFile = (project: string, day: string, env: Env = process.env): string => path.join(clockDir(project, env), `${day}.jsonl`);
type Mark = 'logged' | 'asked-evening' | 'asked-morning';
const markFile = (project: string, day: string, what: Mark, env: Env) => path.join(clockDir(project, env), `${day}.${what}`);
const hasMark = (project: string, day: string, what: Mark, env: Env) => existsSync(markFile(project, day, what, env));
function setMark(project: string, day: string, what: Mark, env: Env): void {
    mkdirSync(clockDir(project, env), { recursive: true });
    writeFileSync(markFile(project, day, what, env), new Date().toISOString());
}
/** log_work marks a day logged (the reminders to log stop for it). */
export const markLogged = (project: string, day: string, env: Env = process.env): void => setMark(project, day, 'logged', env);
export const isLogged = (project: string, day: string, env: Env = process.env): boolean => hasMark(project, day, 'logged', env);

function appendClock(project: string, day: string, line: ClockLine, env: Env): void {
    mkdirSync(clockDir(project, env), { recursive: true });
    appendFileSync(clockFile(project, day, env), `${JSON.stringify(line)}\n`);
}

export function readClock(project: string, day: string, env: Env = process.env): ClockLine[] {
    let text = '';
    try {
        text = readFileSync(clockFile(project, day, env), 'utf8');
    } catch {
        return [];
    }
    return text.split('\n').flatMap((l) => {
        if (!l.trim()) return [];
        try {
            const v = JSON.parse(l) as ClockLine;
            return typeof v.at === 'string' && Number.isFinite(Date.parse(v.at)) ? [v] : [];
        } catch {
            return [];
        }
    });
}

/** A prompt's first words for the clock: the first real line, tags and pasted blocks left out. */
export function promptHead(prompt: unknown): string | undefined {
    if (typeof prompt !== 'string') return undefined;
    const t = prompt
        .replace(/<(system-reminder|ide_selection|ide_opened_file|ide_diagnostics|command-[a-z-]+|local-command-[a-z-]+|pasted_content)\b[^>]*>[\s\S]*?<\/\1[^>]*>/g, ' ')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0);
    if (!t) return undefined;
    return t.length > HEAD_MAX ? `${t.slice(0, HEAD_MAX - 1)}…` : t;
}

/**
 * The day's stretches of work: each turn runs from his prompt to the agent's last stop (however long
 * the agent worked), and turns no more than 30 minutes apart form one stretch.
 */
export function clockSpans(lines: readonly ClockLine[]): Array<{ from: Date; to: Date; minutes: number }> {
    const turns = clockTurns(lines)
        .map((t) => ({ from: t.at.getTime(), to: (t.end ?? t.at).getTime() }))
        .sort((a, b) => a.from - b.from);
    const spans: Array<{ from: number; to: number }> = [];
    for (const t of turns) {
        const last = spans[spans.length - 1];
        if (last && t.from - last.to <= SPAN_GAP_MS) last.to = Math.max(last.to, t.to);
        else spans.push({ ...t });
    }
    return spans.map((s) => ({ from: new Date(s.from), to: new Date(s.to), minutes: Math.round((s.to - s.from) / 60_000) }));
}

const workMinutes = (lines: readonly ClockLine[]) => clockSpans(lines).reduce((a, s) => a + s.minutes, 0);
const hoursText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

/** The day's turns: when he wrote, its first words, and when the agent last stopped before his next prompt in that chat. */
export function clockTurns(lines: readonly ClockLine[]): Array<{ at: Date; head?: string; end?: Date }> {
    const sorted = [...lines].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const turns: Array<{ at: Date; head?: string; end?: Date }> = [];
    const open = new Map<string, number>();
    for (const l of sorted) {
        if (l.end) {
            const i = open.get(l.sid);
            if (i !== undefined) turns[i]!.end = new Date(l.at);
        } else {
            open.set(l.sid, turns.length);
            turns.push({ at: new Date(l.at), ...(l.head ? { head: l.head } : {}) });
        }
    }
    return turns;
}

/** The day's clock as log_work answers it (the PC's time). */
export function clockText(project: string, day: string, lines: readonly ClockLine[]): string {
    const turns = clockTurns(lines);
    const shown = turns.slice(-60);
    const spans = clockSpans(lines);
    return [
        `${project}, ${dayLabel(new Date(`${day}T12:00:00`))} (the hook's clock, this PC's time; each turn: when they wrote → when the reply ended):`,
        ...(turns.length > shown.length ? [`(${turns.length - shown.length} earlier turns left out)`] : []),
        ...shown.map((t) => `${localTime(t.at)}${t.head ? ` "${t.head}"` : ''}${t.end ? ` → ${localTime(t.end)}` : ''}`),
        spans.length ? `Worked ${spans.map((s) => `${localTime(s.from)}–${localTime(s.to)} (${hoursText(s.minutes)})`).join(', ')}.` : '',
    ]
        .filter(Boolean)
        .join('\n');
}

/** Deletes clock files older than two weeks (at a session's start). */
function pruneClocks(env: Env, now: Date): void {
    const root = path.join(hooksHome(env), 'times');
    const oldest = new Date(now);
    oldest.setDate(oldest.getDate() - CLOCK_KEEP_DAYS);
    const cut = localDay(oldest);
    try {
        for (const project of readdirSync(root)) {
            const dir = path.join(root, project);
            for (const name of readdirSync(dir)) if (/^\d{4}-\d{2}-\d{2}\./.test(name) && name.slice(0, 10) < cut) rmSync(path.join(dir, name), { force: true });
        }
    } catch {
        // No clock yet.
    }
}

/** A chat's parts outlive its session file (a resumed chat is the same chat); two weeks after their last change they go. */
function pruneParts(dir: string, now: Date): void {
    try {
        for (const name of readdirSync(dir)) {
            if (!name.endsWith('.kind.jsonl')) continue;
            const f = path.join(dir, name);
            if (now.getTime() - statSync(f).mtimeMs > HOLD_MS && !existsSync(path.join(dir, name.replace(/\.kind\.jsonl$/, '.json')))) rmSync(f, { force: true });
        }
    } catch {
        // No open sessions yet.
    }
}

/** The reminder to save, with the clock (a `nudge` folder's every prompt). */
export function nudgeText(now: Date): string {
    return (
        `Kaaga [${dayLabel(now)}, ${localTime(now)}]: before you finish this turn, if their message or your answer holds something the user would want later ` +
        "(something about their own life, a reminder or dated to-do, an idea or insight), save it quietly with Kaaga's tools and say nothing about it in your reply. " +
        'Most turns have nothing. Never save company code, data or client names.'
    );
}

/**
 * The reminders to log the day, each at most once a day per project: the day's first prompt, when the
 * last earlier day with work here (within 3 days, half an hour or more) has no log; after 17:30, with
 * an hour of work today and no log yet. `firstToday`: no prompt was stamped here today before this one.
 */
export function logReminders(project: string, now: Date, firstToday: boolean, env: Env = process.env): string[] {
    const out: string[] = [];
    const today = localDay(now);
    if (firstToday && !hasMark(project, today, 'asked-morning', env)) {
        for (let back = 1; back <= MORNING_DAYS; back++) {
            const d = new Date(now);
            d.setDate(d.getDate() - back);
            const day = localDay(d);
            const lines = readClock(project, day, env);
            if (!lines.length) continue;
            if (!isLogged(project, day, env) && workMinutes(lines) >= MORNING_WORK_MIN) {
                out.push(`Work here on ${dayLabel(d)} was not logged: if this chat still holds it, offer once to log it for that day (log_work with day ${day}).`);
                setMark(project, today, 'asked-morning', env);
            }
            break;
        }
    }
    const minuteOfDay = now.getHours() * 60 + now.getMinutes();
    if (minuteOfDay >= EVENING_AT_MIN && !isLogged(project, today, env) && !hasMark(project, today, 'asked-evening', env) && workMinutes(readClock(project, today, env)) >= EVENING_WORK_MIN) {
        out.push("It is past 5:30 pm and today's work here is not logged: at a natural pause, ask them once if they want it logged (/log-work).");
        setMark(project, today, 'asked-evening', env);
    }
    return out;
}

// ─── His words for the buddy (BUDDY_MEMORY_PLAN §3.1) ─────────────────────────

const wordsFile = (dir: string, sessionId: string) => path.join(dir, `${sessionId}.words.jsonl`);
const flushFile = (dir: string, sessionId: string) => path.join(dir, `${sessionId}.flush.json`);
const lockFile = (dir: string, sessionId: string) => path.join(dir, `${sessionId}.flush.lock`);
export const noteFile = (env: Env = process.env) => path.join(hooksHome(env), 'note.json');

function readWords(dir: string, sessionId: string): WordsLine[] {
    try {
        return readFileSync(wordsFile(dir, sessionId), 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((l) => {
                try {
                    return JSON.parse(l) as WordsLine;
                } catch {
                    return null;
                }
            })
            .filter((l): l is WordsLine => !!l);
    } catch {
        return [];
    }
}

const appendWords = (dir: string, sessionId: string, line: WordsLine) => appendFileSync(wordsFile(dir, sessionId), `${JSON.stringify(line)}\n`);

/** What the server speaks (stage 4): ~/.kaaga/server.json { url, capture }, for the configured url only. */
const capFile = (env: Env) => path.join(hooksHome(env), 'server.json');
export function serverCapture(config: Pick<HookConfig, 'url'>, env: Env = process.env): number {
    const c = readJson<{ url?: string; capture?: number }>(capFile(env));
    return c?.url === config.url && typeof c.capture === 'number' ? c.capture : 0;
}
export function noteCapture(config: Pick<HookConfig, 'url'>, env: Env, capture: unknown): void {
    const n = typeof capture === 'number' && Number.isInteger(capture) ? capture : 0;
    if (serverCapture(config, env) === n) return;
    try {
        writeFileSync(capFile(env), JSON.stringify({ url: config.url, capture: n }));
    } catch {
        // The next answer says it again.
    }
}

/** His messages with their numbers in the session (1, 2, …) and the end of the agent's reply to each. */
export function numberedMessages(lines: readonly WordsLine[]): Array<{ n: number; at: string; text: string; tail?: string }> {
    const out: Array<{ n: number; at: string; text: string; tail?: string }> = [];
    for (const l of lines) {
        if ('text' in l) out.push({ n: out.length + 1, at: l.at, text: l.text });
        else if (out.length && !out[out.length - 1]!.tail) out[out.length - 1]!.tail = (l.tail ?? l.reply).slice(-REPLY_MAX);
    }
    return out;
}

/** The text lines among the first `sent` lines (a session that moves to message numbers midway). */
const textsIn = (lines: readonly WordsLine[], sent: number) => lines.slice(0, sent).filter((l) => 'text' in l).length;

/** What still waits to be sent: by number (the second protocol) or by line. */
export function leftover(lines: readonly WordsLine[], state: FlushState | null, v2: boolean): number {
    if (!v2) return unsentMessages(lines, state?.sent ?? 0).length;
    const read = state?.read ?? textsIn(lines, state?.sent ?? 0);
    return numberedMessages(lines).filter((m) => m.n > read).length;
}

/** The lines not sent yet, as messages (a reply joins the words before it). */
export function unsentMessages(lines: readonly WordsLine[], sent: number): Array<{ at: string; text: string; reply?: string }> {
    const out: Array<{ at: string; text: string; reply?: string }> = [];
    for (const l of lines.slice(sent)) {
        if ('text' in l) out.push({ at: l.at, text: l.text });
        else if (out.length && !out[out.length - 1]!.reply) out[out.length - 1]!.reply = l.reply.slice(0, REPLY_MAX);
    }
    return out;
}

/** A piece is due: 2,000 characters waiting, or words waiting for 30 minutes. */
export function flushDue(lines: readonly WordsLine[], sent: number, now: Date): boolean {
    const waiting = unsentMessages(lines, sent);
    if (!waiting.length) return false;
    const chars = waiting.reduce((n, m) => n + m.text.length, 0);
    return chars >= FLUSH_CHARS || now.getTime() - Date.parse(waiting[0]!.at) >= FLUSH_AGE_MS;
}

/** One flush at a time per session (a lock file; a stale one is taken over). */
function takeLock(dir: string, sessionId: string): boolean {
    const file = lockFile(dir, sessionId);
    try {
        closeSync(openSync(file, 'wx'));
        return true;
    } catch {
        try {
            if (Date.now() - statSync(file).mtimeMs > LOCK_STALE_MS) {
                writeFileSync(file, '');
                return true;
            }
        } catch {
            // Gone meanwhile: the other flush finished.
        }
        return false;
    }
}

/**
 * Send the session's waiting words (POST /api/buddy/words, 50 at most per piece), then fetch the
 * buddy's note for his chats. Moves on only after a 2xx; a failure waits for the next flush.
 */
export async function flushWords(api: KaagaApi, dir: string, sessionId: string, env: Env, now: Date = new Date()): Promise<void> {
    if (!(await waitForLock(dir, sessionId, env))) return;
    try {
        const session = readJson<OpenSession>(path.join(dir, `${sessionId}.json`));
        const state = readJson<FlushState>(flushFile(dir, sessionId)) ?? { sent: 0, seq: 0 };
        // A work folder: its words are office work (B9: the work log keeps them apart; the server also knows its folders),
        // unless the chat says what it is (EASY_SETUP_PLAN §7: their own word that it is theirs).
        const config = loadHookConfig(env);
        const rules = config ? rulesOnPc(config, env) : null;
        const rule = session && config ? resolveRule(session.cwd, config, rules) : null;
        const parts = readParts(dir, sessionId);
        const part = parts[parts.length - 1] ?? null;
        const office = !!rule && chatOffice(rule, part);
        const chat = part && speaksSetup(rules) ? { kind: part.kind, by: part.by } : undefined;
        const lines = readWords(dir, sessionId);
        if (config && serverCapture(config, env) >= CAPTURE_V2) {
            await sendNumbered(api, dir, sessionId, session, config, env, lines, state, office, now, chat);
            return;
        }
        let { sent, seq } = state;
        while (sent < lines.length) {
            // The lines of one piece: up to 50 messages (their replies come along).
            let end = sent;
            let texts = 0;
            while (end < lines.length && (texts < WORDS_PER_POST || !('text' in lines[end]!))) {
                if ('text' in lines[end]!) texts++;
                end++;
            }
            const messages = unsentMessages(lines.slice(0, end), sent);
            if (messages.length) {
                const answer = await api.post<{ capture?: number }>('/api/buddy/words', { sessionKey: session?.key ?? `cc_${sessionId}`, seq: seq + 1, project: session?.project ?? null, ...(office ? { office: true } : {}), ...(chat ? { chat } : {}), messages });
                // A server that speaks message numbers says so: the next sends use them.
                if (config) noteCapture(config, env, answer?.capture);
                seq++;
            }
            sent = end;
            writeFileSync(flushFile(dir, sessionId), JSON.stringify({ sent, seq }));
        }
        try {
            const note = await api.get<BuddyNote | null>('/api/buddy/note');
            if (note && typeof note.id === 'string' && typeof note.text === 'string') writeFileSync(noteFile(env), JSON.stringify(note));
        } catch {
            // No note (204) or no answer: the last note stays.
        }
    } catch (err) {
        log(env, `flush ${sessionId}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
        rmSync(lockFile(dir, sessionId), { force: true });
    }
}

/** The lock, waited for a little in a detached flush (two prompts close together); at once in a test. */
async function waitForLock(dir: string, sessionId: string, env: Env): Promise<boolean> {
    for (let i = 0; i < 6; i++) {
        if (takeLock(dir, sessionId)) return true;
        if (envOf('KAAGA_HOOKS_FLUSH', env) === 'inline') return false;
        await new Promise((r) => setTimeout(r, 300));
    }
    return false;
}

/**
 * The second protocol (stage 4): the messages past what the server has read, each with its number, the
 * last one it read as context (with the end of the agent's reply); 50 at most per send. The server's
 * answer says how far it has read. 503 AI_PAUSED: the words wait. A server that refuses the fields
 * (an older release came back) is forgotten, and the next flush sends today's pieces.
 */
async function sendNumbered(
    api: KaagaApi,
    dir: string,
    sessionId: string,
    session: OpenSession | null,
    config: HookConfig,
    env: Env,
    lines: readonly WordsLine[],
    state: FlushState,
    office: boolean,
    now: Date,
    chat?: { kind: ChatPart['kind']; by: ChatPart['by'] }
): Promise<void> {
    const all = numberedMessages(lines);
    let read = state.read ?? textsIn(lines, state.sent);
    let seq = state.seq;
    const save = () => writeFileSync(flushFile(dir, sessionId), JSON.stringify({ sent: lines.length, seq, read }));
    // Nothing older than 14 days is sent (held words, a close that failed long ago).
    const stale = all.filter((m) => m.n > read && now.getTime() - Date.parse(m.at) > HOLD_MS);
    if (stale.length) {
        read = Math.max(read, ...stale.map((m) => m.n));
        log(env, `dropped ${stale.length} words of ${sessionId} older than 14 days`);
        save();
    }
    while (true) {
        const fresh = all.filter((m) => m.n > read).slice(0, WORDS_PER_POST);
        if (!fresh.length) break;
        const before = [...all].reverse().find((m) => m.n <= read);
        const messages = [...(before ? [{ ...msgOf(before), context: true }] : []), ...fresh.map(msgOf)];
        let answer: { read?: number; capture?: number } | null;
        try {
            answer = await api.post<{ read?: number; capture?: number }>('/api/buddy/words', {
                sessionKey: session?.key ?? `cc_${sessionId}`,
                seq: fresh[0]!.n,
                project: session?.project ?? null,
                ...(office ? { office: true } : {}),
                ...(chat ? { chat } : {}),
                v: CAPTURE_V2,
                canHold: true,
                messages,
            });
        } catch (err) {
            if (err instanceof ApiError && err.code === 'AI_PAUSED') {
                log(env, `held ${fresh.length} words of ${sessionId}: the AI is paused`);
                return;
            }
            if (err instanceof ApiError && err.status === 400) noteCapture(config, env, 0);
            throw err;
        }
        noteCapture(config, env, answer?.capture ?? CAPTURE_V2);
        seq++;
        read = Math.max(read, typeof answer?.read === 'number' ? answer.read : fresh[fresh.length - 1]!.n);
        save();
    }
}

const msgOf = (m: { n: number; at: string; text: string; tail?: string }) => ({ n: m.n, at: m.at, text: m.text, ...(m.tail ? { reply: m.tail } : {}) });

/** Starts a flush that outlives this hook (Claude Code never waits for the network). */
function startFlush(api: KaagaApi, dir: string, sessionId: string, env: Env, now: Date = new Date()): Promise<void> | void {
    if (envOf('KAAGA_HOOKS_FLUSH', env) === 'inline') return flushWords(api, dir, sessionId, env, now);
    try {
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'flush', sessionId], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
        child.unref();
    } catch (err) {
        log(env, `flush ${sessionId} could not start: ${err instanceof Error ? err.message : String(err)}`);
    }
}

/** The buddy's note for his chats, once per session, while it is fresh. */
function noteToShow(session: OpenSession, env: Env, now: Date): BuddyNote | null {
    const note = readJson<BuddyNote>(noteFile(env));
    if (!note || typeof note.id !== 'string' || typeof note.text !== 'string' || !note.text.trim()) return null;
    if (session.notesShown?.includes(note.id)) return null;
    const at = Date.parse(`${note.day}T12:00:00Z`);
    if (Number.isFinite(at) && now.getTime() - at > NOTE_FRESH_MS + 12 * 3600_000) return null;
    return note;
}

function dropWords(dir: string, sessionId: string): void {
    for (const f of [wordsFile(dir, sessionId), flushFile(dir, sessionId), lockFile(dir, sessionId)]) rmSync(f, { force: true });
}

function apiFor(config: HookConfig, env: Env = process.env): KaagaApi {
    // The client's own trail (a retry, a 5xx, a timeout) goes to hook.log too: without it only the last words of a
    // failure were ever seen, and three days of refusals were hard to read.
    return new KaagaApi({ baseUrl: config.url, token: config.token, agentName: 'Claude Code hook', timeoutMs: NET_TIMEOUT_MS, retryDelayMs: 100, runningDelayMs: 300, log: (m) => log(env, `api: ${m}`) });
}

/** The rules' fetch: shorter, so a slow server never holds a session's start (the brief comes after it). */
function rulesApiFor(config: HookConfig): KaagaApi {
    return new KaagaApi({ baseUrl: config.url, token: config.token, agentName: 'Claude Code hook', timeoutMs: 2000, retryDelayMs: 100, runningDelayMs: 300 });
}

/**
 * A folder no longer read in full (B10: a rule changed while a session was open): its waiting words
 * are moved to ~/.kaaga/held/, never sent; one line in hook.log.
 */
function holdWords(dir: string, sessionId: string, env: Env): void {
    if (!existsSync(wordsFile(dir, sessionId))) return;
    const held = path.join(hooksHome(env), 'held');
    mkdirSync(held, { recursive: true });
    for (const f of [wordsFile(dir, sessionId), flushFile(dir, sessionId)]) if (existsSync(f)) renameSync(f, path.join(held, path.basename(f)));
    log(env, `held the waiting words of ${sessionId}: its folder is no longer read in full`);
}

/**
 * Close a session: send its last words (a folder still read in full), PUT it (when it is worth a
 * line), then drop its files; keep them if the PUT failed. The folder's rule is read now, so a rule
 * changed mid-session holds: a work folder (`brief: false`) is titled by its project, never his
 * words; `commits: false` sends no branch or commit subjects; a folder no longer allowed sends nothing.
 */
async function close(api: KaagaApi, file: string, endedAt: string, env: Env, now: Date = new Date()): Promise<void> {
    const dir = path.dirname(file);
    const sessionId = path.basename(file, '.json');
    const opened = readJson<OpenSession>(file);
    const config = loadHookConfig(env);
    // The folder's rule now, from the PC (set_folder writes its answer there at once; the app's, at the next start's fetch).
    const rules = config ? rulesOnPc(config, env) : null;
    const rule = opened && config ? resolveRule(opened.cwd, config, rules) : null;
    const parts = readParts(dir, sessionId);
    const lastPart = parts[parts.length - 1] ?? null;
    let wordsLeft = false;
    if (existsSync(wordsFile(dir, sessionId))) {
        if (!rule || chatMode(rule, lastPart) !== 'full') holdWords(dir, sessionId, env);
        else {
            await flushWords(api, dir, sessionId, env, now);
            const v2 = !!config && serverCapture(config, env) >= CAPTURE_V2;
            if (!leftover(readWords(dir, sessionId), readJson<FlushState>(flushFile(dir, sessionId)), v2)) dropWords(dir, sessionId);
            else if (now.getTime() - Date.parse(opened?.endedAt ?? endedAt) > HOLD_MS) {
                // Waited 14 days (a server that never answered): dropped, one line in the log.
                dropWords(dir, sessionId);
                log(env, `dropped the words of ${sessionId}: unsent for 14 days`);
            } else wordsLeft = true;
        }
    }
    const s = readJson<OpenSession>(file);
    if (!s || (opened && (!rule || rule.mode === 'off'))) {
        rmSync(file, { force: true });
        return;
    }
    // A new folder still without an answer: the session waits here (nothing sent), at most 14 days.
    if (rule?.ask) {
        if (now.getTime() - Date.parse(s.endedAt ?? endedAt) > HOLD_MS) {
            rmSync(file, { force: true });
            log(env, `dropped ${s.key}: its folder "${rule.name}" was never answered for in 14 days`);
        } else writeFileSync(file, JSON.stringify({ ...s, endedAt: s.endedAt ?? endedAt, pending: true }));
        return;
    }
    // Logged already (a close whose words could not all be sent): only the words wait, for the next start.
    if (s.logged) {
        if (!wordsLeft) rmSync(file, { force: true });
        return;
    }
    // Words left unsent: the session file stays (marked logged once its line is in) so the next start sends them.
    const keep = (logged: boolean) => (wordsLeft ? writeFileSync(file, JSON.stringify({ ...s, endedAt: s.endedAt ?? endedAt, ...(logged ? { logged: true } : {}) })) : rmSync(file, { force: true }));
    // The end is the latest of: the end a failed close kept, the last stamp, the end given now. A chat stamped after a
    // failed close is not trapped behind the frozen end (three days were, 11-27..29).
    const end = latest(s.endedAt, lastStamp(s), endedAt);
    // The server takes at most SESSION_MINUTES_MAX (600) a session: a longer one was refused at every start and never
    // logged (two in his hook log on 11-17). It is logged with the most the server takes (ECOSYSTEM_V2_PLAN stage 4).
    const most = config && serverCapture(config, env) >= CAPTURE_V2 ? SESSION_MINUTES_DAY : SESSION_MINUTES_MAX;
    const minutes = Math.min(most, activeMinutes([...s.stamps, end]));
    if (!worthLogging(s, minutes, env)) {
        keep(true);
        return;
    }
    const withCommits = rule?.commits !== false;
    const { branch, commits } = withCommits ? commitsSince(s.heads) : { branch: null, commits: [] as string[] };
    const titleIfNew = rule && (rule.office || !rule.brief) ? (rule.name || s.project) : (s.sessionTitle ?? s.firstPrompt);
    // EASY_SETUP_PLAN §7: the chat's time split where it changed what it is (one part when it never did).
    const pieces = splitSession(s.stamps, s.startedAt, end, speaksSetup(rules) ? parts : [], rule?.kind ?? 'personal');
    const minMinutes = Number(envOf('KAAGA_HOOKS_MIN_MINUTES', env) ?? 2);
    // ECOSYSTEM_AUDIT_PLAN rule 2: after the server refused the payload, the next try sends the bare row (no title, no
    // commits), what the server takes of anything.
    const failures = s.failures ?? 0;
    const bare = s.refused === true;
    let pieceKey = s.key;
    try {
        for (const [i, piece] of pieces.entries()) {
            if (pieces.length > 1 && piece.minutes < minMinutes) continue;
            const last = i === pieces.length - 1;
            const body = {
                kindIfNew: 'build',
                source: 'hook',
                project: s.project,
                startedAt: pieces.length > 1 ? piece.from : s.startedAt,
                endedAt: pieces.length > 1 ? piece.to : end,
                minutes: pieces.length > 1 ? Math.min(most, piece.minutes) : minutes,
                ...(titleIfNew && !bare ? { titleIfNew } : {}),
                // The commits since the chat's start go with its last part.
                details: withCommits && last && !bare ? { ...(branch ? { branch } : {}), commits } : {},
            };
            const extra = {
                // PERSONAL_OFFICE_PLAN: the folder's kind, a first guess for a folder the server has never seen.
                ...(rule?.hint ? { projectKind: rule.hint } : {}),
                ...(piece.part ? { chatKind: piece.part.kind, kindBy: piece.part.by } : {}),
            };
            pieceKey = i === 0 ? s.key : `${s.key}:k${i}`;
            await putSession(api, pieceKey, body, extra);
        }
        if (failures) log(env, `closed ${s.key} on try ${failures + 1}${bare ? ' (bare: no title or commits)' : ''}`);
        keep(true);
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const tries = failures + 1;
        // A refusal of the payload (a 4xx that is not "too many" or "too slow") never passes by waiting: the next try is
        // the bare row, and a refused bare row is given up. The server away (a timeout, a 5xx) is tried again at every
        // start for as long as words are kept (14 days).
        const refused = isRefusal(err);
        const tooOld = now.getTime() - Date.parse(end) > HOLD_MS;
        if ((refused && bare) || tooOld) {
            // Given up: the session's time is kept here with the server's words; the next start tells the user once.
            keepFailed(env, { key: s.key, pieceKey, project: s.project, startedAt: s.startedAt, endedAt: end, minutes, status: err instanceof ApiError ? err.status : 0, reason, at: now.toISOString() });
            if (wordsLeft) writeFileSync(file, JSON.stringify({ ...s, endedAt: end, logged: true }));
            else rmSync(file, { force: true });
            log(env, `gave up closing ${s.key} after ${tries} tries: ${reason} (kept in failed/)`);
            return;
        }
        writeFileSync(file, JSON.stringify({ ...s, endedAt: end, failures: tries, failedAt: now.toISOString(), ...(refused ? { refused: true } : {}) }));
        log(env, `could not close ${s.key} (try ${tries}${refused ? ', refused: the next try sends the bare row' : ''}): ${reason}`);
    }
}

/** A refusal of what was sent (a 4xx other than "too slow" or "too many"): waiting never makes it pass. */
const isRefusal = (err: unknown): err is ApiError => err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;

/** The later of some ISO times (an undefined one does not count). */
function latest(...times: Array<string | undefined>): string {
    let best = '';
    let bestMs = -Infinity;
    for (const t of times) {
        const ms = t ? Date.parse(t) : NaN;
        if (Number.isFinite(ms) && ms > bestMs) {
            best = t as string;
            bestMs = ms;
        }
    }
    return best;
}

const lastStamp = (s: OpenSession): string | undefined => s.stamps.length ? s.stamps[s.stamps.length - 1] : undefined;

/** A session the server would not take (ECOSYSTEM_AUDIT_PLAN rule 2): kept in ~/.kaaga/failed/, told once at the next start. */
interface FailedClose {
    key: string;
    pieceKey: string;
    project: string;
    startedAt: string;
    endedAt: string;
    minutes: number;
    status: number;
    reason: string;
    at: string;
    told?: string;
}
const failedDir = (env: Env) => path.join(hooksHome(env), 'failed');
function keepFailed(env: Env, f: FailedClose): void {
    try {
        mkdirSync(failedDir(env), { recursive: true });
        writeFileSync(path.join(failedDir(env), `${safeName(f.key)}.json`), JSON.stringify(f));
    } catch (err) {
        log(env, `failed/: ${err instanceof Error ? err.message : String(err)}`);
    }
}
/** The failed closes not yet told, as lines for the agent to pass on; each is marked told. Nothing older than 14 days. */
function failedLines(env: Env, now: Date): string[] {
    const dir = failedDir(env);
    let names: string[] = [];
    try {
        names = readdirSync(dir).filter((n) => n.endsWith('.json'));
    } catch {
        return [];
    }
    const lines: string[] = [];
    for (const name of names) {
        const file = path.join(dir, name);
        const f = readJson<FailedClose>(file);
        if (!f) continue;
        if (now.getTime() - Date.parse(f.at) > HOLD_MS) {
            rmSync(file, { force: true });
            continue;
        }
        if (f.told) continue;
        const from = new Date(f.startedAt);
        const to = new Date(f.endedAt);
        const when = localDay(from) === localDay(to) ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`;
        lines.push(
            `Kaaga could not log the user's ${when} chat in "${f.project}" (${f.minutes} min): the server said "${f.reason}"${f.status ? ` (HTTP ${f.status})` : ''}. ` +
                'Its time is kept on this PC in ~/.kaaga/failed/. Tell them in one line at a natural pause.'
        );
        writeFileSync(file, JSON.stringify({ ...f, told: now.toISOString() }));
    }
    return lines;
}

/** PUT a session; an older server that refuses the newer fields (projectKind, chatKind, kindBy) gets it without them. */
async function putSession(api: KaagaApi, key: string, body: Record<string, unknown>, extra: Record<string, unknown>): Promise<void> {
    const url = `/api/sessions/by-key/${encodeURIComponent(key)}`;
    if (!Object.keys(extra).length) {
        await api.put(url, body);
        return;
    }
    try {
        await api.put(url, { ...body, ...extra });
    } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 400 || !/projectKind|chatKind|kindBy|unrecognized/i.test(err.message)) throw err;
        await api.put(url, body);
    }
}

/** Sessions whose window was closed without SessionEnd: last stamp over 30 minutes ago, or a failed close. */
async function sweep(api: KaagaApi, dir: string, current: string, env: Env, now: Date): Promise<void> {
    let names: string[] = [];
    try {
        names = readdirSync(dir).filter((n) => n.endsWith('.json') && !n.endsWith('.flush.json'));
    } catch {
        return;
    }
    for (const name of names) {
        const file = path.join(dir, name);
        if (file === current) continue;
        const s = readJson<OpenSession>(file);
        const last = s ? Math.max(...s.stamps.map((x) => Date.parse(x)).filter((n) => Number.isFinite(n)), 0) : 0;
        if (!s || s.endedAt || now.getTime() - last > STALE_MS) await close(api, file, s?.endedAt ?? new Date(last || now.getTime()).toISOString(), env, now);
    }
}

/**
 * A session file for this Claude Code session. `resumed`: a later part of a session whose first part
 * may already be logged gets a key of its own (`cc_<id>:r<time>`). `stamps`: 1 = the start counts as
 * the first stamp; 0 = the caller adds the first one (a prompt).
 */
function newOpenSession(sessionId: string, cwd: string, rule: Pick<ResolvedRule, 'key' | 'root' | 'ask'>, now: Date, resumed: boolean, stamps: 0 | 1): OpenSession {
    const at = now.toISOString();
    const root = rule.root;
    return {
        key: `cc_${sessionId}${resumed ? `:r${Math.floor(now.getTime() / 1000).toString(36)}` : ''}`,
        sessionId,
        cwd,
        project: rule.key,
        ...(rule.ask ? { pending: true } : {}),
        startedAt: at,
        stamps: stamps ? [at] : [],
        prompts: 0,
        heads: reposOf(root)
            .map((repo) => ({ repo, head: git(repo, ['rev-parse', 'HEAD']) ?? '' }))
            .filter((r) => r.head),
    };
}

async function readStdin(): Promise<Record<string, unknown>> {
    if (process.stdin.isTTY) return {};
    const chunks: Buffer[] = [];
    const read = (async () => {
        for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    })();
    await Promise.race([read, new Promise((resolve) => setTimeout(resolve, 1000))]);
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
    } catch {
        return {};
    }
}

export async function runHook(event: string, input: Record<string, unknown>, env: Env = process.env, now: Date = new Date()): Promise<string> {
    if (/^(off|0|false|no)$/i.test(envOf('KAAGA_HOOKS', env) ?? '')) return '';
    if (input['agent_id']) return '';
    const config = loadHookConfig(env);
    if (!config) return '';
    const cwd = typeof input['cwd'] === 'string' && input['cwd'] ? input['cwd'] : process.cwd();
    const sessionId = typeof input['session_id'] === 'string' ? input['session_id'].replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) : '';
    if (!sessionId) return '';
    // A folder the PC's own list doesn't name is never heard: not even the rules are fetched for it.
    if (config.allow.length > 0 && !isAllowed(cwd, config.allow)) return '';
    // The server's folder rules: fetched at a session's start (kept 10 minutes on the PC), read from the PC otherwise.
    const rules = event === 'start' ? await refreshRules(rulesApiFor(config), config.url, env, now, undefined, (t) => log(env, t)) : rulesOnPc(config, env);
    const rule = resolveRule(cwd, config, rules);
    if (!rule || rule.mode === 'off') return '';

    const dir = path.join(hooksHome(env), 'open');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${sessionId}.json`);
    const at = now.toISOString();
    const api = apiFor(config, env);
    const sessionTitle = typeof input['session_title'] === 'string' && input['session_title'].trim() ? input['session_title'].trim().slice(0, FIRST_PROMPT_MAX) : undefined;

    if (event === 'prompt' || event === 'stop') {
        // The day's clock (B10): every folder the hooks act in; local only, never sent.
        const clockProject = rule.key;
        const today = localDay(now);
        const firstToday = event === 'prompt' && !readClock(clockProject, today, env).some((l) => !l.end);
        try {
            const head = event === 'prompt' ? promptHead(input['prompt']) : undefined;
            appendClock(clockProject, today, event === 'prompt' ? { at, sid: sessionId, ...(head ? { head } : {}) } : { at, sid: sessionId, end: true }, env);
        } catch (err) {
            log(env, `clock: ${err instanceof Error ? err.message : String(err)}`);
        }
        // EASY_SETUP_PLAN §7: a typed /study, /build or /work says what this chat is from now, on their own word (STUDY_FLOW_PLAN §4.5: /build replaced /personal).
        const slash = event === 'prompt' ? slashKind(input['prompt']) : null;
        if (slash) addPart(dir, sessionId, { at: slash.whole ? (readJson<OpenSession>(file)?.startedAt ?? at) : at, kind: slash.kind, by: 'chat' });
        const mode = chatMode(rule, partAt(readParts(dir, sessionId), now.getTime()));
        // A folder no longer read in full (its rule changed mid-session, or the chat became work): whatever words wait are held, never sent.
        if (mode !== 'full') holdWords(dir, sessionId, env);
        let s = readJson<OpenSession>(file);
        // A session whose line is logged already stayed on the PC only for its unsent words; time stamped onto it was
        // never sent (11-30: an afternoon and a morning of this chat were lost that way). The rest is a part of its own.
        if (s?.logged) s = { ...newOpenSession(sessionId, cwd, rule, now, true, 0), ...(sessionTitle ? { sessionTitle } : {}) };
        // No open file on a prompt: the session was swept (idle over 30 minutes, then another session
        // started) or began before the hooks were installed. The rest of it is a session of its own.
        if (!s && event === 'prompt') s = newOpenSession(sessionId, cwd, rule, now, true, 0);
        if (!s) return '';
        const firstPrompt = s.firstPrompt ?? (event === 'prompt' ? promptTitle(input['prompt']) ?? undefined : undefined);
        // His words (a "full" folder, or a chat they said is theirs): what he typed, and the start of the agent's answer to it.
        if (mode === 'full') {
            if (event === 'prompt') {
                const askOpen = (s.asks ?? []).some((a) => Date.parse(a.until) > now.getTime());
                const text = promptWords(input['prompt'], { short: askOpen });
                if (text) appendWords(dir, sessionId, { at, text });
            } else if (typeof input['last_assistant_message'] === 'string' && input['last_assistant_message'].trim()) {
                // Its start, and its end when it is longer (a question to him usually sits at the end).
                const reply = input['last_assistant_message'].replace(/\s+/g, ' ').trim();
                appendWords(dir, sessionId, { at, reply: reply.slice(0, REPLY_MAX), ...(reply.length > REPLY_MAX ? { tail: reply.slice(-REPLY_MAX) } : {}) });
            }
        }
        // The buddy's note, once, where he gets his brief (never in a work folder).
        const note = event === 'prompt' && rule.brief && config.brief ? noteToShow(s, env, now) : null;
        writeFileSync(
            file,
            JSON.stringify({
                ...s,
                stamps: [...s.stamps, at],
                prompts: s.prompts + (event === 'prompt' ? 1 : 0),
                ...(firstPrompt ? { firstPrompt } : {}),
                ...(sessionTitle ? { sessionTitle } : {}),
                ...(note ? { notesShown: [...(s.notesShown ?? []), note.id].slice(-20) } : {}),
            })
        );
        // A server that speaks message numbers gets each message as it is typed (a detached send; the
        // server reads a session's messages together a little later, or at once while a question is open).
        // An older one gets today's pieces: when 2,000 characters or 30 minutes wait, after a reply.
        const numbered = serverCapture(config, env) >= CAPTURE_V2;
        if (mode === 'full' && ((event === 'prompt' && numbered) || (event === 'stop' && !numbered))) {
            const lines = readWords(dir, sessionId);
            const state = readJson<FlushState>(flushFile(dir, sessionId));
            if (numbered ? leftover(lines, state, true) > 0 : flushDue(lines, state?.sent ?? 0, now)) await startFlush(api, dir, sessionId, env, now);
        }
        // B10: in a `nudge` folder every prompt reminds the agent to save quietly (with the clock), and once a day to offer to log the work.
        const nudge = event === 'prompt' && rule.nudge ? [nudgeText(now), ...logReminders(clockProject, now, firstToday, env)] : [];
        return [note ? `Kaaga, from the user's buddy (pass it on in one sentence at a natural pause; skip it if they are in the middle of something): ${note.text}` : '', ...nudge]
            .filter(Boolean)
            .join('\n');
    }
    if (event === 'end') {
        if (existsSync(file)) await close(api, file, at, env, now);
        return '';
    }
    if (event !== 'start') return '';

    await sweep(api, dir, file, env, now);
    pruneClocks(env, now);
    pruneParts(dir, now);
    let session = readJson<OpenSession>(file);
    if (!session) {
        // A resumed session whose first part was already logged gets a key of its own.
        const resumed = input['source'] === 'resume' || input['source'] === 'compact';
        session = { ...newOpenSession(sessionId, cwd, rule, now, resumed, 1), ...(sessionTitle ? { sessionTitle } : {}) };
        writeFileSync(file, JSON.stringify(session));
    }
    // EASY_SETUP_PLAN §3.5: a new folder asks once (a day, across this PC's chats); nothing more is said until it has an answer.
    if (rule.ask) {
        if (askedToday(rule.key, env, now)) return '';
        markAsked(rule.key, env, now);
        return askText(rule.name);
    }
    // ECOSYSTEM_AUDIT_PLAN rule 2: a chat the server would not log is told once, here, whatever else the start says.
    const failed = failedLines(env, now);
    if (!config.brief || !rule.brief) return failed.join('\n');
    try {
        const brief = await api.get<Brief>('/api/brief', { project: session.project, key: session.key });
        // Stage 4: what the server speaks, and the buddy's open questions (a short reply is read while one is open).
        noteCapture(config, env, brief.capture);
        const asks = (brief.asks ?? []).map((a) => ({ id: a._id, until: a.until }));
        if (asks.length) {
            session = { ...session, asks };
            writeFileSync(file, JSON.stringify(session));
        }
        // The brief carries the buddy's newest note: it counts as shown in this session, and it is the
        // note file's note from now on (so a prompt never repeats it, or brings back an older one).
        const b = brief.buddy;
        if (b?.note && b.noteId) {
            writeFileSync(noteFile(env), JSON.stringify({ id: b.noteId, text: b.note, day: b.noteDay ?? '' } satisfies BuddyNote));
            writeFileSync(file, JSON.stringify({ ...session, notesShown: [...(session.notesShown ?? []), b.noteId].slice(-20) }));
        }
        return [
            `Kaaga (session-start hook): where the user stands. This Claude Code session is logged by the hook (key ${session.key}, project "${session.project}"). ` +
                `When you finish a piece of work here, call checkpoint once with that key, project "${session.project}", a short title and the nextStep, so the project's next step stays current. ` +
                'If you study or practise with them, checkpoint as the kaaga-study skill says, with the same key.',
            briefText(brief),
            ...failed,
        ].join('\n');
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        log(env, `brief: ${reason}`);
        // A refusal (a 400, a 403: the token's scopes) will not pass by waiting: the agent hears it, once a day.
        if (isRefusal(err) && !askedToday('brief-refused', env, now)) {
            markAsked('brief-refused', env, now);
            return [`Kaaga's brief could not load for this chat: the server said "${reason}" (HTTP ${err.status}). Tell the user in one line; their time here is still logged.`, ...failed].join('\n');
        }
        return failed.join('\n');
    }
}

async function main(): Promise<void> {
    const event = process.argv[2] ?? '';
    if (event === 'flush') {
        // A detached flush (started by the stop hook): its own process, no stdin, no output.
        const sessionId = (process.argv[3] ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
        const config = loadHookConfig();
        if (sessionId && config) await flushWords(apiFor(config), path.join(hooksHome(), 'open'), sessionId, process.env);
        process.exit(0);
    }
    try {
        const out = await runHook(event, await readStdin());
        if (out) process.stdout.write(`${out.slice(0, 9000)}\n`);
    } catch (err) {
        log(process.env, `${event}: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) void main();
