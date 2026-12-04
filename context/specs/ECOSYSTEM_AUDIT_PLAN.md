# Ecosystem audit: every boundary trims, every failure is seen, every flow checked end to end

_Fable 5.1, 2026-11-29 afternoon, on Ramin's ask: "why does the server refuse 500 characters, why do such inconsistencies keep showing up one after another; have a whole overview of the architecture and make sure the whole ecosystem works as intended." Written as a plan: nothing here is built. Part one is the fix of the class of fault the 500 belongs to; part two is the audit of the whole ecosystem, one flow a session. Evidence: `context/research/audits/2026-11-29-edges-audit.md` (65 rows, every one with file:line) and `2026-11-29-time-pipeline-audit.md`._

## 0. Bottom line

- **The 500 had no reason.** It was typed on 11-15 in the big backend commit (`6e882a8`) together with the other limits on the sessions form, as a guess that a commit subject is one short line. Ten lines further in, the service cuts every commit to 200 characters anyway. The door refuses what the room would have trimmed.
- **Why the inconsistencies keep coming:** each boundary was written on its own day for its own feature, with its own numbers; there is no single table of limits, and no test sends real-shaped data (our own commit messages) across a boundary. Failures on the unattended clients are swallowed by design ("never block Claude Code": one line in `hook.log`, exit 0) and the server logs only 5xx, so a refused payload leaves no trace anywhere a person looks. And the same fault was met once before: ECOSYSTEM_V2_PLAN §1 (11-17) records "a session longer than 600 minutes cannot be logged: the server refuses it and the hook tries again at every start". That instance was fixed (the 1440 cap), the class was not.
- **The audit found 65 rows of this class** (16 doors stricter than their rooms, 15 silent cuts, 20 failures that reach only a log or nothing, 14 limits written as two numbers), and the time pipeline has a second fault behind the first: a failed close freezes a session's end while the chat keeps growing behind it, so when the server finally accepts it, three days land as one row on the wrong day.
- **Two rules fix the class** (§2): doors check shape, rooms set size (one limits table, the service trims, the door refuses only what cannot be made safe); and a deterministic refusal is final and visible (strip, retry once, save the bare row, tell the person through the brief and Home).
- **Part two** (§4) is the audit of every flow of the ecosystem, one flow a session on Opus, each producing a findings table here and its fixes. Ramin picks the order; my recommendation is in §4.3.

## 1. The two faults, as found

### 1.1 The commit limit (edges audit A1, C1, D8)
- `backend/src/controllers/learning/sessions.controller.ts:49` refuses `details.commits[i]` over 500 characters; `sessions.service.ts:358` cuts each to 200 and keeps 10.
- The hook sends raw `git log --format=%s` subjects (`mcp/src/hook.ts:313-316`); 14 of the last 36 subjects across the three repos are over 500.
- `close()` catches the 400, writes "could not close" (`hook.ts:1086`), and `sweep()` re-closes at every start (`hook.ts:1118`) with no count and no give-up: 32 identical refusals in `~/.kaaga/hook.log` from 11-27 10:01 IST. The earlier pieces of the same session are re-PUT each time (idempotent by key, so no double minutes).
- The server did not log it: `backend/src/middlwares/errorHandler.ts:58-65` prints 5xx only.

### 1.2 The frozen end (time audit §2, §3.2)
- On a failed close the file is written back with `endedAt` (`hook.ts:1085`; the pending path does the same at `:1036`). `prompt`/`stop` keep stamping that file without looking at `endedAt` (`:1198-1228`), and every later sweep, and the real SessionEnd, reuse the frozen value (`:1118`, `:1046`).
- Ramin's file: started 11-26 22:30 IST, `endedAt` frozen at 11-27 09:18 IST, 200 stamps to 11-29 14:02 IST, 576 active minutes. Accepted as it stands it makes two rows: 61 min on 11-26 and **515 min on 11-27** (11-28's 103 and 11-29's 97 buried in it), titled by the newest commit. With end = last stamp it would be 61 / 315 / 103 / 97.
- The day is decided twice: the hook cuts pieces at the PC's local midnight (`hook.ts:446-449, 473-479`); the server files a row under `dayOf(startedAt, user.timezone)` (`sessions.service.ts:511`). Nothing in the payload names a zone or a day. The server's own day-roll applies to agents only (`:432`). Commits and the commit title ride the last piece only (`hook.ts:1073-1074`), and a last piece under 2 minutes is skipped with them (`:1063`): a 22:00-02:00 night credits its commits to the next day or loses them.

