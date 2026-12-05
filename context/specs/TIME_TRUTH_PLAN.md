# Time you can trust: sent while you work, whole turns, one row a day, true hours across parallel chats, Antigravity

_Fable 5.2, 2026-12-04, on Ramin's ask: "sometimes my logs are not even captured or saved; when I work in parallel on erp + upfly + kaaga the dashboard might show 3 h + 3 h + 3 h when in truth it is 3 h; plan it all out for Opus to build." A plan: nothing here is built. It takes over ECOSYSTEM_AUDIT_PLAN stage 3 (one row per chat per local day) and its §7 (long agent turns count 5 minutes), and adds the live send, the true hours and Antigravity's hooks. Evidence: `context/research/audits/2026-11-29-time-pipeline-audit.md` (the pipeline, file:line), his `~/.kaaga/hook.log` (433 lines), three timed calls to production on 12-04._

## 0. Bottom line

- **Five things lose or bend his time today** (§1): the start brief never arrives (the server needs 4.4 s, the hook waits 3 s), a chat's time is sent only when the chat closes, a 40-minute agent turn counts 5 minutes, a one-message chat is thrown away, and the session file is rewritten whole by several processes at once.
- **One model fixes them** (§2): the hook only writes small local files; one background worker on the PC sends everything, with long time limits, after every reply; time is kept as spans (from, to) and a row's minutes are the sum of its spans; there is one row per chat per local day.
- **True hours** (§2 D5): every hours figure the app shows is the time covered by the spans of the rows behind it, counted once. Three chats in parallel for the same 3 hours are 3 hours in the day's total.
- **Antigravity** gets time-only hooks (§3 stage 6); its hook events were checked against Google's page on 12-04.
- **Six stages, one Opus session each** (§3). Stage 1 is the thin slice and can ship alone the same day.
- **Three calls are his** (§5): what a project's own figure shows when chats overlap, the 60-minute limit on one turn, and whether to rebuild the last 14 days from the PC's clock.

## 1. What is wrong today (evidence)

| # | Fault | Evidence | Effect |
|---|---|---|---|
| 1 | The start brief never arrives | `GET /api/brief` on production: 4540, 4450, 4357 ms (healthz: 60 ms); the hook's limit is 3 s, tried twice (`mcp/src/hook.ts:144`, `:986`). `hook.log`: 140 × "brief: no answer in time" | The agent starts with no brief, **no session key**, no open questions. Without the key its `checkpoint` opens a row of its own (`s_…`) beside the hook's (`cc_…`): two rows for the same hours |
| 2 | Time is sent only at a close | `close()` is called from SessionEnd and from another chat's start (`hook.ts:1354`, `:1224`) | A chat open all day shows nothing; a window never followed by another start is never sent |
| 3 | A turn counts 5 minutes | `activeMinutes` caps every gap at 5 min (`hook.ts:142`, `:239-244`); a turn has one stamp at the prompt and one at the reply's end | 40 minutes of agent work on one message is 5 |
| 4 | A one-message chat is dropped | `worthLogging` needs 2 prompts (`hook.ts:247-251`); the file is then marked logged | One prompt with a long agent run is never logged |
| 5 | Rows in fragments | `:r<time>` after every sweep or resume (`hook.ts:1237`, `:1310`), `:k<i>` per piece (`:1098`); the agent's later-day row is `:dYYYYMMDD` (`sessions.service.ts:471-477`) while the hook's is `:k1` | The same hours of a night past midnight can sit in two rows (agent's and hook's) and are added |
| 6 | The session file is rewritten whole at every prompt and stop | `writeFileSync(file, JSON.stringify(...))` (`hook.ts:1327`), also from `close` (`:1119`) and the start (`:1385`); a file that does not parse reads as "no file" (`readJson`, `:327`) and a prompt then makes a new `:r` session (`:1310`) | Two processes writing at once can lose stamps or the whole file. Not seen in his log (it would leave no line): closed by design, not by proof |
| 7 | The network sits inside hooks Claude Code kills after 5-10 s | start = rules (2 s) + sweep (each close up to 2 × 3 s) + brief (2 × 3 s) under a 10 s limit (`mcp/src/setup.ts:322-325`) | A start can be killed half-way; every call fails at 3 s on a slow link (68 × words, 6 × session PUT in his log) |
| 8 | Parallel chats are added | every reader sums `minutes` over rows (`TodaySoFar.tsx:76-81`, `stand.ts:197-203`, `work.ts:982-1003`) | 3 chats × 3 h = 9 h on the day |
| 9 | Antigravity has no hooks | `setup.ts:655` ("no hooks there") | Its time is whatever `checkpoint` estimates (first write ≤ 45 min, later + ≤ 30) |
| 10 | Every signed-in call is slow on production | buddy note 375-436 ms, folder rules 256-691 ms, against healthz 60 ms | Looks like a costly round trip to the database per query. **His or the deployment chat's to look at** (is the database in the server's region?); nothing below depends on it |

## 2. Decisions

**D1. A turn counts whole; a pause counts 5 minutes.** A stamp has a kind: `p` (he sent a message), `e` (the reply ended), `s` (the chat started). Between two stamps in a row, the time counted is the gap, at most `TURN_MAX` = 60 min after a `p` (the agent is working, or he sent a second message while it worked), at most `GAP_MAX` = 5 min after an `e` or `s` (he is reading or away). A stamp without a kind (a file from before) counts as `e`.

**D2. Time is spans; minutes are their sum.** Each counted gap is a span `[from, from + counted]`; touching spans are one. A row carries its spans (whole seconds, at most 200 a row); its `minutes` is their total. The hook computes both and the server stores both.

**D3. One row per chat per local day** (and one more per stretch of the day the chat was something else: study in a build folder, work). The PC cuts at its own midnight and sends the chat's key with `localDay`; **the server picks the row**: the row with that key when it is that day's or does not exist yet, else `<key>:dYYYYMMDD` (the form `dayKey` already makes for agents, `sessions.service.ts:94-97`). An agent's checkpoint with the same key lands in the same row. No more `:r` parts: a chat keeps the key `cc_<session id>` for its life.

**D4. Hooks write files; one worker sends.** The start, prompt, stop and end hooks only append a line or write a small file (no network, except the start's brief). A detached worker (`hook.js sync`) does every send with a 15 s limit, one at a time under a lock: after a reply ends (when its last run is over a minute old), at a prompt (over 5 minutes old), at a start, at an end. It sends each day's row again whenever its time changed (the server replaces, never adds), so the app is at most one reply behind.

**D5. Any hours figure is the time its rows cover, counted once.** `clockMinutes(rows)` = the length of the union of the rows' spans. A row without spans is one span ending at its `endedAt`, `minutes` long, when that fits inside the row's own life (older hook rows, estimated checkpoints); otherwise (claimed minutes, typed entries) its minutes are added, never placed (amended 12-04 evening, §3 stage 5 Progress). The day's total, the week's, a project's, a subject's, an area's: each is the union over the rows it covers. Parts are never added to make a total. **His call (§5.1):** when chats overlap, a project's own figure is its own time (three projects 3 h each beside a day total of 3 h, marked "in parallel"), or the overlap is shared out so the parts add up.

**D6. Antigravity: time only.** Its hooks give a conversation id, the workspace folder, the start of a turn and its end, and no session end; the worker's live send makes an end unnecessary. No words are captured there in this plan.

**D7. Not changing:** how his words are captured and sent (`words.jsonl`, the flush, message numbers), the day's clock files (`~/.kaaga/times`), folder rules and the new-folder question, what the brief contains.

## 3. The stages

Each stage is one Opus session, dev only, QA accounts, `vitest` from PowerShell (`TEST_DB_NAME=recollect_test_fable`; mcp hook tests with `--testTimeout=90000`). Order matters: 3 before 4 (the server must accept what the worker sends; the worker falls back on an older server, see 4.7).

| Stage | What | Repo | His step after it |
|---|---|---|---|
| 1 | the key line always, the brief arrives | mcp + backend | deploy the backend (0.5.3 skipped: ships as 0.6.0) |
| 2 | time as spans (pure code) | mcp | none |
| 3 | the server takes spans and picks the day's row | backend | deploy (one additive migration) |
| 4 | safe files and the worker | mcp | publish 0.6.0 (with 6 when ready) |
| 5 | true hours in every reader and on the screens | backend + app | deploy the backend, push the app |
| 6 | Antigravity's time hooks | mcp | two messages in Antigravity for the check; publish |
| 7 | two days of real use, checked | none | his word for a read-only look at his rows |

### Stage 1 (thin slice): the start always names the key, and the brief arrives

**Scope (mcp, small):**
- The start hook prints the key line ("This Claude Code session is logged by the hook (key …, project …) …") **whether or not the brief loads**; today it is printed only with the brief (`hook.ts:1394-1397`).
- The brief gets its own client: one try, 8 s (`BRIEF_TIMEOUT_MS`).
- The sweep leaves the start hook: the start spawns it detached (`hook.js sweep`, the existing `sweep` in its own process, under a lock file so two starts at once do not both close a file; 15 s per call). The start no longer waits for other chats' closes before it answers. (Stage 4 replaces the sweep with the worker.)
- `setup.ts`: the SessionStart hook's limit goes from 10 to 15 s (`HOOK_EVENTS`); `npx kaaga-setup` rewrites it.

**Scope (backend):**
- Measure first: `getBrief` (`services/brief/brief.service.ts:156-229`) runs 13 readers at once over one pool. Add a timing of each reader (a `Server-Timing` header on `GET /api/brief`, names only, when the caller is the owner or `BRIEF_TIMING=1`), run it on dev against a copy of real-sized data, and write the table into this spec.
- Then the fix the table points to. Expected candidates, in order of likely gain: readers that load the same things twice (`getToday` and `getMirror` both load goals and paths; `listSessions(14 days)` and `loadCoachRows`), the pool's size against 13 parallel readers (`db/prisma.ts poolConfig`), a 30 s per-user memo of the parts that do not change within a minute (mirror, coach evidence). **Not** a cache of the whole brief (the open questions are marked shown by reading).
- **Uncertain until measured:** which reader is slow. The acceptance number is on production, which only he can deploy.

**Acceptance:**
- mcp unit: a start with a slow brief (3.5 s, over the old limit) returns the brief, asked once; a brief that never answers is asked once and the key line is still printed, with one `hook.log` line; a start stays under the 15 s limit with a dead server (worst case about 12 s, by arithmetic, not tested).
- backend: `scripts/brief-profile.ts` at 75 ms a query: the whole brief under about 1.2 s (was about 4.0 s). (A plain dev timing proves nothing: dev's database answers in under a millisecond, the brief took 67-112 ms there before the fix.)
- After his deploy: three timed calls to production under 2 s (the script `scratchpad/latency.mjs`, read-only).

**He reviews:** a new Claude Code chat's first lines show the brief. **Recovery:** the old hook keeps working against the new server and the new hook against the old one. **Ships as:** kaaga-setup 0.5.3 (his publish).

#### As built (Opus, 12-04 afternoon, on his "go stage 1")
**Measured first.** `backend/scripts/brief-profile.ts` makes every database query wait 75 ms (production's round trip, from the signed-in routes against `/healthz`) and times each reader alone, then the whole brief. Before: **3,966 / 4,100 ms** (production measured 4,357-4,540 ms). The cause: `getMirror` alone 2,879 ms, 77 queries, most of it its loop of six `weekSummary` calls one after another (`mirror.service.ts:116`); the brief used only the goals' paths from it. `workForBrief` and the threads ran after the batch, not in it.

| Reader (alone, 75 ms a query) | ms | queries |
|---|---|---|
| getToday | 626 | 29 |
| loadCoachRows | 585 | 28 |
| getMirror, before (no longer in the brief) | 2,879 | 77 |
| getMirror, after (weeks at once) | 1,061 | 39 |
| goalPaths (new, what the brief reads) | 339 | 5 |
| workForBrief | 425 | 5 |
| listSessions(14) | 427 | 7 |
| the other nine | 85-352 each | 1-10 |
| **whole brief, after** | **1,152 / 1,197** | 114 |

**Backend:**
- `goalPaths(userId)` (`mirror.service.ts`): the active goals' paths alone, 2 queries after the context; the brief reads it in place of `getMirror`. A test checks it equals `getMirror(...).goals[].paths` (a goal with two subjects, an archived topic left out, an archived goal absent: `tests/integration/mirror.test.ts`).
- `getMirror`'s six week summaries run at once (`weekSummary` only reads): `/api/mirror` and `get_standing` get faster too.
- `fullBrief`: the threads (`onMindOf`) and the work log (`workForBrief`) join the batch.
- `GET /api/brief` answers a `Server-Timing: brief;dur=<ms>` header (the total only, for anyone; the per-reader view is the profile script, not the header the plan named).
- Now bound by the pool: 114 queries over 10 connections at 75 ms is about 0.86 s at best. Slimming `getToday` / `loadCoachRows` (the brief uses only the coach rows' `recall`) is the next step only if production still shows over 2 s.

**Hook (kaaga-setup 0.5.3):**
- The start names the key (`keyLine`) whether or not the brief arrives; with the brief it is followed by "Where the user stands:" and the brief.
- The brief has its own client: one try (`noRetry`, new in `api.ts`), `BRIEF_TIMEOUT_MS` 8 s.
- The sweep runs in its own process (`hook.js sweep <id>`, `startSweep`) under `open/.sweep.lock` (`runSweep`; a lock over 5 min old is taken over); its calls wait 15 s. `main()` sets `KAAGA_HOOKS_SWEEP=detached`; `runHook` called directly (the tests) sweeps inline, under the same lock.
- `setup.ts`: SessionStart's limit 10 → 15 s (the same `npx kaaga-setup` run that brings this hook writes it). A start's worst case with a dead server is about 12 s by arithmetic (rules 2 × 2 s, the brief 8 s once, stdin up to 1 s; the sweep no longer counts), inside 15 s; not tested.
- **Exception to "always names the key":** a folder with the brief off (a work folder, or `brief: false` on the PC) still returns at the start with nothing but failed-close lines, as before (work folders stay silent by design). An agent's checkpoint there makes its own row; stage 5's union counts the overlap once.
- **Not changed, noted:** the brief marks the buddy's open questions shown when the server builds it; a brief the hook gives up on after the server built it loses them for that chat (as before; unlikely at ~1.2 s against 8 s). For the F2/F4 audit.

**Checked:** backend `tsc` clean; integration `mirror` + `brief` 4/4 (one new); unit 1,305/1,305 (`svg.test.ts` timed out once in the full run, passed alone). mcp `tsc` clean (src and tests); unit 326/326 in one run (3 new: a 3.5 s brief is waited for and asked once; a brief that never answers is asked once and the key is still told; two sweeps at once close a stale chat once and leave no lock). `dist` and `dist-next` built. **Smoke** (`backend/scripts/smoke-start-brief.ts`, dev, QA account, cleans up): the built hook's start answered in 798 ms with the key and the brief; a chat left open two hours earlier was closed by the detached sweep (20 min logged).

**Not checked:** production. After his deploy: `scratchpad/latency.mjs` three times, the brief under 2 s; after his publish and `npx kaaga-setup@latest`, a new chat's first lines carry the brief and his `hook.log` stops gaining "brief: no answer in time".

### Stage 2: time as spans (mcp, pure code, no behaviour change yet)

**New file `mcp/src/time.ts`** (pure functions, no I/O):
```ts
export type StampKind = 'p' | 'e' | 's';
export interface Stamp { at: string; k?: StampKind }            // no k: a stamp from before, counted as 'e'
export type Span = [fromSec: number, toSec: number];           // whole seconds since 1970
export const TURN_MAX_MS = 60 * 60_000;
export const GAP_MAX_MS = 5 * 60_000;
export const SPANS_MAX = 200;

/** The counted time of a chat: after a prompt the gap counts whole (≤ TURN_MAX), after an end or a start ≤ GAP_MAX. */
export function countedSpans(stamps: readonly Stamp[]): Span[];
/** Cut spans at each local midnight of this computer and at each change of what the chat is. */
export function dayPieces(spans: readonly Span[], parts: readonly ChatPart[], folderKind: FolderKind, startedAt: string): DayPiece[];
export interface DayPiece { day: string /* YYYY-MM-DD, this PC */; n: number /* 0 = the day's first stretch */; part: ChatPart | null; spans: Span[]; minutes: number; from: string; to: string }
/** At most SPANS_MAX: the two spans with the smallest gap between them become one, until they fit. Minutes are not changed by it. */
export function fitSpans(spans: readonly Span[]): Span[];
export const spanMinutes = (spans: readonly Span[]): number;    // Math.round(total seconds / 60)
```
- `dayPieces` keeps `splitSession`'s rules for parts (a change starts a stretch; the same thing twice in a row is one; a part "from the start" covers the start; the stronger word is kept: `hook.ts:465-480`) and adds the day: stretches are numbered per day (`n`), so a day with one kind is one piece with `n: 0`.
- `activeMinutes` and `splitSession` stay exported and unchanged for now (stage 4 removes their callers).

**Acceptance (unit, `mcp/test/unit/time.test.ts`):**
- p 10:00, e 10:40 → one span of 40 min (today: 5).
- p 10:00, e 12:30 → 60 min (the limit).
- p 10:00, p 10:10, e 10:25 → 25 min (a second message sent while the agent worked).
- e 10:00, p 12:00, e 12:02 → 5 + 2 min, two spans.
- stamps without `k` give exactly `activeMinutes`' answer (a property test over random stamp lists).
- 23:50 p, 00:20 e (this PC's clock) → two pieces, 10 and 20 min, on two days.
- build until 11:00, `/study` at 11:00, back to `/build` at 12:00, same day → three pieces `n` 0, 1, 2.
- 300 spans in → 200 out, the same first start and last end, `spanMinutes` of the input kept beside it.

**He reviews:** nothing (no behaviour change). **Recovery:** none needed.

#### As built (Opus, 12-04)
`mcp/src/time.ts` as specified (`countedSpans`, `dayPieces`, `partBounds`, `fitSpans`, `joinSpans`, `spanMinutes`, `localDayOf`), spans in whole seconds. One choice the plan left open: a span crossing a part change or a local midnight is **cut there** (each slice goes to its own day and part), where `splitSession` credited a whole gap to the part its end fell in. `test/unit/time.test.ts` 12/12, including 200 random stamp lists without kinds giving exactly `activeMinutes`. Nothing calls it yet.

### Stage 3: the server takes spans and picks the day's row (backend)

**Data:** migration `add_work_session_spans` (additive): `WorkSession.spans Json?` (an array of `[fromSec, toSec]`) and `WorkSession.timedBy SessionSource?` (`hook` or `agent`: who keeps this row's time; null = nobody, the row is one span by its end and minutes). No backfill.

**The door (`sessions.controller.ts zWrite`):**
```ts
spans: z.array(z.tuple([z.number().int(), z.number().int()])).max(400).optional(),
localDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),   // the PC's day for this row
tz: z.string().max(60).optional(),                                // the PC's zone (kept for a later use; not stored now)
retire: z.boolean().optional(),                                   // this row no longer exists on the PC
```

**The room (`upsertSessionByKey`):**
1. **Spans cleaned** (`services/learning/spans.ts`, new, pure): each `to > from`, sorted, overlapping ones merged, at most 200 (smallest gaps closed first), each within 36 hours of `startedAt`. A hook's `minutes` stay what it sent (clamped to 1440 as today). Stored with the row, `timedBy: 'hook'`. A hook's `startedAt` replaces a later one on the row (an agent's checkpoint may have made the row a few minutes into the chat; today `startedAt` never changes, `:489`).
2. **The day's row** replaces the agent-only roll at `:471-477`. `targetDay` = the hook's `localDay` when it is within one day of `dayOf(startedAt, ctx.tz)`, else that; for an agent, `ctx.today`. Read the row with the key as sent: if none, create it with `day = targetDay`; if its `day` is `targetDay`, write it; else the row is `dayKey(key, targetDay)` (read or created), carrying what the chat is from the first row as today (`carried`, `:526`). So a hook and an agent that send the same key on the same day write one row.
3. **A checkpoint never re-estimates a row the hook times:** when the row is `timedBy: 'hook'` and an agent's write sends no `minutes`, `minutes`, `endedAt` and `spans` are left as they are (today `estimateMinutes` adds up to 30 min and moves the end, `:494-495`).
4. **An agent's own rows keep no spans** (changed while building: spans stacked from successive estimates overlap one another, so their union undercounts the row's own minutes). Such a row gets `timedBy: 'agent'`, and stage 5 reads it as one span of `minutes` ending at `endedAt`, as it reads every row from before. A hook's later write to that row gives it spans and `timedBy: 'hook'`.
5. **`retire: true`** (hook only): delete the row when its `source` is `hook` and it has no topic and no `nextStep`; otherwise set `minutes: 0`, `spans: []`. Answer `{ retired: true }`.
6. `inferKind`: a key that starts with `ag_` is `build` like `cc_` (`:407`).
7. `serializeSession` returns `spans` (the app's Sessions sheet can say "alongside 2 other chats" in stage 5).

**Acceptance (integration, `tests/integration/sessions*.test.ts`):**
- hook PUT `cc_a` with `localDay` D1, then `cc_a` with `localDay` D2 → rows `cc_a` (D1) and `cc_a:dD2`; a second PUT for D2 updates the second row, minutes replaced.
- D2 sent first, then D1 → rows `cc_a` (D2) and `cc_a:dD1` (one row per day either way).
- an agent checkpoint on `cc_a` on day D2 after the hook's D2 row exists → the same row; its minutes and end untouched; its title and `nextStep` set.
- an agent's own row keeps no spans and is `timedBy: 'agent'`.
- `localDay` two days off `startedAt` is ignored (the server's own day is used).
- 300 spans → 200 stored; `to <= from` dropped; a hook's 1500 minutes → 1440, `cut` names it.
- `retire` deletes a hook-only row, zeroes a row with a `nextStep`.
- an older client's body (no spans, no localDay) behaves exactly as today (the existing sessions tests stay green).

**He reviews:** nothing visible. **Deploy:** additive migration (his deployment chat; production only on his word). **Recovery:** the column is unused by readers until stage 5; dropping it loses nothing but overlap knowledge.

#### As built (Opus, 12-04)
- Migration `20261204120000_work_session_spans` (additive: `WorkSession.spans Json?`, `WorkSession.timedBy SessionSource?`), applied on dev and on the test database.
- `backend/src/services/learning/spans.ts`: `joinSpans`, `fitSpans`, `cleanSpans` (joined, within 36 h of the row's start, at most 200; `cut` when something was dropped or joined to fit), `storedSpans`.
- The door: `spans` (≤ 400 pairs), `localDay`, `tz` (read, not stored), `retire`; a manual entry takes none of them.
- `upsertSessionByKey`: the day's row for an agent is today, for a hook its `localDay` when within a day of its start (`hookDay`), else the start's day; a hook naming no day never rolls (an older hook writes as before). A hook's spans are cleaned and stored with `timedBy: 'hook'`; an agent's write without minutes on a hook-timed row changes neither minutes nor end; a hook's earlier `startedAt` replaces a later one; `ag_` keys are build; the answer carries `spans` and `timedBy`.
- `retireSessionByKey` (PUT … `{ retire: true }`): only from a token with `source: 'hook'` (else 400); the day's row is found as a write finds it; a hook-only row with no topic and no next step is deleted, any other gets `minutes: 0, spans: []`.
- **Checked:** `tsc` clean; `tests/integration/session-spans.test.ts` 9/9 (new); `sessions` 12/12; ahead, buddy-memory, buddy-relay, easy-setup, personal-work, stand-take, tool-access all green; unit 1,305/1,305. `week.test.ts` "on Sunday it proposes next week…" fails, **and fails the same with these changes stashed**: it depends on the day it runs, not on this work.

### Stage 4: files that cannot be torn, and the worker that sends (mcp, kaaga-setup 0.6.0)

**4.1 Files per chat, in `~/.kaaga/open/`:**
| File | Written by | How | Holds |
|---|---|---|---|
| `<id>.json` | the hooks | whole, to a temp file then renamed over | what the chat is: key, cwd, project, startedAt, prompts, heads, firstPrompt, sessionTitle, dayTitles, asks, notesShown, pending, `ended` |
| `<id>.time.jsonl` | prompt, stop, start | one appended line a stamp: `{"at":"…","k":"p"}` | every stamp |
| `<id>.sync.json` | the worker only | whole, temp then rename | what was sent: per row `{ key, day, n, minutes, endedAt, hash, sentAt }`, `failures`, `failedAt`, `refused` |
| `<id>.kind.jsonl`, `<id>.words.jsonl`, `<id>.flush.json` | as today | unchanged | parts, words |
A reader skips a last line that does not parse. A `<id>.json` from 0.5.x with `stamps: [...]` is moved once: its stamps become lines without `k`, the array is dropped; one that is `logged: true` (already sent under the old keys) gets the key `cc_<id>:r<now>` once, so nothing sent before is written over.

**The first 48 hours after the upgrade** (the worker writes `open/.v2-since` on its first run): a chat file made by a resume, a compact or a prompt (not a fresh start) still gets a key of its own, `cc_<id>:r<now>`, as 0.5.x did. Without it, a chat that 0.5.x closed and logged earlier the same day and that goes on after the upgrade would send that day's row again holding only the new part. After 48 hours every chat is `cc_<id>`.

**4.2 The hooks (`runHook`):**
- `prompt`: append `{at, k:'p'}`; first prompt of a local day sets `dayTitles[day]` (the prompt's head, never in a work or brief-less folder); words and notes as today; then `wake()`.
- `stop`: append `{at, k:'e'}`; words as today; `wake()`.
- `start`: make `<id>.json` when missing (key `cc_<id>`, always; no `:r`); append `{at, k:'s'}`; the brief (stage 1); `wake(now)`.
- `end`: set `ended: true`; `wake(now)`. No send in the hook.
- `wake(force?)`: start the detached worker (`spawn(process.execPath, [hookJs, 'sync'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()`, the way `startFlush` starts a flush, `hook.ts:959`) when forced, or when `open/.sync-state.json`'s `lastRunAt` is older than 60 s at a stop, 5 min at a prompt. It costs one file read.

**4.3 The worker (`hook.js sync`, new `mcp/src/sync.ts`):**
1. Take `open/.sync.lock` (as `takeLock`, `hook.ts:811`; a lock over 2 min old is taken over). Write `lastRunAt`.
2. For each `<id>.json`: read the rule as `close` does today (`hook.ts:1016-1019`). Not allowed or off: remove the chat's files. A new folder still unanswered: wait (drop after 14 days, one log line), as today.
3. Words: what `close` does today for a chat that has ended or been quiet 30 minutes (`:1023-1035`): flush, hold or drop. Unchanged logic, moved.
4. Time: `countedSpans` → `dayPieces` → for each piece with at least `KAAGA_HOOKS_MIN_MINUTES` (2): the body below; send it when its `hash` (minutes, end, spans' count, kind, title, commits) differs from `<id>.sync.json`. The 2-prompt rule is gone.
```ts
PUT /api/sessions/by-key/<key>           // key: cc_<id>, or cc_<id>:s<n> for the day's n-th stretch (n > 0; `:s`, never 0.5.x's `:k<i>`, so a chat that crosses the upgrade cannot write over an old row)
{ source: 'hook', kindIfNew: 'build', project, localDay: piece.day, tz,
  startedAt: piece.from, endedAt: piece.to, minutes: piece.minutes, spans: fitSpans(piece.spans),
  titleIfNew,                              // dayTitles[day] ?? sessionTitle ?? firstPrompt; the folder's name in a work folder
  details: { branch, commits },            // that day's commits: git log <head>..HEAD --since=<day 00:00> --until=<next 00:00>; none in a work folder
  projectKind?, chatKind?, kindBy? }       // as today
```
5. A row in `<id>.sync.json` that no piece makes any more (a chat marked "from the start" after the fact): `PUT … { source:'hook', retire: true, localDay }`, then forget it.
6. Refusals as ECOSYSTEM_AUDIT_PLAN rule 2, per row: a 4xx (not 408/429) → the next run sends that row bare (no title, no commits, no spans); refused bare → `~/.kaaga/failed/<key>-<day>.json`, told once at the next start (the code exists: `keepFailed`, `failedLines`, `hook.ts:1157-1194`). The server away: tried at every run, 14 days.
7. Remove a chat's files when every piece is sent, no words wait, and its last stamp's local day is two days past (a chat resumed the same or the next day must still have its stamps, or its day's row would shrink).
8. `hook.log`: one line per failure as today; one line `sync: sent 3 rows of 2 chats in 2.1 s` only when `KAAGA_HOOKS_DEBUG=1`. The worker cuts the log to its last 2,000 lines when it passes 1 MB (it grows without limit today, `hook.ts:282-289`).

**4.4 Telling him when it is not working:** the start hook adds one line for the agent when `.sync-state.json` shows no successful run for 24 h while time waits: "Kaaga has not been able to send <N> h of time since <day>: <the last reason>. Tell the user in one line." Once a day (`askedToday('sync-stuck')`).

**4.5 Removed:** `close`, `sweep`, `worthLogging`'s prompt rule, the `:r` and `:k<i>`-per-close keys, `SESSION_MINUTES_MAX` 600 (a server that old is gone). `newOpenSession` loses `resumed`.

**4.6 The clock files** (`~/.kaaga/times`) are untouched (D7): `log_work` and the reminders read them as today.

**4.9 The last 14 days, rebuilt once (his yes, 12-04).** On its first run after the upgrade (no `open/.v2-rebuilt`), the worker reads `~/.kaaga/times/<project>/<day>.jsonl` for the 14 days before the upgrade day. Each line is a prompt (`p`) or a reply's end (`end: true` → `e`) of a chat (`sid`). Per chat and day it makes spans by D1 and sends one row: key `cc_<sid>` with `localDay` (the server picks or makes the day's row, stage 3.2), `spans`, `minutes`, `source: 'hook'`, `project` from the folder, `chatKind` as the folder's (the clock does not keep `/study` parts). The server replaces the minutes of a row that already exists under that key or its day key, so the old row of that chat and day is corrected, not doubled. Rows the old hook wrote under `:r<time>` or `:k<i>` keys for those days hold the same time: the worker sends `retire: true` for each such key the server lists for that chat (a new read route, `GET /api/sessions/keys?prefix=cc_<sid>`, the user's own rows, hook rows only), so that day keeps one row. **Only rows without spans are retired** (every 0.5.x row has none; everything 0.6.0 writes has them), never by the key's shape. The parts (`/study`, `/work`) come from `open/<sid>.kind.jsonl` when it is still there (kept 14 days), else the folder's kind. A day whose clock file is gone stays as it was. One line in `hook.log` with the days and rows rebuilt; then `.v2-rebuilt` is written. Tests: a clock file of two chats on one day and the old rows `cc_a`, `cc_a:r1`, `cc_b:k1` on the fake server → after the run, one row per chat with the clock's whole-turn minutes, the `:r1` and `:k1` rows retired.

**4.7 An older server** (no `spans`, `localDay`, `retire`): `putSession` already resends without the newer fields when the 400 names an unknown key (`hook.ts:1197-1209`); add the three names to its list. Without `localDay` the server files the row by `startedAt` as today; a second day's row then needs its own key, so the worker sends `cc_<id>:d<day>` itself for a day that is not the chat's first when the server did not take `localDay` (kept in `server.json` beside `capture`).

**Acceptance (unit with the fake server of `mcp/test/unit/hook-refusals.test.ts`, plus `sync.test.ts`):**
- a chat of 6 turns over 40 min: a PUT exists after the first reply whose end is over a minute after the worker's last run (and after each later such reply); after the last, the row's minutes are the whole 40; no PUT ran inside a hook (the hook returned before the fake server answered).
- one prompt, a 30-minute reply → a row of 30 min (today: none).
- a chat across this PC's midnight → two PUTs with two `localDay`s and each day's own commits and title.
- 200 concurrent appends from two processes to `<id>.time.jsonl` → 200 lines read back; a torn last line is skipped; `<id>.json` is never read half-written (write-then-rename).
- the window closed with no SessionEnd, no other chat started: the time up to the last reply is on the server (sent after that reply or by the next `wake`).
- the server away for the whole chat, back the next day: one run sends every day's row.
- a refused row goes bare, then to `failed/`, told once; other rows of the same chat still go.
- `/work all` typed late in a chat that had two stretches that day → the second row is retired, the first re-sent as work.
- a 0.5.2 file with `stamps`, `endedAt` and `failures` is moved and sent in full; one with `logged: true` continues under a new key and its old rows are not written again.
- two workers started at once: one sends, the other leaves at the lock.
- the 14-day rules (unanswered folder, unsent words, server away) hold as before.
- every existing hook test either passes or is rewritten to the new flow with the same promise (list each in "As built").
- **Smoke:** the built `dist/hook.js` against the dev backend with `KAAGA_HOOKS_HOME` on a temp folder (as `backend/scripts/smoke-hook-refusals.ts`): a start, three prompt/stop pairs with a moved clock, no end → the row is in the dev DB with spans.

**He reviews:** in a real chat, Home › Today so far grows while the chat is open (within a reply or two); `~/.kaaga/hook.log` the next morning. **Recovery:** `npx kaaga-setup@0.5.3` puts the old hook back; files written by 0.6.0 hold `stamps` in a side file the old hook does not read, so the chats open at that moment lose their unsent time: say so before a roll-back, and run the worker once first (`node hook.js sync`).


#### As built (Opus, 12-04 afternoon; kaaga-setup 0.6.0, not published)
- **Files** as 4.1: `<id>.time.jsonl` (one appended line a stamp, `k` p/e/s), `<id>.json` written to a temporary file and renamed over (`writeSession`), `<id>.sync.json` (the worker's record per row: hash, sent, failures, refused, given up), `open/.sync-state.json`, `open/.v2-since`, `open/.v2-rebuilt`. A 0.5.x file's `stamps` move to the lines once (`moveStamps`, no kind: counted the old way); a 0.5.x `logged: true` file is words only, and a prompt on it opens a `:r` part (as 0.5.2).
- **Hooks:** start, prompt, stop and end append a stamp and wake the worker (`wake`: always at a start and an end; after a reply when its last run is over 60 s old; at a prompt when over 5 min). `main()` sets `KAAGA_HOOKS_SYNC=detached` (its own process, `hook.js sync`, 15 s per call); `runHook` called directly (the tests) runs it inline. A chat's first prompt of each local day becomes that day's title (`dayTitles`). `close`, `sweep`, `runSweep`, `startSweep` and the 2-prompt rule are gone; a chat keeps `cc_<id>` for its life, except a resumed or re-created chat in the 48 hours after this PC's first 0.6.0 run (`resumeKeyed`).
- **The worker** (`runSync`, `syncChat`): one at a time under `open/.sync.lock` (taken over after 5 min); per chat, `countedSpans` → `dayPieces` → one PUT per day stretch (key `cc_<id>`, or `cc_<id>:s<n>` for a day's later stretch) with `localDay`, `tz`, `spans`, the day's commits (`git log --since/--until` that day) and title; sent again only when its hash changes. Rule 2 per row (refused → bare next time → refused bare → `failed/`, told once); the server away: kept 14 days; a server older than stage 3 (it refuses `spans`/`localDay`/`tz` as unknown keys) is **waited for, never given up**. A stretch that no longer exists is taken back (`retire`). Words of a chat that ended or has been quiet 30 min are flushed, held or dropped as `close` did. A chat's files go when everything is sent, no words wait, and its last stamp is two days past.
- **Told:** time unsent for a day → one line to the agent at a start, once a day (`stuckLine`). `hook.log` cut to its last 2,000 lines past 1 MB (`capLog`).
- **4.9, by hand and once** (`rebuildOnce`, his yes; changed after review: it changes past rows and a hook-only row it takes back is deleted, so it never runs on its own): `node ~/.kaaga/app/node_modules/kaaga-setup/dist/hook.js rebuild --dry` prints, per day, the rows it would send (key, minutes, kind) and the rows it would take back (with who wrote them); `… hook.js rebuild` does it and writes `open/.v2-rebuilt`. The last 14 days of `~/.kaaga/times` (chats not open on this PC), whole turns, `/study`/`/work` parts from `open/<sid>.kind.jsonl` when still there, one row per chat and day under `cc_<sid>` with `localDay`, the project as the chat's own row names it (the clock's folder names are file-safe: a key with spaces is matched back through the rules); that chat's rows on that day **without spans** are taken back whoever wrote them first (the server deletes only hook-only rows and zeroes the time of any other). Backend `GET /api/sessions/keys?prefix=` (the user's own rows: key, day, source, whether it has spans, its project; a token with read). **Whether friends' PCs get it at all is his call** (his yes was about his own numbers).
- **The worker stays light:** a chat whose time and kind files have not changed since its last send, with nothing pending, is skipped before any git call (`seen` in `<id>.sync.json`).
- **Removed from the plan:** 4.7's fallback of sending `:d<day>` keys to an older server (the older server is waited for instead); so **0.6.0 must be published after the backend with stage 3 is deployed**.
- **Checked:** mcp `tsc` clean (src and tests); unit **345/345 in one full run**: the hook files rewritten to the new model (hook, hook-refusals, hook-kinds, hook-nudge, hook-words, hook-numbered, easy-setup), new `test/unit/sync.test.ts` 6/6 (a one-message 30-minute chat is a 31-minute row; a torn stamp line is skipped; `/study all` after three stretches takes back the third; a day without a send is told once; the rebuild only by hand: a dry run lists and changes nothing, the real run sends whole turns and takes back the old `:r1` (hook) and `:k1` (agent-first) rows, once; the older server's real words "Unrecognized keys: …" waited for; the log cap). Backend: `GET /api/sessions/keys` test (10/10 in `session-spans`), unit 1,305/1,305, doors 8/8, agent-access 23/23. `dist` and `dist-next` built (0.6.0). **Smoke** (`backend/scripts/smoke-worker.ts`, dev, QA account): the built hook's stop answered in ~120 ms, the worker in its own process put the row on the server with its spans, its day and `timedBy: hook`, with no SessionEnd.
- **Timing as built:** a reply sends when the worker's last run is over a minute old, so a first reply within a minute of the start's run is sent at the next hook event (the smoke had to make the last run older to see it at once).
- **Ships with stage 5, not before** (review): alone, 0.6.0 counts whole agent turns, so each parallel chat's hours go up while the readers still add rows: the 3 h + 3 h + 3 h he reported would get worse. Order: one backend deploy (stages 1, 3, 5; migration `20261204120000_work_session_spans`), then publish 0.6.0 (0.5.3 is skipped), then `npx kaaga-setup@latest`, then the rebuild's dry run on his PC, read with him, then the rebuild.
- **Not checked:** a real Claude Code chat on his PC (needs his publish); concurrent appends from two real processes (appends of one short line are atomic on Windows and Linux; a torn line is skipped either way).

### Stage 5: true hours everywhere (backend, then the app)

**5.1 One place for the arithmetic, `backend/src/services/learning/spans.ts`:**
```ts
export const rowSpans = (r: { spans: unknown; startedAt: Date; endedAt: Date | null; minutes: number | null }): Span[];   // stored spans, else one span ending at endedAt (or starting at startedAt), minutes long
export const clockMinutes = (rows: readonly RowWithSpans[]): number;                                                       // the union's length, rounded
export const clockMinutesBy = <K extends string>(rows: readonly RowWithSpans[], keyOf: (r) => K | null): Map<K, number>;    // a union per group
export const alongside = (row: RowWithSpans, rows: readonly RowWithSpans[]): number;                                       // how many other rows overlap this one by 5 min or more
```
**5.2 Every reader that adds minutes over rows uses it.** The full list is §4: 27 places, each with its change. The rule: a total over a set of rows = `clockMinutes` of that set; a breakdown = `clockMinutesBy`; a single row's own minutes stay its own; an answer with minutes per kind also carries `total`, and nothing adds kinds to make one. Every query in §4's sources (S1-S9: `listSessions`, `listProjects`, `loadWeekActivity`, `getMirror`, `getStand`, `loadCoachRows`, `monthFacts`, `listWork`) selects `spans`, `startedAt`, `endedAt` beside `minutes`. Order of work: `spans.ts` and its tests; #1 (it feeds #2, #3, #22, #25); #13-14 (the stand feeds #15-20); #5-6; #24; #4, #9-10, #21, #23; then the app's three files and the three MCP texts.

**5.3 What the app says** (per §5.1's answer; written here for the recommended way):
- A day's total, a week's, "Today so far", the heat map's shade: the union.
- A breakdown beside a total (the heat map's tooltip, the work log's projects, Where you stand's Personal / Work): each part's own union; when the parts add up to more than the total, the line ends "· in parallel".
- The Sessions sheet: a row that ran beside others says "alongside 2 other chats".
- Week targets counted in minutes ("Study about 15 hours"): the union of the rows that count for it.
- What the AI is told (the brief's recent sessions, the buddy's night and pulse, the coach's evidence): day and week totals by the union; a per-project list keeps each project's own time with "(in parallel)" when it applies.

**Acceptance:**
- unit (`spans.test.ts`): three rows covering the same 3 h → 180; two rows half overlapping → the union; a row without spans and 60 minutes ending 12:00 → 11:00-12:00; a row with no minutes → nothing; `clockMinutesBy` per project gives 180 each and the total stays 180.
- integration, per reader in §4: the QA account with three parallel hook rows on one day: the day's total is 180 on Home's list, the heat map, Where you stand, the work log, the week target and the brief (one assertion each).
- the app (Playwright, the QA account, screens from 898): Today so far, the heat-map tooltip and the work log of that day, both themes, laptop and phone.

**He reviews:** the screenshots; his own Home after the deploy. **Deploy:** backend then frontend (Vercel on his push). **Recovery:** the readers fall back to plain sums when a row has no spans, so older days read as before, a little lower where rows overlapped.

#### Progress (Opus, 12-04 afternoon)
- **Built:** 5.1's arithmetic in `backend/src/services/learning/spans.ts` (`rowSpans`, `clockMinutes`, `clockMinutesBy`, `alongside`), `tests/unit/learning/spans.test.ts` 5/5 (three chats over the same three hours: 180 for the day, 180 for each project; an old row and a new one over the same hour: 60).
- **Readers built (Opus, 12-04 evening, his "commit and go on with the readers"):**
  - **#1-3, `listSessions`:**
    - Each day has `minutes` per kind (each kind's union), a `total` (the day's union), and `progress: { minutes, total }` when it is asked with the progress lens (the `GET /api/sessions` controller passes it).
    - Each session carries `alongside`.
    - Home's "Today so far" reads `progress` and says "3 h · build 2 h, study 2 h, in parallel" when kinds overlap. The Sessions sheet's day reads `total`, and a row says "alongside 2 other chats".
  - **#4, `listProjects`:** `minutes28` per folder by `clockMinutesBy`.
  - **#5-6, `week.service.ts`:**
    - A minutes target counts `clockMinutes` of its rows.
    - `weekSummary` has per-kind unions and `total`.
    - Home's week line (#7) and `get_week` (#8) read `total`. `get_week` prints "5 h logged (study 4 h, practice 1 h 30 min, some at the same time)".
  - **#9-12, `pace.ts`:**
    - `weeklyMinutes` takes rows and gives per-kind unions and `total` per week.
    - A finished topic's minutes are `clockMinutes`.
    - `get_standing` prints each week's `total`.
  - **#13-15, `stand.ts`:**
    - `StandSession` carries the row's time.
    - `measures` and `standDays`: kinds, areas, places, the day and the window are each their own union.
    - A day "with 30 min" is judged by its union.
    - The verdict: "all of it X" only when no other kind had time; the personal/work split ends "(some of it at the same time)" when it adds up to more.
  - **#16-19, the app:** no arithmetic. The heat map's tooltip (`dayWords`) ends the places with "· in parallel" when they add up to more than the day.
  - **#20, `take.ts`:** `time_by_kind` says "(some of it at the same time; the total counts it once)".
  - **#21, the coach:** the record has per-kind unions and `total`; `check.ts` reads `total`.
  - **#22, buddy signals:** each day has the list's per-kind unions and `total`; the week's minutes are added from day totals; top projects come from `clockMinutesBy`. Part of day stays a share of rows.
  - **#23, `chapter.ts`:** month facts have per-kind and per-project unions and `total`; a year adds its months' totals (an older stored month falls back to its kinds added).
  - **#24, `listWork`:** minutes per project per day by `clockMinutes`.
  - **#25, `list_sessions`:** prints the day's `total` and "(some at the same time)", and "alongside N other chats" per session.
  - **#26-27:** follow #5.
  - **Every source selects `key`, `spans`, `startedAt`, `endedAt`.** Every MCP text falls back to adding the kinds when an older server sends no `total`.
  - **The rule for a row without spans, widened while building (amends D5, 5.1 and F1).** F1 keyed "typed entry" on "no key". The `mirror` and `personal-work` tests showed agents' keyed rows also claim minutes ("40 min" written in one checkpoint, with start = end = the write). Such rows were stacked at their end and undercounted.
    - A spanless row is now **placed** as `[endedAt − minutes, endedAt]` only when that span fits inside its own life (it does not begin before `startedAt`, 2 minutes of slack). Its minutes are then elapsed time: a 0.5.x hook row, or a checkpoint the server estimated.
    - Every other spanless row is **added**: claimed minutes, a typed entry, a row with no end.
    - So an estimated `s_` checkpoint beside the hook's `cc_` row still counts once, and two claimed rows written at once count both.
    - Both tests pass **unedited**.
    - **Left as is (rare):** two long-lived keyed rows checkpointed at the same instant with claimed minutes that fit their lives would still merge.
  - **5.3's per-project "(in parallel)":** `listWork` marks a project `parallel` when its time and the rest of the day's overlap. The night's `<work_yesterday>`, the brief's work (`inParallel`) and `get_work_log` say "(in parallel)". Where you stand › Building/Work shows a day "3 h · in parallel".
  - **The Building verdict:** "all of it on X" only when one project had time; projects that overlapped give "on 3 projects, some at the same time" (it said "all of it on notes-tool" for three parallel projects).
- **Tests:**
  - New `backend/tests/integration/true-hours.test.ts`. Three chats in three folders over the same 3 hours, plus a second chat in one folder for the last hour, give 180 on: the day's list (with `progress`), `alongside` 3, the heat-map day and its places, Where you stand's week, a minutes target, the brief's week, each folder's `minutes28`, and the work log's folder.
  - mcp: `get_week` and `list_sessions` texts.
  - `coach/check.test.ts`: its fixture gains `total`.
- **Screens 898-906** (`recollect/tests/shots/true-hours.mjs`, the QA account seeded by `backend/scripts/seed-parallel-qa.ts`; `--remove` takes the rows away):
  - Today so far "3 h build" (three parallel 3 h chats; it was 9 h);
  - the Sessions sheet "Today 3 h", each row "alongside 2 other chats";
  - the heat map's tooltip "3 h (notes-tool 3 h, shop-app 3 h, travel-blog 3 h · in parallel)";
  - dark and light at 1536, dark at 390. The dev backend was restarted to serve it.
  - **907-911** (`recollect/tests/shots/true-hours-work.mjs`): Where you stand › Building, "Fri 4 Dec · 3 h · in parallel" with each project's own 3 h, dark and light at 1536 and 390; Home's line in light at 390.

### Stage 6: Antigravity's hooks, time only (mcp, with stage 4's worker)

**Parked by his word (12-04 evening): "hold on the Antigravity for now, we will build it later".** 0.6.0 ships without it; when it comes back it starts with 6.0's check and ships as 0.6.1.

**What Antigravity gives** (Google's hooks page, read 12-04; two write-ups from July and September report differences, so step 6.0 checks the real thing):
- Events: `SessionStart` (once a conversation), `PreInvocation` and `PostInvocation` (around **each model call**, many a turn; `invocationNum` counts from 0), `PreToolUse`, `PostToolUse`, `Stop` (the turn's loop ended; `fullyIdle` false while background work still runs). **No session end, no "message sent" event.**
- stdin JSON: `conversationId`, `workspacePaths[]`, `cwd`, `transcriptPath`, `lastUserInput`, `modelName`, `hookEventName` (the two write-ups found `hookEventName`, `cwd` and `lastUserInput` missing in the IDE: so the event is passed as an argument and the folder is `workspacePaths[0]`).
- stdout JSON: `Stop` must print a decision (anything but `"continue"` lets it stop); `SessionStart` may print `injectSteps` (a system message added to the conversation).
- Config: `~/.gemini/config/hooks.json`, `{ "<name>": { "SessionStart": [ {type:"command", command, timeout} ], "PreInvocation": [...], "Stop": [...] } }` (flat lists for these three). A handler's limit is 30 s by default. The hook's environment is cut down (read the config from files, as we do).

**6.0 Check first (30 minutes, his Antigravity, he sends two messages):** `setup` is not touched yet; a throwaway `hooks.json` entry runs `node scratchpad/agy-probe.mjs <Event>` which appends the event, the time and the stdin to a file. Read off: is `conversationId` there; `workspacePaths`; does `invocationNum` return to 0 at each user message; does `Stop` fire once a turn; how long one call adds; does `os.homedir()` work; how Windows runs the command (quoting). Write the answers into this spec before building. **If `invocationNum` does not mark a turn's first call:** the turn starts at the first `PreInvocation` after a `Stop` (kept in the chat's file).

**6.1 Build:**
- A small entry of its own, `dist/agy.js <Event>` (the hook's file imports everything at load): it reads stdin, and for `PreInvocation` with `invocationNum > 0` (or not the first after a `Stop`) prints `{}` and exits; only otherwise does it `import('./hook.js')`. Then map: `SessionStart` → start (key `ag_<conversationId>`, cwd `workspacePaths[0]`; prints `{"injectSteps":[{"systemMessage":{"systemMessage":"<the key line>"}}]}`, and the brief's text when it arrives within 8 s and the folder is one that gets a brief); the turn's first `PreInvocation` → a `p` stamp; `Stop` with `fullyIdle` not false → an `e` stamp, prints `{"decision":"stop"}`. Folder rules, the new-folder question (as the injected message), the clock files: the same code paths as Claude Code's. No words.
- `setup.ts`: writes the `kaaga` entry into `~/.gemini/config/hooks.json` (merging: other names are kept; a backup like `writeMcpFile` makes), removes it on `remove`; the done line says "Antigravity: tools, time hooks, skills".
- Server: `agentName: 'Antigravity hook'`; `ag_` keys are build (stage 3.6).
- The agent's own `checkpoint` in Antigravity: it is told the key by the injected line, so it writes the hook's row (stage 3.2). When the injection does not reach it, its `s_` row overlaps the hook's and stage 5 counts the time once.

**Acceptance:** unit: the three events with the page's sample payloads make a chat file, stamps and, through the worker, one row; `invocationNum` 3 exits without touching a file; `setup` merges into a `hooks.json` that has someone else's hooks and removes only its own. Real: one Antigravity chat of three messages on his PC → a row on dev with the right folder and minutes within 1 of a stopwatch.

**He reviews:** that row; that Antigravity does not feel slower (the probe's number). **Recovery:** `npx kaaga-setup remove --tools antigravity` (or deleting the `kaaga` entry) takes the hooks away. **Ships as:** 0.6.0 with stage 4 when 6.0's answers allow, else 0.6.1.

### Stage 7: two days of real use, then "As built"
On his word, a read-only look at his production rows for those two days against the PC's clock files (`~/.kaaga/times`): every day's union within 10% of the clock's spans; no chat with stamps and no row; `hook.log` without new kinds of lines. Findings go into this spec; the STATE and the ECOSYSTEM_AUDIT_PLAN pointers are updated.

## 4. Every place that adds minutes (stage 5's work list)

From a read of the whole code on 12-04: 27 places add `WorkSession.minutes` over rows; none merges overlap (only the PC's clock does, `mcp/src/hook.ts:613-624`, per project). There is no stacked chart; several texts and totals add the kinds to make a total. B = `backend/src`, F = `recollect`, M = `mcp/src`.

**The shape rule for stage 5:** wherever an answer carries minutes per kind (or per area, per place), it also carries `total`, the union of all its rows; each kind's own figure is the union of that kind's rows. Nothing downstream adds kinds, areas or places to make a total. With way A (§5.1) a part is never more than its total; the parts together may be.

| # | Where (source → what adds) | What it shows | Change |
|---|---|---|---|
| 1 | `B/services/learningDb/sessions.service.ts:783-790` `listSessions` | `days[]`: minutes per kind a day (`GET /api/sessions`; lens `all` from the controller, the progress lens from the brief and the buddy's signals) | per-kind unions; add `total`; add `progress: { minutes, total }` (the same under the progress lens) so the app need not add rows itself |
| 2 | `F/components/learning/home/TodaySoFar.tsx:75-78` | Home "Today so far: 50 min study · 2 h build" (adds today's rows after the lens) | read today's `progress` from #1 |
| 3 | `F/components/learning/home/TodaySoFar.tsx:104` | each day's total in the Sessions sheet (adds the kinds) | read `total`; a row says "alongside N other chats" (`alongside`) |
| 4 | `B/.../sessions.service.ts:835-841, 856` `listProjects` (`groupBy … _sum`) | "X in 4 weeks" per folder, Settings › Tracking | `findMany` + `clockMinutesBy(project)` |
| 5 | `B/services/learningDb/week.service.ts:100` `countProgress` | a minutes target's progress and whether it is done (Home's This week, `get_week`, the brief, the coach, next week's carry-over) | `clockMinutes` of the rows in its scope |
| 6 | `B/.../week.service.ts:154-155` `weekSummary` | a week's minutes per kind | per-kind unions + `total` |
| 7 | `F/components/learning/home/Suggested.tsx:39` | "3 of 4 targets · 6 h logged" | read `total` |
| 8 | `M/tools/week.ts:62-63` `get_week` | "Week before …: study 3 h, build 2 h" | print `total`, then the kinds |
| 9 | `B/services/learning/pace.ts:87-89` `weeklyMinutes` | minutes per week per kind, 6 weeks (`get_standing`) | per-kind unions + `total` (it must be given rows with spans, not sums) |
| 10 | `B/services/mirror/mirror.service.ts:94`, `pace.ts:95-98` | minutes per finished topic | `clockMinutes` per topic |
| 11-12 | `M/tools/mirror.ts:28, 61-62, 76` `get_standing` | weeks' hours (adds the kinds) | read `total` |
| 13 | `B/services/learning/stand.ts:197-205, 264-268` `measures` | per window: minutes per kind, `totalMinutes`, `minutesByArea`, per place, days with 30 min | unions per kind, area and place; `totalMinutes` = the union of the window (per day, then added: days do not overlap); a day has 30 min by its union |
| 14 | `B/services/learning/stand.ts:498-517` `standDays` | each of 364 days: total, by kind, by area, top 3 places (the heat map, the wave, the lists) | the same per day; `stand.service.ts:129-131` passes each row's spans (`rowSpans`) |
| 15 | `B/services/learning/stand.ts:386-399, 442-445, 468-475` verdict lines | "6 h 20 min logged … most of it study", "4 h personal, 2 h work" | follow #13; when personal + work is more than the total, the sentence ends "(some of it at the same time)" |
| 16-19 | `F/lib/learning/stand.ts:79-91, 118, 132-137`, `StandWave.tsx:125-175`, `MirrorPage.tsx:355-389`, `YearCard.tsx:106`, `Sidebar.tsx:236` | the wave, its header, the Work and Building lists, the heat map's shade and tooltip | no arithmetic change (they add days, which do not overlap, or read a day's parts); the tooltip's places end "· in parallel" when they add up to more than the day (`dayWords`, `F/lib/learning/stand.ts:144-153`) |
| 20 | `B/services/mirror/take.ts:57-61, 86-115` | the numbers "Ask your buddy" gets about where you stand | follows #13-14 |
| 21 | `B/services/coach/evidence.ts:265-276`, `check.ts:48` | the weekly coach's minutes per kind | per-kind unions + `total`; `check.ts` reads `total` |
| 22 | `B/services/buddy/signals.ts:70-72, 86, 90-96, 132-133, 141` | the buddy's 14 days: per day per kind, this week against the one before, part of day, top projects | from #1's unions; top projects by `clockMinutesBy(project)`; part of day stays a share of rows (not a total) |
| 23 | `B/services/buddy/chapter.ts:94-99, 116-118, 221-231` | the month's and year's hours per kind and top projects (it reads by `startedAt`) | unions per kind and project + `total` for a month; a year still adds its months (they do not overlap) |
| 24 | `B/services/buddy/work.ts:993, 1001` `listWork` | minutes per project per day beside the work log (the You page, `get_work_log`, the brief's work, the night's `<work_yesterday>`) | `clockMinutesBy(day + project)`: two chats in one folder at once are counted once |
| 25 | `M/tools/record.ts:343-345` `list_sessions` | "Mon 30 Nov · 3 h: study 2 h, build 1 h" (adds the kinds) | print `total` |
| 26-27 | `M/tools/record.ts:145`, `M/tools/week.ts:40`, `F/components/learning/home/ThisWeek.tsx:20` | a target's "0/900 minutes" | follow #5 |

**No change:** a single row's own minutes (the brief's recent sessions, the pulse's "logged 40 min", the Sessions sheet's rows, checkpoint's answer); everything that counts days, not minutes (coverage, active days, rhythm); the PC's clock (`log_work`, the reminders).

## 5. His calls

**His answers (12-04):** 5.1 = **A**. 5.2 = **60 minutes** ("keep 60"). 5.3 = **yes, rebuild the last 14 days** from the PC's clock (confirmed: "yes recalculate 14 days"); stage 4 builds it (one run of the worker after the upgrade, rows for those days sent with spans, replacing the old rows of those chats: see 4.9).

### 5.1 When chats overlap, what does a project's own figure show?
- **A (chosen): its own time.** Three projects in parallel for 3 hours: the day says 3 h; each project says 3 h, "in parallel". Every figure is true on its own: "Study about 15 hours" counts the hours a study chat was running, and a work folder's hours are the hours work was going on.
- **B: the overlap is shared out.** Each project gets 1 h, so the parts add up to 3 h. Tidy sums, but a study target fills at a third of the speed while two other chats run, and a work day reads shorter than it was.

### 5.2 The limit on one turn: 60 minutes
A reply that takes longer than 60 minutes counts 60 (a prompt sent before leaving the desk, a laptop closed mid-turn). Lower (30) undercounts long builds he watches; higher (120) counts more of an unwatched run.

### 5.3 The last 14 days
The PC's clock files hold every turn of the last 14 days with its kind. The worker could rebuild those days' rows once (whole turns, spans), which **raises** past days' hours and makes past parallel days true. Default: **no**, only time from 0.6.0 on is counted the new way; older days stay as logged, and their overlap is estimated from each row's start, end and minutes.

## 5a. Why hooks keep the time, and the agent keeps the meaning (his question, 12-04)
- **The agent alone cannot keep time.** A `checkpoint` happens when the model remembers it; its minutes are a guess (the first write at most 45, each later one at most 30 more, `sessions.service.ts:61-65`); a chat where it never calls logs nothing; every call costs tokens. It stays the only way in claude.ai and ChatGPT (no hooks there) and it stays the way a row gets its title, next step, topic and what was learned.
- **A hook is run by the tool, not by the model:** every prompt and every reply's end, with the real time, at no token cost. The faults of 11-27..12-04 were in what we did inside the hook (the network, one send at the close), not in the idea. Recording locally and sending in the background is how editor time trackers have worked for years.
- **So:** hooks own the clock wherever a tool has them (Claude Code, Antigravity; Cursor when one can be tested); the agent's checkpoint adds the meaning to the same row (stage 3.2) and is the clock only where there are no hooks.
- **What must hold for other people's PCs** (each is an acceptance line above): a hook adds under 100 ms and never fails the tool (it exits 0 whatever happens); nothing is lost offline (files first, sends later, 14 days); a send can be repeated without adding time; a failure is told to the person within a day; removing it is one command.

## 5b. Space on the PC and the server
| What | Size | Kept |
|---|---|---|
| `<id>.time.jsonl` | about 45 bytes a stamp, two a turn: a heavy day of 200 turns is 18 KB a chat | until the chat has been quiet two days and everything is sent |
| `<id>.json`, `.sync.json`, `.kind.jsonl` | under 2 KB each | with the chat |
| words files | as today | sent and dropped; 14 days at most |
| the day's clock (`~/.kaaga/times`) | 269 KB on his PC for 14 days | 14 days (as today) |
| `hook.log` | 36 KB in two weeks on his PC; **no limit today** | stage 4 adds one: past 1 MB it is cut to its last 2,000 lines |
| the app itself (`~/.kaaga/app`) | 26 MB | replaced at each setup |
| a server row | one per chat per day; its spans at most 200 pairs (about 4 KB), usually under 0.5 KB | as rows are today |
No process stays running: a hook lives for a fraction of a second, the worker for the few seconds of its sends.

## 6. Costs and risks
- **No AI spend.** Six Opus sessions; stage 4 is the large one (the hook's time half is rewritten: about 400 lines out, 500 in, the hook tests reworked).
- **A send after every reply:** one `PUT` per chat per 5 minutes at most; the row write runs about 15 queries (measure it in stage 3; if a hook row's write takes over 500 ms on production, give hook writes a short path that skips the path and weak-spot reads).
- **Numbers change on the day 0.6.0 lands:** days get longer where agent turns were long (D1) and shorter where chats ran in parallel (D5). Say so to him in the stage 5 hand-over.
- **Model judgement:** none. Everything here is code; the only text an AI reads that changes is the totals it is handed.


## 7. Review (Fable, 2026-12-04): stages 1-4 and stage 5's union

_A code review only, on his order: the uncommitted diff of both repos was read against this plan; no test, build, smoke or server was run and no source file was changed. Line numbers are of the working tree on 12-04. H = `mcp/src/hook.ts`, T = `mcp/src/time.ts`, S = `backend/src/services/learningDb/sessions.service.ts`, U = `backend/src/services/learning/spans.ts`._

### 7.1 Verdict

**GO, after the fix plan in 7.4** (about one Opus session). Nothing needs a redesign: the model (stamps as lines, one worker, spans, the server picks the day's row, the union) is built as planned and reads sound. But time can still be lost or bent in four places (R1, R2, R4, R6), the 14-day rebuild is not safe to run as built (R5), and one rule of the union is wrong for typed entries (R3), which the readers of stage 5 would copy 27 times. Order: F1-F12, all tests green, then stage 5's readers. **0.6.0 must not be published and `hook.js rebuild` must not be run before F4, F5, F6 and F8 are in; the readers must not start before F1.**

### 7.2 What was checked and reads right

- **Stage 1:** `goalPaths` gives what `getMirror` gave the brief (the test compares them); the six week summaries only read; `onMindOf` and `workForBrief` in the batch; the brief's own client (one try, 8 s); the key line on both the brief's success and its failure; the 15 s limit holds by arithmetic (2 × 2 s rules, 8 s brief, 1 s stdin).
- **Stage 2:** `countedSpans`, `joinSpans`, `fitSpans`, `partBounds`, `dayPieces` do what D1-D3 say; a span is cut at a midnight and at a part change; whole seconds throughout.
- **Stage 3:** `hookDay` (within a day of the start, else the start's day; no day named = never rolls); the day's row for a hook and an agent under one key; a checkpoint without minutes never estimates over a hook-timed row; the earlier start; `retire` deletes only a hook-only row with no topic and no next step; an older client's body is untouched; the migration is additive.
- **Stage 4:** a stamp is one appended line before anything else in the hook; `<id>.json` is written then renamed; the worker's lock; the hash and `seen` skip; rule 2 per row; an older server is waited for and the bare row does not hide it; the 48-hour `:r` rule covers every same-day case (a 0.5.x close can only have logged a row before `.v2-since`, and after 48 hours a continued chat is on another day, where the server rolls); a chat dropped after two quiet days always comes back on a later day.
- **The union:** `rowSpans`, `clockMinutes`, `clockMinutesBy`, `alongside` are right for rows with spans and for agents' rows.

### 7.3 Findings, most severe first

| # | Severity | Where | What is wrong | Why it matters |
|---|---|---|---|---|
| R1 | high (time lost) | H:1696, T:50 | Every SessionStart appends an `s` stamp, also `source: "compact"` (the hook is installed for `startup\|resume\|clear\|compact`, `setup.ts:322`). A compaction in the middle of an agent's turn puts an `s` between the `p` and the `e`; the gap after an `s` counts 5 minutes at most. p 10:00, s 10:25, e 10:55 counts 30, not 55 | Long agent turns are where a compaction happens, and they are the hours he reported missing. **To confirm on his PC:** that an automatic compaction fires SessionStart inside a turn (the fix is harmless if it does not). No test has a start between a prompt and its reply |
| R2 | high (data loss, rare) | H:1145-1148 | A chat file that cannot be read (`readJson` answers null for any error) makes the worker delete the chat's files, **its stamps too** | On Windows a read can fail for a moment while another process renames over the file (every prompt and stop does). The chat's unsent time is gone, and its next prompt opens a new file whose first send replaces the day's row with only the new part |
| R3 | high (wrong totals, blocks the readers) | U:67-78; S:719-724 | A typed entry (`createSession`) has no key, no end, and `startedAt` = the moment it was typed. `rowSpans` places it as a span starting then. Two entries typed one after the other (60 min and 30 min) overlap and count 60; an entry typed while a chat runs is swallowed by that chat | D5 says "a row without spans is one span ending at its `endedAt`": true for hook and agent rows, wrong for typed ones, which have no place on the clock. Every reader of §4 would inherit it |
| R4 | high (wrong numbers) | S:522-525; S:763-768 | (a) An agent's write that **sends** `minutes` or `endedAt` replaces them on a hook-timed row while the hook's spans stay: the row says one thing, the union another, until the hook's next changed send. (b) The user's own edit of a row's minutes in the app (`updateSession`) leaves the spans: after stage 5 the totals would ignore the correction | Stage 3.3 guards only a write without minutes. After stage 5 a row's minutes and its spans must never disagree |
| R5 | high (data safety, his 14 days) | H:1289, 1297-1298, 1319-1363 | The rebuild as built: (a) covers the 14 days before **now**, also days and hours after the upgrade (4.9 says before the upgrade), so run late it rewrites rows 0.6.0 already wrote right, and a `cc_x:r…` row with spans from the first 48 hours stays beside the rebuilt `cc_x` for the same hours; (b) skips a chat that has a file in `open/` for **all** 14 days, though that file holds only the chat's latest part: the earlier days of exactly the long-lived chats he has open are never rebuilt; (c) reads one day's clock file at a time, so a turn that crosses midnight is counted in neither day; (d) trusts the server's prefix match (`cc_abc` also lists `cc_abcd…`; in SQL `_` matches any character); (e) with a `hooks.json` allow list, a folder the server has not decided is skipped though it was logged; (f) an error in the middle ends in a stack trace | It deletes and replaces past rows, runs once, and cannot be run again |
| R6 | medium (rows that should not exist) | H:1200 | With the 2-prompt rule gone, a chat with **no prompt at all** gets a row: a start and an end 3 minutes later is a 3-minute span (`s` → `e`) | Every window opened and closed, every reload, becomes a "Worked on …" row |
| R7 | medium (wrong row) | T:154-162, H:1200, 1207 | Stretches are numbered before the short ones are dropped. A chat that begins with `/study` (or the study skill's `set_chat` a minute in) has a first stretch of seconds, never sent, and its real time goes to `cc_x:s1`. The agent is told `cc_x` and its checkpoint makes a second row there with estimated minutes | D3's promise ("an agent's checkpoint with the same key lands in the same row") fails for the usual study chat: two rows for the same hours, one estimated |
| R8 | medium (slow and loud) | H:1234-1251, 1163-1173, 1400 | With the server away every waiting row of every chat waits out its own limit (2 × 15 s) and writes its own log line, on every run (each minute while he works); the lock is "stale" after 5 minutes, so a second worker can start beside it. A quiet chat whose words cannot go (the AI paused: a friend out of allowance) posts them again on every run and logs "held … paused" each time | 5b promises "the worker lives for the few seconds of its sends"; a friend's `hook.log` fills with the same line |
| R9 | medium (a record lost) | H:1494, 1243 | A given-up row is kept as `failed/<key>.json`; the plan says `<key>-<day>.json`. A second given-up day of the same chat writes over the first | One of two lost days is never told |
| R10 | medium (a doubled day, rare) | S:494-504 | The day's row is looked up as `key`, then `<key>:d…` only when the `key` row exists on another day. When the `key` row is gone (the user deleted that earlier day's row in the app; a retire), the next write for a later day **creates** `key` for that day beside the `<key>:d…` row already there | Two rows for one chat and day |
| R11 | low (slow) | H:1213, 1092-1100 | `commitsOn` runs two git commands per repo for every piece on every run where the chat's files changed, also for days long sent. A chat open ten days in a folder of six repos: about 120 git processes a run | "The worker stays light" |
| R12 | low (robustness) | H:1264, 1408, 1422; `mcp/src/folders.ts:133-137`; H:1041-1045, 1073-1079 | `<id>.sync.json`, `.sync-state.json` and `rules.json` are written in place (4.1 says temp then rename for the first). A torn `rules.json` reads as "no rules", the folder as "ask", and the worker then **holds the waiting words** of every chat (H:1164) before it returns. `writeSession` has no retry when Windows refuses the rename for a moment and leaves its `.tmp` behind; a failed write at a start loses the start's output. `moveStamps` writes a `<id>.json` the worker read before a network wait: a hook's write in between is lost (once, 0.5.x files only) | Small windows, cheap to close |
| R13 | low | H:1452-1461; H:1254-1255 | The stuck line shows at the first start after a first failure on a PC that never had a good run (no `lastOkAt`), not after 24 hours. A row that failed and then stopped existing stays in the record without `sentAt` for ever, so that chat is never skipped by `seen` | Noise; wasted work |
| R14 | low (plan drift) | H:1-46, 148, 161, 254-266, 330-340, 466-516 | The file's head still describes the sweep and the close, "every call has a 3 s limit" and `KAAGA_HOOKS_MIN_PROMPTS`; `worthLogging`, `splitSession`, `commitsSince`, `nextMidnight`, `RANK`, `SESSION_MINUTES_MAX` have no caller left in `src` (4.5 says removed; `activeMinutes` is still the tests' reference for kindless stamps). The stage table still says 0.5.3 | A reader is misled |
| R15 | tests | `mcp/test/unit/hook.test.ts:94-107`, `sync.test.ts:117-124` | "A long day" asserts only a sum and depends on the machine's time zone: no test shows the worker sending two `localDay`s with each day's title and commits (an acceptance line of stage 4). The rebuild's fake server lists only same-day rows without spans, so its two guards (`r.spans`, `r.day !== day`) are never exercised. Not built as tests, as "As built" says: appends from two processes; "no PUT inside a hook" | The claims hold by reading, not by test |

**Read and left as they are (limits, not faults):** a turn he interrupts and walks away from counts up to 60 minutes at his next prompt (D1's price); work the agent does on its own after a reply (a background task waking it) counts 5 minutes; a reply that ends within a minute of the worker's last run is sent at the next hook event on that PC (as "As built" says); an agent's checkpoint always lands on the day's **first** stretch row, also when the chat has since become study (pre-existing; R7 fixes the common case); `retire` trusts `source: 'hook'` from any token that may write sessions (it can already overwrite minutes).

### 7.4 Fix plan for Opus (in this order; each with its test; then every suite green)

**F1 (R3, first: the readers build on it). Typed entries are added, never placed.** U: `RowTime` gains `key?: string | null`. A row with no stored spans **and no key** (a typed entry) is placeless: `rowSpans` answers `[]` for it; `clockMinutes(rows)` = the union of the placed rows + the sum of the placeless rows' minutes; `clockMinutesBy` the same per group; `alongside` never counts a placeless row. Every source of §4 selects `key` beside `spans`, `startedAt`, `endedAt`, `minutes`. Tests (`tests/unit/learning/spans.test.ts`): two typed rows of 60 and 30 made at the same moment → 90; a typed 60 beside a hook row covering that hour → 120; `alongside` of a hook row with a typed row → 0. **Plan:** D5 and 5.1 now read "a row without spans **that has a key** is one span ending at its `endedAt`; a typed entry (no key) is added to the union".

**F2 (R4). A row's minutes and spans never disagree.** S:522-525: on a hook-timed row (`existing.timedBy === 'hook'`) an agent's `minutes` and `endedAt` are ignored whether sent or not (`cut.push('minutes')` when it sent them). S:763-768 (`updateSession`): when `patch.minutes !== undefined`, also `spans: Prisma.DbNull, timedBy: 'user'`; and S:522 treats `timedBy: 'user'` like `'hook'` for an agent (no estimate over the user's correction; a hook's later send still replaces, the chat being live). Tests (`session-spans.test.ts`): an agent PUT with `minutes: 90` on a hook-timed row → minutes and end unchanged, `cut` has `minutes`; PATCH minutes on a hook row → `spans: null`, `timedBy: 'user'`, then an agent checkpoint without minutes leaves them.

**F3 (R10). The day's row is found even when the chat's first row is gone.** S:494-504: with a `targetDay`, when no row has the key as sent, read `dayKey(key, targetDay)`; when it exists, write it (`writeKey` = that key); the same order in `retireSessionByKey` (S:693-694). Test: hook PUT `cc_a` D1, `cc_a` D2 (→ `cc_a:dD2`), delete the D1 row, hook PUT `cc_a` D2 again → still one row for D2.

**F4 (R1). A compaction is not a start.** H:1696: no stamp when `input['source'] === 'compact'` (the file is still made when missing, the worker still woken). Test (`sync.test.ts`): start t0, prompt t1, start with `source: 'compact'` t20, stop t50 → the row's minutes are 50. **To confirm (5 minutes, his PC, after 0.6.0):** `~/.kaaga/open/<id>.time.jsonl` of a chat that compacted mid-turn has no `s` line inside the turn. **Plan:** D1 gains "a compaction writes no stamp".

**F5 (R2). An unreadable chat file is left alone.** H:1145-1148: when `readJson` answers null, return 0 without deleting; delete only when the file's `mtime` is over 14 days old (`HOLD_MS`), with one log line. Test: `<id>.json` holding `{"key":` and a `.time.jsonl` with stamps → after a run both files are still there; with the file's time set 15 days back → gone, one log line.

**F6 (R6). No prompt, no row.** H:1200: when no stamp is a `p` and none is kindless (a 0.5.x stamp), there are no pieces. Test: start, end 3 minutes later → no PUT; start, one prompt, stop → a row (the existing one-message test).

**F7 (R7). Short stretches are not numbered.** T:119: `dayPieces(spans, parts, folderKind, startedAt, minMinutes = 0)` drops a piece under `minMinutes` **before** numbering the day's stretches; H:1200 and H:1328 pass their minimum and drop their own filter. (A stretch that is over cannot grow later, so the numbers never shift.) Tests (`time.test.ts`): s 10:00:00, a study part at 10:00:20, p 10:00:20, e 10:30 with a minimum of 2 → one piece, `n: 0`, study; the three-stretch test unchanged. (`sync.test.ts`): a chat whose first prompt is `/study` → its only PUT is to `cc_k`, `chatKind: 'study'`.

**F8 (R5). The rebuild, made safe before he runs it.** H:1281-1374:
1. Only clock lines **before the upgrade**: `at < .v2-since` (no file: `now`).
2. A chat with a file in `open/` is not skipped whole: only its lines at or after that file's `startedAt` (the worker's part). Its key and its key's day rows are never taken back.
3. Lines are grouped per chat **over all the days at once** (per project folder), pieces made once, each day's piece sent; so a turn across midnight is whole.
4. A piece whose target row (the key, or `dayKey(key, day)`, on that day) **already has spans** is left alone and listed as "kept (already timed by 0.6.0)".
5. The server's list is filtered to `r.key === key || r.key.startsWith(key + ':')`.
6. With a `hooks.json` allow list (`config.allow.length > 0`), an undecided folder is not skipped.
7. `main()` (H:1754-1764) catches an error and prints one line ("stopped at <day> <key>: <reason>; nothing is marked, run it again"); the dry run's summary says how many chat-days were kept by rule 4.
Tests (`sync.test.ts`, the existing rebuild test extended): a clock line after `.v2-since` is not sent; a chat with an open file whose `startedAt` is 14:00 gets its 10:00 turn rebuilt and its own key not taken back; a turn 23:50 → 00:20 gives 10 and 20 minutes on two days; the fake server also lists a same-day row **with** spans (not taken back, its piece kept), a row of **another day** (not taken back) and `cc_ab` for chat `a` (ignored). **Plan:** 4.9's "As built" now says these seven rules; "chats still open on this PC are skipped" becomes "only the part the open file holds".

**F9 (R8). A server that is away costs one wait and one line.** H:1392-1431 and `syncChat`: `runSync` hands `syncChat` a run-wide `{ away: false }`. A send that fails with no answer, a 5xx, a 408 or a 429 sets it; while it is set no further PUT, retire or words flush is tried in this run: the piece's minutes are added to `waiting`, no failure is counted, nothing is logged per row. `runSync` logs **one** line when a run first finds the server away (`lastError` was empty) and one when it is back ("sent after N runs without the server"). Words of a quiet chat are flushed by the worker at most every 30 minutes a chat (`wordsTriedAt` in `<id>.sync.json`). Tests: three chats with unsent time and a server that never answers → one PUT tried in the run, one log line over two runs, `waiting` = all three; a paused AI (503 `AI_PAUSED`) → one POST over three runs within 30 minutes.

**F10 (R9). `failed/` is per day.** H:1491-1494, 1243: `FailedClose` gains `day`; the file is `${safeName(key)}-${day}.json`. Test: the same key given up on two days → two files, two lines told.

**F11 (R11, R13). Less work, less noise.** `SentRow` gains `time` (the hash without title and commits). H:1206-1213: a piece of a day before today whose row has `sentAt` and the same `time` is skipped before any git call. H:1254-1255: a record row no piece makes and that was never sent is deleted from the record. `SyncState` gains `waitingSince` (set when `waiting` first is over 0, cleared on a good run); `stuckLine` shows when it is over 24 hours old. Tests: a chat with a sent row of yesterday and new stamps today → git is asked about today only (count the spawns through a stub, or assert by the repo list the test controls); a first failed run and a start an hour later → no stuck line; 26 hours later → the line (the existing test, re-timed).

**F12 (R12, R14, R15). Small hardening, dead code, the missing tests.**
- One helper `writeWhole(file, text)` (temp file, rename; on `EPERM`/`EBUSY`/`EACCES` three tries 20 ms apart, then a plain write; the temp file removed) used by `writeSession`, `<id>.sync.json`, `.sync-state.json` and `folders.ts writeRules`. `moveStamps` reads the file again just before it writes.
- H:1-46 rewritten to the worker's flow; `worthLogging`, `splitSession`, `commitsSince`, `nextMidnight`, the hook's own `RANK` and `SESSION_MINUTES_MAX` removed with the tests that only test them (`activeMinutes` stays: `time.test.ts` uses it as the reference). The stage table's "0.5.3" → "(skipped; ships as 0.6.0)".
- New test (`sync.test.ts`): a chat from 23:40 to 00:30 **on this PC's clock** (build the times with `new Date(y, m, d, h, min)`, not UTC) → two PUTs, two `localDay`s, each with its own `titleIfNew` (each day's first prompt) and, with a repo and one commit made on each side of midnight (commit dates set by `GIT_AUTHOR_DATE`/`GIT_COMMITTER_DATE`), each with only its day's commit.

**After the fixes:** `tsc` clean in both; mcp unit and backend unit + `session-spans`, `sessions`, `mirror`, `brief` green; `dist` and `dist-next` rebuilt; "As built" lines added under stages 3, 4 and 5 for what changed. Then stage 5's readers, with F1's rule.

### 7.5 What the plan now says differently (amendments only)

- **D1:** a compaction writes no stamp (F4).
- **D5 / 5.1 / §4:** a typed entry (no key, no spans) is added to the union, never placed on the clock; every source also selects `key` (F1).
- **3.3:** an agent's `minutes` and `endedAt` are ignored on a hook-timed row; the user's own edit of minutes clears the spans and marks the row `timedBy: 'user'` (F2).
- **3.2:** the day's row is `key` or `<key>:d…`, whichever exists for that day; a new one is `key` only when the chat has no row at all (F3).
- **4.3.4:** a chat with no prompt sends nothing (F6); a stretch under the minimum is not numbered (F7).
- **4.9:** the seven rules of F8.
- **Ship order (unchanged, one line added):** … `npx kaaga-setup@latest` → **one chat with a compaction checked (F4)** → `hook.js rebuild --dry` read with him → `rebuild`.

### 7.6 As built: the fixes (Opus, 12-04 evening, on his "opus go")
All of F1-F12 as written in 7.4, with these choices:
- **F1:** `RowTime.key` is required (`string | null`), so every stage 5 reader has to select it; a placeless row adds its minutes to `clockMinutes` and to its group in `clockMinutesBy`.
- **F2:** an agent's `minutes`/`endedAt` on a row timed by the hook or the user are dropped and named in `cut`. `checkpoint` then says "This chat's time is kept by the hook …: the minutes and end you sent were not used; don't send them again", not "Cut to fit: minutes", which invites a retry. `GET /api/sessions/keys` reports a user-corrected row as `spans: true`, so the rebuild neither retires nor overwrites it.
- **F3:** also in `retireSessionByKey`.
- **F8:** as its seven rules (`rebuildOnce`'s comment lists them).
  - The window is the 14 days before `.v2-since`; the day before it is read too, so a turn into its first day is whole.
  - A chat with an open file gives only its lines before that file's `startedAt`.
  - The guard for an open chat protects only its open key and that key's day rows, not the chat's older `:r`/`:k` rows.
  - The summary reads "rebuilt the 14 days before this PC's upgrade …, N kept (already timed)".
  - `hook.js rebuild` prints one line and exits 1 on an error.
- **F9, changed from 7.4:**
  - A run that finds the **server** away (no answer, 5xx, 408, 429 on a session PUT or a take-back) tries no more PUTs in that run. The time waits, uncounted.
  - `hook.log` gets one line when the server goes and one when a later run sends again. The lock's time is refreshed after each chat.
  - A words flush that cannot reach the server stops only further flushes in that run (`wordsAway`), never the time.
  - Words are held back only after a paused AI held them (`wordsHeldAt`, tried again after 30 min). A flat 30-minute hold would have delayed an ended chat's words past the next start.
  - `flushWords` now answers `done | held | away | failed`.
- **F10:** `failed/<key>-<day>.json`.
- **F11:**
  - `SentRow.time`: a past day's row with the same time is skipped before git (a commit dated yesterday that appears today no longer re-sends yesterday's row).
  - A record row that was never sent is forgotten.
  - `waitingSince` drives the stuck line.
- **F12:**
  - `mcp/src/files.ts` `writeWhole` is used for the chat file, `.sync.json`, `.sync-state.json` and `rules.json`; `moveStamps` re-reads the file.
  - The file head was rewritten, and `worthLogging`, `splitSession`, `commitsSince`, `SESSION_MINUTES_MAX` and the hook's own `RANK`/`nextMidnight` were removed.
  - The old split test was ported to `dayPieces`. It now cuts at the change: 7 + 9 minutes, where the old code gave 6 + 10.

**Checked:**
- **mcp:** `tsc` clean (src and tests); unit **358/358**. New tests: `sync.test.ts` "review fixes", 12 tests (F4, F5, F6, F7, F8, F9 ×3, F10, F11 ×2, F12); `time.test.ts` F7; `record.test.ts` F2's wording. `dist` and `dist-next` rebuilt.
- **Smoke** (`backend/scripts/smoke-worker.ts`, dev, QA account): the built hook's stop answered in 287 ms, and the detached worker (with the new `files.js`) put the row with spans and `timedBy: hook`.
- **backend:** `tsc` clean; unit **1,311/1,311** (F1); integration `session-spans` 13/13 (F2 ×2, F3); `sessions`, `mirror` and `brief` green.
- **Full integration run:** 963/966. The 3 failures are `week` (the known Sunday test, date-dependent), `work-picture` ("an open problem … is closed by a line on it") and `buddy-decide` (J11).
- **The two new failures are proven not ours:** with `backend/src` stashed (`git stash push -- src`), both fail the same way; the stash was popped and checked after.

**Not checked:** a real chat with a compaction (F4: whether SessionStart fires mid-turn); the rebuild on his PC (its dry run first, with him).