### 1.3 The other rows that matter for an unattended client (edges audit)
| Row | Where | What happens |
|---|---|---|
| C6 | `hook.ts:1289-1291` | any failure of `GET /api/brief` is one log line; a 400/403 recurs at every start and the agent never gets the brief |
| C7 | `mcp/src/folders.ts:165-172` | a network failure fetching the folder rules is not logged; with no cache the folder falls to `ask`, so the agent asks about a folder already answered and reads nothing; a transient 403/404 is cached as `unsupported` for 10 min |
| C18 | `android/.../Asks.java:202-205` | the phone keeps an answer to a buddy question only on unreachable/5xx; any 4xx drops it while `answered()` already shows it as answered |
| C16 | `android/.../Refresher.java:52-57` | a refused `reminders/scheduled` is ignored: the server keeps emailing reminders the phone also rings |
| C12 / D6 | `hook.ts:976,981`; `mcp/src/api.ts:203-207` | the hook's API client is built without a logger, so the retry trail is lost; the "3 s limit" is really 2 × 3 s + 0.1 s per call, serial per piece: a SessionEnd can hold Claude Code ~25 s on a dead server |
| D1, D2, D9 | `hook.ts:139`; `mcp/src/tools/record.ts:274`; `manage.ts:338` vs `loop.controller.ts:27` | 600 vs 1440 (stale comment and a checkpoint door the backend does not share); a daily budget the MCP takes up to 600 and the backend refuses above 120 |

## 2. The two rules (decided)

**Rule 1: doors check shape, rooms set size.** A controller's zod schema refuses only what cannot be made safe: the key's shape, dates that do not parse, non-integer or negative numbers, unknown enum values, unknown keys. Free text gets one sanity bound (10 000 characters, 100 items) at the door; the service trims to the real limit with `cleanText` (it already does in every row of table A). Every real limit lives in one file, `backend/src/limits.ts`, and the controller, the service, the MCP tools and the hook read the same numbers (the MCP package keeps a copy, `mcp/src/limits.ts`, and a unit test fails when it differs from the backend's file). A trimmed field is named in the response (`cut: ["details.commits[0]"]`) so an attended client (an MCP tool, the web) can say so; the hook ignores it.

**Rule 2: a deterministic refusal is final and visible.** A 4xx other than 408/429 is never retried with the same payload. The client strips its soft fields and tries once more; if that is refused too, it saves what the server will take (for a session: project, times, minutes, kinds), keeps the refused payload and the server's words on the PC (`~/.kaaga/failed/<key>.json`), and tells the person: one line in the next start brief (which the agent passes on), and a POST to the server so Home › From your agent shows "a session on 27 Nov could not be logged in full" with the reason. Every refusal of a token client (hook, MCP, phone) is logged on the server with user, route and the first issue, and the owner page shows the day's count. The hook's own log keeps the retry trail (the API client gets a logger).

**Corollaries:** the hook never stamps a file whose `endedAt` is set (a prompt on it opens a fresh `:r` part); `end` is always `max(endedAt, last stamp)`; a file that failed to close carries `failures` and `failedAt`, and the sweep stops after 3 tries, then the rule-2 path runs.

## 3. Part one: the fixes, in order (Opus builds, on his go)

### Stage 1: the server trims (backend)
- `limits.ts`: SESSION_TITLE 200, BRANCH 120, COMMIT 200 × 10, PROJECT_NAME 120 / KEY 100, PROBLEM 200, URL 500, NEXT_STEP 300, WEAK_SPOT 160, WORK_LINE 160, MEMORY_TEXT 300, TASK_TITLE 200, WEEK_TARGET 140, DECISION 160/600/400, DAILY_BUDGET 120, MINUTES_MAX 1440, NOTE_TITLE 120, NOTE_TEXT 8000. Every service constant in table A points at it.
- Every door in table A (16 rows) and D13-D14: free text to the sanity bound; the service trims; `details.commits` beyond 10 and `minutes` above `MINUTES_MAX` are clamped for `source: 'hook'` (it cannot ask anyone), refused for the rest with `code: 'INVALID_PAYLOAD'` ("retrying will not help").
- The response of every write in table B carries `cut: string[]` when something was trimmed (the field paths).
- `errorHandler.ts`: a 4xx on a token request (`isTokenRequest`) is logged as one structured line `[refusal] <status> <route> user=<id> agent=<name> <first issue>`; `ClientRefusal` rows (user, route, code, issue, at) kept 30 days; `GET /api/owner/refusals?days=7` for the owner page.
- Tests: a unit test per door that a 9 999-character soft field lands trimmed with `cut` named; the hook's real payload shapes (a 700-character commit subject, 50 commits, 1500 minutes) accepted and clamped; `limits.ts` the only place its numbers appear (a test greps the service files for the literal numbers).
- Deploy: additive migration (`ClientRefusal`); his deployment chat.

### Stage 2: the hook speaks and stops (mcp, kaaga-setup 0.5.1)
- `commitsSince` cuts each subject to `COMMIT` (200) and the branch to 120 before sending; `mcp/src/limits.ts` + the parity test.
- `close()`: on a 4xx (not 408/429): strip `details` and `titleIfNew`, PUT once more; still refused → PUT the bare row, write `~/.kaaga/failed/<key>.json` {payload, status, message, at}, mark the file `logged`, POST `/api/hooks/trouble` {key, day, reason}. The file carries `failures`, `failedAt`; the sweep gives up after 3 and runs that path.
- `end = max(s.endedAt, last stamp)` in `close` and `sweep`; a `prompt` on a file with `endedAt` opens a new `:r` part instead of stamping it.
- The API client gets `log` (the retry trail in `hook.log`); `refreshRules` logs its network failure and never caches a 5xx/timeout as `unsupported`; the brief's 400/403 is printed to the agent once a day ("Kaaga's brief could not load: <reason>").
- The start brief carries one line per entry in `~/.kaaga/failed/` not yet shown ("Kaaga could not log your 27 Nov chat in full: <server's words>; its time is kept"), then marks it shown.
- D1, D2, D9: the stale 600s go (checkpoint and budget doors match the backend's `limits.ts`).
- Tests (`mcp/test/unit/hook*.test.ts`, with a fake server): a refused close ends after 3 tries with a bare row and a failed file; a stamped-after-failure file opens a new part; the parity test. Smoke: the real hook against dev with `KAAGA_HOOKS_HOME` pointed at a temp folder.
- Release: his publish of `kaaga-setup` 0.5.1 (npm, his key), then `npx kaaga-setup@latest` on his PC.

### Stage 3: one row per chat per local day (hook + backend)
**Taken over on 12-04 by [TIME_TRUTH_PLAN](TIME_TRUTH_PLAN.md)** (its stages 3-4: the server picks the day's row from the chat's key and `localDay`; the hook's time half is rebuilt around a worker that sends while the chat is open). What follows is the 11-29 sketch, kept for the record.
- The hook closes the previous day's piece at the first prompt after local midnight (`firstToday` already knows), key `cc_<id>:dYYYYMMDD` (the server's agent form), so a file never holds more than one day; each PUT carries `tz` (the PC's IANA zone) and `localDay`; the server files the row under `localDay` when given and rolls hook rows as it rolls agent rows (drop the `source === 'agent'` guard at `sessions.service.ts:432`).
- Commits go with the day they were made (`git log --since/--until` per piece); the title is per piece.
- Tests: a 22:00-02:00 night on a moved clock makes two rows with the night's commits on the first; a PC in another zone files under its own day; the stuck file's shape (frozen end, 3 days of stamps) lands as 61 / 315 / 103 / 97.
- **Ramin's three days:** no script. Once stages 1-2 are live, the next start's sweep closes the stuck file with `end` = last stamp: four pieces land on 11-26, 27, 28, 29 under the existing key scheme (stage 3 is not needed for that). Check in Home › Sessions after his next start.

### Stage 4: the phone keeps what it cannot send (android)
- `Api.java` reads the error body (`message`, `code`); `Asks` and `Laters` keep an entry on every failure except 404/409 (gone/already answered) and show the server's words in the card instead of "answered"; `Refresher` logs and shows a refused `reminders/scheduled`; `Updates.check()` keeps the reason.
- Raise VERSION and NOTES in `android/build.mjs`; the QA build on his phone first (his taps).

### What he reviews
Stage 1: the owner page's refusals count on dev after a forced long commit. Stage 2: his `hook.log` the next morning (no "could not close"), Home › Sessions showing 11-26..29. Stage 3: a night session on dev with a moved clock, as two rows. Stage 4: a buddy question answered on the phone with the backend stopped, then started.

### As coded (Fable, 11-29 afternoon, on his "if the fixes are small, code them yourself; Opus tests")
Compiles (`tsc --noEmit` clean in `mcp/` and `backend/`); **not run, not tested, not built, not restarted, not committed.**
- **Backend:** `sessions.controller.ts`: every free-text field of the session form (title, titleIfNew, problem, url, nextStep, branch, commits ≤100 items, weakSpots, cleared) takes up to `SOFT` = 10 000 at the door; the service's `cleanText` sets the size as before. `minutes` has no door maximum: `sessions.service.ts` (both writers) clamps a hook's minutes to `MINUTES_MAX` and refuses anyone else's above it. `errorHandler.ts`: `logRefusal` prints `[refusal] <status> <method> <route> user=<id> agent="<name>" <first issue>` for every 4xx (not 401/404) answered to a token request, outside tests.
- **Hook (`mcp/src/hook.ts`):** `commitsSince` cuts subjects to 200 and the branch to 120. `close()`: the end is the latest of the kept end, the last stamp and the end given (the frozen-end fault); failures are counted (`failures`, `failedAt`); a payload refusal (4xx, not 408/429) jumps to the bare row (no title, no commits) on the next try; after `CLOSE_TRIES` = 3 the session is kept in `~/.kaaga/failed/<key>.json` with the server's words and the file is let go (words still wait if any). `apiFor` gives the API client a logger (`api: …` lines in hook.log). The start hook tells the agent once about each failed close ("Kaaga could not log the user's Fri 27 Nov to Sun 29 Nov chat in "second_brain" (576 min): the server said …; tell them in one line"), with or without a brief, and once a day about a refused brief (400/403). `folders.ts` `refreshRules` takes a `log` and writes down a failed fetch.
- **Left for Opus (stage 1-2's rest):** the tests named above; `limits.ts` + the MCP copy + the parity test; the `cut` field; the `ClientRefusal` table and the owner page count (the console line stands in); D2/D9 (checkpoint 600, budget 600); `npm run build` + `tsc --outDir dist-next` and the backend restart on dev; a smoke run of the real hook with `KAAGA_HOOKS_HOME` on a temp folder against dev; then the commit (his go) and his publish of kaaga-setup 0.5.1. Stages 3-4 untouched.
- **His three days:** once the backend runs this code and his PC runs 0.5.1 (or the dev backend is what his hook points at: it is not; his config points at api.kaaga.in, so this waits for his deploy), the next start's sweep sends the stuck file with end = last stamp; the cut subjects pass the old door too, so even the live server (before deploy) takes the next try once 0.5.1 is on his PC.

### As built (Opus, 11-29 afternoon, on his "finish the pending things so we can do the clean deploy")
Stages 1-2 are done; stages 3-4 are not started.
- **Changed from "As coded":** the hook gives up only when the bare row is refused too (a refusal → the next try bare → refused again: `~/.kaaga/failed/`); a server that is away is tried at every start for 14 days, never given up sooner (3 tries was too few on a hotspot). No `backend/src/limits.ts`: the services' named constants stay the truth (sessions.service now names `PROJECT_NAME_MAX`, `BRANCH_MAX`, `COMMIT_MAX`, `COMMITS_KEPT`, `PROBLEM_MAX`, `URL_MAX`, `NEXT_STEP_MAX`), `mcp/src/limits.ts` mirrors the ones the MCP package uses, and `backend/tests/unit/limits-parity.test.ts` fails on any difference. The session form's other doors (manual entry, patch, project rename) take `SOFT` too.
- **Added:** `ClientRefusal` (migration `20261129120000_client_refusals`, additive) and `services/owner/refusals.service.ts`: every 4xx (not 401/404) answered to a token is kept with its route as the router writes it (`PUT /api/sessions/by-key/:key`), status, agent and first issue, once in ten minutes per kind, 30 days; the People page shows "Refused this week" (route, status, how often, how many people, never who). The session write's answer carries `cut` (the fields cut to fit); checkpoint prints "Cut to fit: …". MCP: checkpoint minutes up to 1440, the daily budget up to 120 (D2, D9). kaaga-setup 0.5.1.
- **Checked:** backend unit 1298/1298; integration `sessions` 12/12 (two new tests) and owner/brief/ahead/easy-setup/doors/auth/agent-access 87/87; mcp unit 320/322 with `--testTimeout=90000` (the 2: timeouts on this laptop, one of them also on the code before today; with the default 5 s, 21 hook tests time out, all timeouts, no wrong answers); the new `hook-refusals` 6/6; tsc clean in all three; dev DB migrated, backend restarted; **smoke:** the built `mcp/dist/hook.js` against the dev backend with a 700-character commit subject logged the session (title and commit kept at 200), no hook.log lines (`backend/scripts/smoke-hook-refusals.ts`, QA account, cleans up after itself).
- **Not checked:** the People page section in a browser; a refusal seen end to end on the page.
- **His deploy:** backend with migration `20261129120000_client_refusals` (additive; production only on his word); root `mcp/` at this commit; then `npm publish` kaaga-setup 0.5.1 (his key) and `npx kaaga-setup@latest` on his PC: the next start sends the stuck 26-29 Nov session split by day.

## 4. Part two: the whole ecosystem, flow by flow

### 4.1 The map (every surface and every flow between them)
| # | Flow | Source → path → where it is seen | What it promises |
|---|---|---|---|
| F1 | Claude Code time | hook stamps → `sessions/by-key` → `WorkSession` → Home "Today so far", Sessions, Where you stand, work log, brief | every minute he works in an allowed folder shows on the right day, once, within an hour of the chat's end |
| F2 | Claude Code words | prompt/stop hooks → `buddy/words` (numbered) → queue → digest → notes, items, memories → night/pulse → lock, home, Home card, brief | what he types (≥3 words) in a full folder reaches the buddy within the hour, once, dated by when he said it |
| F3 | The MCP connector (claude.ai, ChatGPT, Claude Code, Cursor, Ask Kaaga) | tools → backend → the same tables; checkpoint keys meeting the hook's keys; `find_tools`, budgets, `undo_edit` | a tool call lands once, is undoable, and the chat's session and the hook's session are one row |
| F4 | The buddy's day | 04:00 night, 12:00/18:00 pulses, digest queue → memories (fade), lock line, home thought, follow-up, phone notification | one voice on every surface, nothing private on a screen, no double digest, a question asked once |
| F5 | The phone | refresh, wallpaper, reminders/alarms, asks/laters outbox, updater, widget | what the server knows is on the phone within a refresh; what he taps on the phone reaches the server or is kept and shown as pending |
| F6 | Reminders and notifications | task reminder → push (web), email, phone alarm; `reminders/scheduled` dedupe; quiet hours | one reminder reaches him once, on the surface he has, never twice |
| F7 | Accounts and money | sign-up/invite, Google, OTP, tokens and scopes, friends' $5, the $35 cap, pauses | nobody gets in without an invite while `SIGNUP_MODE` says so; no AI call without budget; a paused key tells its people |
| F8 | Docs, pages, sharing, trash, "From your agent" | web editor, agent tools, pages, share links, trash 30 days, undo | an agent's change is visible and reversible; a shared page shows what the owner meant; nothing is lost on a delete inside 30 days |
| F9 | Where you stand, coverage, the work log | rows + focus + reviews → stand, coverage, work picture | the numbers agree with Home and with each other; a day is active for one reason that can be named |
| F10 | Observability | hook.log, server refusal log, owner page, `tool-stats`, `AiUsage` | a fault in F1-F9 is visible to Ramin within a day without reading a log file |

### 4.2 How each flow is audited (one session each, Opus, dev only, QA accounts, moved clock where days matter)
1. **Read the promise** from its spec's As built (the table above names it; the session refines it in one sentence Ramin agrees with first).
2. **Map the boundaries:** every request, job and file hand-off on the path, with the table A-D questions (door vs room, silent cut, failure reach, two numbers) and the time questions (which clock decides the day; what a retry does; what a crash between two steps does).
3. **Run it for real** on dev with the QA accounts: the happy path, then the three faults that recur in this codebase: the server refuses (a 400), the server is away (a timeout), the step dies halfway (kill the process between write and delete). The `backend/scripts/sim` harness and `KAAGA_HOOKS_HOME` already allow a day to be run in minutes.
4. **Write the findings table into this spec** (§5, one subsection per flow): file:line, what breaks, who sees it, severity (lost data / wrong data / unseen fault / cosmetic), the fix in one line.
5. **Fix in the same session only what is one line and safe;** everything else is a stage Ramin orders.

### 4.3 Order (my recommendation; his to change)
Part one stages 1-2 first (they stop the data loss that is happening now). Then F2 (words: the plan's own §1 lists five known faults there: double digest, one queue for everyone, piece numbering), F5 (the phone drops answers), F1's run on a moved clock (after stage 3), F9 and F6 (numbers and reminders he looks at daily), F7 (money and access, before more friends), F3, F4, F8, and F10 last because every earlier flow feeds it.

### 4.4 Cost and time
No AI spend for the audits themselves (code reading and dev runs; the buddy's night on dev uses the dev key only when F2/F4 run a real digest: ask first, about $0.10 a run). One session per flow, two to three hours each on Opus; part one is two sessions.

## 5. Findings by flow (filled in as each session runs)
- F1: the time audit above (`context/research/audits/2026-11-29-time-pipeline-audit.md`) is its boundary map; the moved-clock run waits for stage 3.
- Boundaries of every flow: the edges audit (`2026-11-29-edges-audit.md`) is the first pass; each flow's session re-reads its rows.

## 6. The lock screen: a pin or the buddy's line (11-29 evening, his report and his word)
**Found on his account (read-only, his permission):** from 27 to 29 Nov the lock screen showed pins a Claude chat had set on his ask (short sayings, 13 hours a day, Friday to Sunday), because a pin won its whole window; the app showed the buddy's lines meanwhile. And the lock check marked nearly every line that named his own project as "names a private thing": the night gave the check every work-log line as a private fact (his own projects' too), and the check's words "what they work on at their job" had no way to tell a side project from a job.

**His word:** "pin is great, but the buddy should decide which weighs more at the moment, a pin or the buddy's actual line"; the pins hit for two days, then went stale.

**Built (code only, no AI call when the phone asks; `lockChoice` in `services/reminders/lockPins.service.ts`, used by `getAmbient`):**
- A **reminder pin** (one day, a window of at most 2 hours) wins its window.
- A **standing pin** (longer, or repeating) is what the lock says while the buddy has nothing: an open question the lock check passed takes its place; each line takes the first 90 minutes of its hours, then the pin is back; the pin's end time sent to the phone is the next line's start, so the phone asks again.
- A standing pin **older than 48 hours** gives every line all of its hours.
- **The lock check:** told the names of the person's own projects (folders marked personal or study): naming one, its deadline or its progress reveals nothing. The night passes only a work folder's log lines as private facts.
- Tests: `tests/unit/buddy/lock-choice.test.ts` (7), the buddy unit files 114/114, the pin/phone/night/pulse integration files 52/52.
- **Not measured:** the lock check's new words on the lock test set (a paid run: his yes). **Not built (stage two, if the rule feels blunt):** the night and the pulses seeing the pins and marking a line as weightier than a pin; the app showing what the lock shows.

## 7. Found on 11-30 (the hook, this chat)
- **Fixed (root `8acff27`, kaaga-setup 0.5.2, not published):** a file kept after a logged close, only for its unsent words (`logged: true`), went on being stamped by the chat; its next close returned early and dropped that time without a line in hook.log (this chat lost its 29 Nov afternoon and 30 Nov morning). A prompt on such a file now opens a fresh part (`cc_<id>:r<time>`). Test in `mcp/test/unit/hook-refusals.test.ts`.
- **Open (a stage of its own):** a session's minutes are the gaps between its stamps, each capped at 5 minutes; a turn has one stamp at the prompt and one at the reply's end, so an agent working 40 minutes on one message counts 5. The clock files (`~/.kaaga/times`) know which stamp is a prompt and which an end; the fix is to count a prompt-to-end gap in full (the agent working) and cap only end-to-prompt gaps (the person away). Needs the stamp's kind in the open file, both counts tested, and the server's 1440 cap kept.
- **Seen:** the hotspot makes many hook calls time out at 3 s (brief, words); retries usually pass. Not a fault of the code. **Corrected 12-04:** the brief's timeouts are the server's: `GET /api/brief` takes about 4.4 s on production (healthz 60 ms) against the hook's 3 s, so the start brief has almost never arrived (140 lines in his hook.log). The open item above and this one are planned in [TIME_TRUTH_PLAN](TIME_TRUTH_PLAN.md) (stage 1 the brief, D1 whole turns).

