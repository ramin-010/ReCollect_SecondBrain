# Revision schedules: per page, and chosen by the user

_Plan written 2026-12-05 (Fable) from Ramin's ask of 12-04 night and his four answers. Status: **built and committed 12-05 (Opus), not deployed: §10.** It ships in the same deploy as TIME_TRUTH_PLAN (one more additive migration)._

## 0. What he asked, in his words

1. "There is a subject, then a doc, and that doc contains multiple pages. I can set the revision schedule for any page, specific to that page only. If a parent doc has a schedule, all its child pages follow the same schedule. If some pages have existing schedules, the user has the option to leave those as they are or override them according to the parent doc's schedule that is being made."
2. "A revision schedule right now is fixed. Give the user flexibility to choose how many cycles they want instead of forcing all of them; custom cycles on chosen dates, not bound to only 4; a recurring day of the week or a recurring date. Make the engine flexible and controllable by the user."

His answers (12-04 night): pages of a scheduled parent are reviewed **inside the parent's sitting** (not one review each); a page's own schedule uses the **parent's subject automatically**; a repeating schedule runs **until Stop**; the schedule is chosen in the **Start revising step and in Ctrl+K's revise option**, with a default in Settings.

## 1. Decisions

| # | Decision | Why |
|---|---|---|
| R1 | **Any doc or page can have its own schedule.** DOC_PAGES_PLAN D5 ("one lesson per branch") is withdrawn: a page inside a lesson can be a topic, and a doc that holds lessons can be one. A page's own topic is filed under the subject of the lesson above it (changeable in the Subject row afterwards). | His ask 1. |
| R2 | **One rule says what a review covers:** the doc's own text and every page inside it, **except a page that has coming reviews of its own, and that page's pages**. So a page leaves its parent's sitting while its own schedule runs, and comes back into it when its own schedule ends or is stopped. | His answer A. One rule serves the parent, a hub, and a page with pages. Nothing is ever reviewed twice or nowhere. |
| R3 | **"Override" stops the pages' coming reviews; it never deletes their topic or history.** When a doc is scheduled and pages inside it have coming reviews, the Start step asks: keep them (default), or revise them with this doc. The second choice removes those pages' coming reviews (done ones stay), with Undo in the toast. By R2 they are then covered by the parent. | His words. Deleting the topic would take done reviews and Recall sets with it. |
| R4 ⚑ | **A page with its own topic is an ordinary topic: it shows on its subject's path (at the end, as done) and counts in the topic numbers.** His to flip. The other way (off the path and out of the counts) is one column `Topic.onPath` and a filter in each reader that lists or counts course topics (§7.1); about a day more. | The quick version he was offered. Read in the code: a filed doc is a topic with status done and no `doneAt`; `pathPace` (`learning/pace.ts:44`) counts pace and the landing day only from topics with a done day, so the forecast and "behind by" do not move, while the path's "done of total" grows by one each; `pathOrder` (`path.service.ts:70`) puts a topic without a place at the end. Not read: the coverage chart's Learning rate (`mirror/stand.service.ts`); stage 4 adds a test that a scheduled page leaves it unchanged, and says so in As built if it does not. |
| R5 | **A schedule is one of three kinds.** *Spaced*: gaps in days from the start (any 1 to 12 of them; a late or early review moves the later ones with it, as today). *Dates*: 1 to 12 chosen days (fixed; a late review moves nothing). *Repeating*: every week on chosen weekdays, every month on a day, or every N days, until Stop. | His ask 2. Spaced is today's engine with a free list; the other two are his "chosen dates" and "recurring". |
| R6 | **A repeating schedule keeps one coming review.** The next one is made when the current one is done. A review missed for three weeks is one overdue review, never three. Day 29-31 of a month means the month's last day when it is shorter. | "Due today" stays honest; no rows without end. |
| R7 | **"Mastered" means the last planned review is done.** A two-review schedule is mastered after two, a six-review one after six. A repeating schedule is never mastered. | Today's rule is "cycle 4 done", which is wrong for every other length. |
| R8 | **A schedule can be changed after it starts.** Change replaces the coming reviews with a new plan; done reviews stay. Stop removes the coming reviews. Start again works on a stopped or finished item (new reviews after the done ones). | "Controllable by the user." Stop is needed anyway for repeating. |
| R9 | **The default is the user's own.** Settings holds a default schedule (spaced or repeating); with none it is 1, 3, 7, 21. Every place that starts a schedule without naming one uses it (New doc's "Revise this", agents). | His answer 4. |
| R10 | **Notes follow the nearest lesson.** When a page gets its own topic, the notes written on it move to that topic (the notes whose `docId` is that page or a page inside it without a topic of its own). When that topic is removed and a lesson is above, they move to the lesson above. A stop or a finished schedule moves nothing. | The notes panel lists by topic: without the first move a page's old notes would vanish from it; without the second they would belong to no lesson and show in neither panel. |
| R11 | **The wire format only grows.** `cycleNumber` and `intervalDays` stay; rows gain `cycles` (the total, null for repeating). The published kaaga-setup 0.5.2 keeps working against the new backend. | Friends' PCs update later than the server. |

Not in this plan: a schedule per subject; different schedules for the pages of one sitting; pausing a schedule for a holiday; the phone app's native screens (the web phone pages are in).

## 2. Data (one migration, additive)

`backend/prisma/migrations/20261205120000_revision_schedules/migration.sql`. Checked: no CHECK constraint names `cycleNumber` or `intervalDays` (only the one-of topic/capture CHECK), so nothing has to be dropped.

| Table | Column | Meaning |
|---|---|---|
| `Revision` | `cycles Int? @default(4)` | How many reviews the plan has, the same on every row of a chain. `ADD COLUMN … DEFAULT 4` fills every existing row. Null = a repeating schedule. Schema comment on `cycleNumber`: "1..cycles, or counting up without end (repeating)"; on `intervalDays`: "spaced: days from the start; 0 for a set date or a repeating review". |
| `Topic` | `schedule Json?` | The rule (§3.1) its coming reviews were made from. Null = 1, 3, 7, 21 (every existing row, no backfill). |
| `Capture` | `schedule Json?` | The same, for a note or link on revision. |
| `User` | `revisionSchedule Json?` | The user's default rule (R9). Null = 1, 3, 7, 21. Next to `dailyBudgetMin` (`schema.prisma:103`). |

No enum value is added: a schedule change by an agent is logged as the existing `revision_schedule` kind (§5.3).

## 3. The engine (pure code, `backend/src/services/learning/`)

### 3.1 `schedule.ts` (new)

```ts
export type ScheduleRule =
    | { kind: 'spaced'; days: number[] }      // gaps from the start day: [1, 3, 7, 21]
    | { kind: 'dates'; dates: DayString[] }   // set days
    | { kind: 'weekly'; weekdays: number[] }  // 1 = Monday … 7 = Sunday
    | { kind: 'monthly'; day: number }        // 1..31, the month's last day when shorter
    | { kind: 'every'; days: number };        // every N days

export const STANDARD: ScheduleRule = { kind: 'spaced', days: [1, 3, 7, 21] };
export const MAX_REVIEWS = 12;
export const MAX_DAYS_AHEAD = 730;
```

- `parseSchedule(input: unknown, today: DayString): ScheduleRule` throws `LearningError('BAD_SCHEDULE', <a sentence the UI can show>)`. Limits: spaced 1-12 whole numbers, each 1-730, strictly rising; dates 1-12 valid days, each after `today` and at most 730 days ahead, strictly rising; weekly 1-7 distinct numbers 1-7 (stored sorted); monthly 1-31; every 2-365. `parseDefault` is the same without `dates` (a default cannot hold dates).
- `ruleOf(stored: unknown): ScheduleRule` reads a stored column: null or unreadable gives `STANDARD` (never throws).
- `isRepeating(rule)`: weekly, monthly or every.
- `nextOccurrence(rule, after: DayString): DayString`: the first day strictly after `after` that the rule names. Weekly: the next day whose ISO weekday is in the set. Monthly: this month's `min(day, last day)` when it is after `after`, else next month's. Every: `after + days`.
- `planFor(rule, startDay, fromCycle = 1): PlannedRevision[]`:
  - spaced: one row a gap: `cycleNumber = fromCycle + i`, `intervalDays = gap`, `scheduledFor = startDay + gap`, `cycles = fromCycle - 1 + days.length`;
  - dates: one row a date, `intervalDays = 0`, the same `cycles` rule;
  - repeating: one row, `scheduledFor = nextOccurrence(rule, startDay)`, `intervalDays = 0`, `cycles = null`.
- `describeSchedule(rule): string` for texts both sides print: `1, 3, 7 and 21 days`, `3 set days`, `every Monday and Thursday`, `the 15th of every month`, `every 14 days`.

`PlannedRevision` (revisions.ts:36) gains `cycles: number | null`. The engine `Revision` type (`learning/types.ts:30`) gains `cycles: number | null`; `toEngineRevision` (`learningDb/common.ts:163`) passes it.

### 3.2 `revisions.ts`: what each operation does per kind

`REVISION_INTERVALS` and `REVISION_CYCLES` stay exported (the standard rule and old callers) but no rule below reads them.

| Operation | Spaced | Dates | Repeating |
|---|---|---|---|
| `startRevisions(startDay, existing, rule)` | rows from `planFor`. Throws `ALREADY_STARTED` only when a **pending** row exists; with only done rows it numbers on from the highest cycle (`fromCycle = max + 1`) and the done rows' `cycles` are raised to the new total (returned as `cyclesPatch: number \| null`) | same | same; `cyclesPatch = null` (every row of the chain becomes null) |
| `completeRevision(chain, id, at, tz, rule)` | as today: later pending rows move to `completedDay + (interval_j − interval_k)` | later rows do not move | no later rows; returns `spawn: PlannedRevision` = one row, `cycleNumber = max + 1`, `scheduledFor = nextOccurrence(rule, after)`, where `after` is the later of `completedDay` and the row's `scheduledFor` (for `every`: `completedDay`) |
| `uncompleteRevision(chain, id, undo, tz, rule)` | as today | the row goes back to pending; nothing else moves (with or without an undo record) | the row goes back to pending; the service deletes the spawned row (§4.2) |
| `rescheduleRevision(chain, id, newDay, rule)` | as today: later pending rows shift by the same days | only this row moves; then **the order rule**: walking the pending rows by cycle, a row whose day is not after the pending row before it moves to that row's day + 1 | only this row moves |
| `isMastered(chain)` | a done row with `cycles !== null && cycleNumber >= cycles` | same | never (cycles is null) |

**`rule` is a required argument of all four** (no default), so `tsc` names every caller that has not been given one; a caller without a rule would treat a dates or repeating chain as spaced. The callers today: `learningDb/revisions.service.ts:194, 258, 300, 352` and the backlog spread, `learning/plan.ts:301` (§4.2).

`CompletionUndo` gains `spawned?: string` (the id of the row a repeating completion made). `CompleteRevisionResult` gains `spawn: PlannedRevision | null`.

New: `replaceSchedule(chain, rule, today): { removeIds: string[]; add: PlannedRevision[]; cycles: number | null }`: every pending row is removed; `add = planFor(rule, today, maxDoneCycle + 1)`; `cycles` is the new total for every row that stays.

`nextRevisionAction` (revisions.ts:377) keeps its five kinds (R11: the published 0.5.2 switches on them, and an unknown kind would fall into its default branch and read `next` of nothing). A chain with rows, none pending, is still `{ kind: 'completed' }`, and gains `stopped: boolean`: true when it is not mastered (today a stopped chain reads as "mastered").

New: `thenDay(chain, id, today, rule): DayString | null`: the day the item would come back if this review were done today (spaced: the next pending row re-anchored; dates: the next pending row's day; repeating: `nextOccurrence`; the last review: null). The app shows "next in N days" from it instead of guessing from fixed gaps.

### 3.3 Unit tests (`backend/tests/unit/learning/schedule.test.ts` new; `revisions.test.ts` extended)

1. `planFor` standard on 2026-12-05 gives 12-06, 12-08, 12-12, 12-26 with cycles 4 (today's output, unchanged).
2. Spaced `[2, 10]`: two rows, cycles 2; completing review 1 three days late moves review 2 by three days; completing review 2 is mastered.
3. Spaced with 6 gaps: review 4 done is not mastered; review 6 done is.
4. Dates: completing review 1 late leaves review 2 where it is; moving review 1 past review 2 pushes review 2 to the day after; `uncomplete` moves nothing.
5. Weekly Monday + Thursday from a Friday: first row Monday. Done on Tuesday (late): the next is Thursday. Done on the Sunday before (early): the next is Thursday, not that Monday.
6. Monthly 31 from 30 January: 31 January, then 28 February (29 in a leap year), then 31 March.
7. Every 14: the next is the completion day + 14.
8. Repeating: 3 done rows and one pending is never mastered; `completeRevision` returns `spawn`; a chain with a later done row still throws `LATER_CYCLE_DONE` on uncomplete.
9. `replaceSchedule` on a chain with reviews 1-2 done and 3-4 pending, new rule spaced `[5]`: removes 3 and 4, adds cycle 3 on today + 5, cycles 3.
10. `startRevisions` on a chain of only done rows numbers on; on a chain with a pending row throws.
11. `parseSchedule` refuses: an empty list, 13 gaps, a falling list, a past date, weekday 8, day 32, every 1; each with a sentence.
12. `nextRevisionAction`: a stopped chain gives `completed` with `stopped: true`; a mastered one `completed` with `stopped: false`.

## 4. Backend services

### 4.1 Starting (`learningDb/revisions.service.ts`)

- `createRevisionChain(tx, userId, target, today, rule?)` (`:186`): `rule ?? ruleOf(user.revisionSchedule)` (add `revisionSchedule` to the context select, `learningDb/common.ts:45`, as `ctx.schedule`). Writes the rows with `cycles`, sets the item's `schedule` column (null when the rule equals `STANDARD`), and applies `cyclesPatch` to the done rows.
- `startItemRevisions(userId, target, now, opts?: { schedule?: unknown; pages?: 'keep' | 'join' })` (`:221`): parses the schedule (400 `BAD_SCHEDULE` with the sentence). For a topic, `pages: 'join'` stops the coming reviews of the pages inside (§6.3) in the same transaction and answers `joined: [{ topicId, docId, title, rows }]` for the Undo.
- New `changeItemSchedule(userId, target, schedule, now)`: row lock on the item (`SELECT … FOR UPDATE` on the Topic or Capture row), `replaceSchedule`, delete the pending rows (their unfinished Recall sets go by cascade), insert the new rows, `updateMany` the kept rows' `cycles`, set the item's `schedule`. Answers `{ chain }`.
- New `stopItemRevisions(userId, target)` and `restoreItemRevisions(userId, target, rows)`: the bodies of `stopRevisionForAgent` / `undoRevisionStop` (`agent/agentLifecycle.service.ts:183-215`) moved here and made to carry `cycles`; the agent functions call them and keep their edit-log lines. `restore` puts back only rows whose cycle number is free, and for a repeating item at most one.
- `createTopic` (`learningDb/items.service.ts:197`) and `createCapture` (`:361`) take `schedule?: unknown` and pass it on. `attachDocToTopic` (`path.service.ts:294`) with `revise` uses the default rule.

### 4.2 Completing and undoing (`revisions.service.ts:255` on)

- `completeRevisionForUser`: loads the item's rule (`ruleOf(topic.schedule ?? capture.schedule)`), passes it to the engine, and when the result has `spawn` inserts that row and stores its id as `undo.spawned`. `mastered` comes from the engine.
- `uncompleteRevisionForUser`: when the stored undo has `spawned` and that row is still pending, deletes it (its Recall sets go with it). A spawned row that is done already is the existing `LATER_CYCLE_DONE`.
- **The backlog spread** (`learning/plan.ts:301`, behind `POST /api/revisions/spread` and `plan.service.ts:133/178`): its input gains `rules: ReadonlyMap<string, ScheduleRule>` keyed by `revisionItemKey`; `plan.service.ts` builds it from the listed items' `schedule` columns (add them to its selects) and each `rescheduleRevision` call passes its item's rule. Test: spreading an overdue review of a dates chain moves that review only.
- `rescheduleRevisionForUser`: passes the rule. Recall's "repeat" and "tomorrow" outcomes (`recall/recall.service.ts:222`) call it and so follow the kind's rule without a change of their own.

### 4.3 Routes (all under the existing learning router; each also in `services/apiTokens/tokenRoutes.ts` with `learning:write` and an edit-log kind)

| Route | Body → answer |
|---|---|
| `POST /api/revisions/start` | `{ topicId \| captureId, schedule?, pages? }` → `{ chain, joined? }` |
| `PUT /api/revisions/schedule` (new) | `{ topicId \| captureId, schedule }` → `{ chain }`. 409 `NOT_STARTED` when the item has no rows (use start). Logged as `revision_schedule` with `undoData.replaced = { rows, schedule, cycles }`; its undo puts the old pending rows and rule back when no new row has been done since |
| `POST /api/revisions/stop` (new) | `{ topicId \| captureId }` → `{ removed, kept, rows }`. 409 `NOTHING_COMING` |
| `POST /api/revisions/restore` (new) | `{ topicId \| captureId, rows }` → `{ chain }` (the app's Undo after a stop or a join) |
| `POST /api/topics` | gains `schedule?`, `pages?` |
| `POST /api/captures` | gains `schedule?` (with `revise`) |
| `PATCH /api/learning/settings` (`routers/learning.routes.ts:45`, `learningDb/settings.service.ts`) | gains `revisionSchedule` (a rule, or null for the standard); `GET` returns it resolved |

Agents: `POST /api/agent/docs` with `revise` keeps using the default rule. The agent stop/undo routes stay.

### 4.4 What the answers gain

- `serializeChainRevision` and `serializeRevisionItem` (`db/serializers/learning.ts:90`, `:138`): `cycles`. Every `select` that feeds them adds `cycles` (`today.service.ts:105`, `plan.service.ts:133/178`, `calendar.service.ts:41`, `misc.service.ts:85`, `revisions.service.ts` loaders, `recall/material.ts`).
- `RevisionItem` also gains `thenDay` (§3.2) and, for a topic whose doc is a page, `inside: string` (the title of the doc it sits in; one query on the listed docs' parents in `today.service.ts`), so "Examples" due today reads "Examples · in How the web works".
- `GET /api/topics/by-doc/:id` (`items.service.ts:123`) gains: `schedule` (the resolved rule), `scheduleText` (`describeSchedule`), `lesson` (now **the lesson above**: the nearest topic strictly above this doc, set also when the doc has its own topic), `coveredBy` (true when this doc has no coming reviews of its own and a lesson above has a topic), and `pagesOwn: [{ docId, title, topicId, next: DayString }]` (the pages inside with coming reviews of their own; the Start step's question reads it). `lessonsInside` goes.
- `GET /api/topics/statuses`: each row gains `cycles` on `next`, `repeats: boolean` and `stopped: boolean`; `state` keeps its five values (a stopped topic is `completed` with `stopped: true`).
- `today.service.ts:199` builds its chains with `cycles` so `revisionProgress.mastered` follows R7.

### 4.5 Recall

- `questionsTask(cycleNumber, cycles, earlier, weakSpots)` (`recall/prompts.ts:141`): the first line is `This is review N of M of these notes.`, or for a repeating schedule `This is review N of these notes; they come back on a repeating schedule.` The clamp to 4 goes. A second line when `N >= 4`: `Ask at the deepest level.`
- The system text at `prompts.ts:52` ("The request gives the review number, 1 to 4; the reviews come about 1, 3, 7 and 21 days after…") becomes: "Each review digs deeper than the one before. The request gives the review number and, when the schedule has an end, how many there are. From the fourth review on, stay at the deepest level and vary what you ask."
- `recall.service.ts:70`, `:103` and `batch.service.ts:88` pass `rev.cycles`. `RecallSet.cycleNumber`'s comment loses "(1..4)".
- **No paid run in this build.** The text change is covered by unit tests on the built request; a live Recall check of a 6-review and a repeating item is his yes (about $0.05).

### 4.6 Other readers of "four"

`plan.ts:52` (minutes: review 1 = first-cycle minutes, later = the other; unchanged), `nudge.service.ts:73` (`cycle N` → `review N`), `mentorReport.ts:205/476`, `exportData.ts`, `users/accountExport.service.ts` (export `cycles`, the items' `schedule`, the user's default), `import/reviseImport.ts` (writes `cycles: 4`), `agent/docCard.ts:175` (`of: topic.revisions.length` → the row's `cycles`, null for repeating), `agentNotes.service.ts:358-366` and `agentLifecycle.service.ts:201-211` (restores carry `cycles`).

### 4.7 Integration tests (`backend/tests/integration/revision-schedules.test.ts`, new)

1. Start with no schedule and no user default: the four standard rows, `cycles` 4, `Topic.schedule` null.
2. A user default of weekly Monday: start without a schedule makes one row on the next Monday with `cycles` null.
3. Start spaced `[1, 4]`, complete both: the second answer has `mastered: true`; Today's stats count it mastered.
4. Repeating: complete makes the next row; uncomplete removes it; complete, complete the next, then uncomplete the first is 409 `LATER_CYCLE_DONE`.
5. `PUT /api/revisions/schedule` on a chain with review 1 done: pending rows replaced, review 1 kept with the new `cycles`; an unfinished Recall set of a removed row is gone.
6. Stop then restore gives the same days back; stop then start again numbers on after the done rows.
7. Dates: Recall's "tomorrow" outcome on review 1 the day before review 2 pushes review 2 by a day (the order rule).
8. A capture: `POST /api/captures { revise: true, schedule: every 7 }` and the same complete/next behaviour.
9. `BAD_SCHEDULE` answers 400 with the sentence; another user's item is 404.
10. An old client: `POST /api/revisions/start { topicId }` and `POST /api/topics { startRevisions: true }` behave as before and their answers still carry `cycleNumber` and `intervalDays`. A stopped topic's `by-doc` answer has `nextAction.kind === 'completed'` (never a new kind), and `statuses` has `state: 'completed'`.

## 5. Pages with their own schedule

### 5.1 The rule in code (`docs/docTree.service.ts`)

- New `coveredPages(docId, userId, db)`: `pagesInside` minus every page that has a topic of this user with a pending revision, and minus the pages inside such a page. One query for the topics of the descendant ids with `revisions: { where: { status: 'pending' }, take: 1 }`, then a prune in tree order.
- `recall/material.ts:63`: `pagesInside` → `coveredPages`. The 12,000-character cap and the order stay.
- New `lessonAbove(docId, userId, db)`: `lessonOf` over the ancestors only. `lessonOf` (nearest topic at or above, `:209`) keeps its meaning and its callers (notes, the agent doc answer).
- `assertCanBeLesson` (`:233`) and `lessonsBelow`'s use in it are **removed**; `createTopic` (`items.service.ts:204`) and `attachDocToTopic` drop the call. `moveDoc`'s lesson check (`:320-328`) is removed: a lesson can move inside a lesson and keeps its topic and its reviews. The depth check stays.
- `agent/agentDocs.service.ts:205-209`: the 400 goes. A new page inside a lesson with `revise: true` and no `subjectId` is filed under the subject of the lesson above.

### 5.2 A page gets its own schedule

`createTopic` for a doc with a lesson above (in the one transaction): create the topic and its chain; then R10: `capture.updateMany({ where: { userId, topicId: <the lesson above's topic>, docId: { in: [page, …its covered pages] } }, data: { topicId: <new topic> } })`. The app passes the lesson's subject; the server takes it as given (any subject of the user's is allowed).

**When a page's topic goes** (`deleteTopic`, `items.service.ts:253`; the agent's `remove_topic`, `agentLifecycle.service.ts:175`; the undo of an agent's topic create in `learningEdits.ts`; all three through one new helper `removeTopic(tx, userId, topicId)`): when its doc has a lesson above, first `capture.updateMany({ where: { topicId }, data: { topicId: <the lesson above's topic> } })`, then delete. Without a lesson above it is today's behaviour (the notes keep their subject, `topicId` null).

### 5.3 Scheduling a doc whose pages have their own (R3)

`pagesOwn` (§4.4) tells the app. With `pages: 'join'`, `startItemRevisions` / `createTopic` stop the coming reviews of every topic in `pagesOwn` (`stopItemRevisions` inside the same transaction) and answer `joined` with the removed rows. The app's toast offers Undo, which calls `POST /api/revisions/restore` once a page. With `pages: 'keep'` or nothing, nothing else changes. Topics, done reviews, notes and weak spots of those pages are never touched.

For an agent the same body field works through `POST /api/topics`; the edit log's undo for `revision_schedule` also restores `joined` (extend `undoData` with `joined`, `learningEdits.ts:80-110`).

### 5.4 Subject deletion (`learningDb/subjectDeletion.service.ts:110` `collect`)

A subject's deletion takes its lessons' docs and the pages inside them. Two new cases:
- a page inside one of its lessons is a topic of **another** subject: that page and the pages inside it are left out of the set and become top-level docs (`parentId = null`); the preview counts them as "N pages kept (they belong to <subject>)";
- a topic of this subject whose doc sits inside a lesson of **another** subject: the topic and its reviews go, the doc stays where it is.
The undo puts moved pages back under their parent when it still exists.

### 5.5 Integration tests (`backend/tests/integration/page-schedules.test.ts`, new; `doc-pages` tests that assert the removed 409s are rewritten to the new rule)

1. Lesson L with pages A and B. A gets its own topic: it is filed under L's subject; L's Recall material holds B's text and not A's; A's material holds A's text.
2. A's last review is done (spaced `[1]`): L's material holds A's text again. Stop gives the same.
3. A has a page A1 without a topic: A1's text is in A's material and not in L's.
4. A note written on A before step 1 (topic L, `docId` A) has topic A after it; a note on B stays with L.
4a. A's topic is removed ("Remove from subject", and the agent's `remove_topic` and its undo of a create): the notes on A have topic L again and show in L's panel under page A.
5. L not yet scheduled, A scheduled: `by-doc` of L lists A in `pagesOwn`. Start with `pages: 'join'`: A has no pending rows, its done row stays, `joined` holds A's rows; restore puts them back.
6. A hub H (no topic) holding lessons can be filed and scheduled; its lessons keep their reviews and are in `pagesOwn`.
7. A lesson moved inside another lesson keeps its topic and chain (no 409).
8. Agent `POST /api/agent/docs { parentId: A-in-lesson, revise: true }` answers 201 with a topic under L's subject.
9. Subject deletion, both cases of §5.4, and its undo.
10. Today lists A's due review with `inside: "L's title"`.

## 6. The app (`recollect/`), by DESIGN_RULES and DESIGN.md (quiet; rc-ui parts; light and dark; laptop and phone)

### 6.1 `components/learning/SchedulePicker.tsx` (new, one component for every place)

Props: `value: ScheduleRule`, `onChange`, `today`, `allowDates?: boolean` (false in Settings), `compact?: boolean` (Ctrl+K).

- A three-way `RcSegmented`: **Spaced · On dates · Repeating**.
- *Spaced*: the gaps as removable chips ("1 day", "3 days", "7 days", "21 days") and an "Add" chip that takes a number of days (it lands in order; a duplicate is ignored). Hint under it: "Reviewed late or early, the later ones move with you."
- *On dates*: the app's small calendar (the one `MoveCalendar.tsx` uses) with multi-select, chosen days as removable chips. Hint: "These days stay as set."
- *Repeating*: a second segmented "Every week · Every month · Every N days"; weekday toggles Mon-Sun; or a day 1-31; or a number. Hint: "Until you stop it."
- One preview line always: `Reviews on Sun 6 Dec · Tue 8 Dec · Sat 12 Dec · Sat 26 Dec`, or `Every Monday, first on 7 Dec`. The first 4 days, then "+N more".
- Errors are the picker's own (the same limits as §3.1) and disable the confirm button; the server's `BAD_SCHEDULE` sentence shows as the toast if it still refuses.
- A pure twin of `planFor`, `nextOccurrence` and `describeSchedule` in `lib/learning/schedule.ts` (the preview), with the unit tests of §3.3 items 1, 5, 6 ported (`recollect/tests`).

`lib/learning/types.ts`: `ScheduleRule`; `cycles`, `thenDay`, `inside` on the revision types; `schedule`, `scheduleText`, `coveredBy`, `pagesOwn` on `TopicByDoc`; `revisionSchedule` on settings. `lib/learning/mock/` and `lib/learning/engine/types.ts` follow (they mirror the API).

### 6.2 The doc page (`components/docs/page/DocProperties.tsx`, `RevisionTimeline.tsx`)

- **Start revising** (`:235`) opens a small dialog (RcDialog, title "Revise this doc") with the picker set to the user's default and one primary button "Start". When `pagesOwn` has rows, a block above the button: "3 pages inside have their own schedule" with two radios: "Keep their schedules" (default) and "Revise them with this doc". After a join the toast is "Revisions start <day> · 3 pages now revised with this doc" with Undo.
- **A page inside a lesson, no topic of its own** (`:160`): the Lesson row stays ("revised with it · <subject>") and gains a quiet button "Own schedule". It opens the same dialog titled "Revise this page on its own", with the line "It leaves <lesson>'s reviews while its own schedule runs." Confirm calls `createTopic({ docId, subjectId: lesson.subjectId, schedule })`.
- **A page with its own topic**: the Subject and Revision rows as for any doc, and the Lesson row above them reads "inside <lesson>" with the hint "on its own schedule", or, when `coveredBy` is true, "revised with it".
- **The Revision row when scheduled**: the hint prints `Review 2 of 5`, or for repeating `Review 6 · every Monday` (`scheduleText`). `completed` with `stopped` reads "Stopped after review 2" with "Start again" (the same dialog). `completed` without it reads "All 5 reviews done" with a quiet "Revise again".
- **`RevisionTimeline.tsx`**: the header `2 of 5 done`; `+N days` only when `intervalDays > 0`; for repeating, done rows then the coming one and the line "then <scheduleText>". Next to "Move review N…": **Change schedule…** (the dialog, button "Change", line "Reviews already done stay.") and **Stop revising** (confirm; toast with Undo).
- The hub row "Pages inside are lessons (N)" (`:182-186`) goes: a hub can be filed like any doc.

### 6.3 Ctrl+K (`components/learning/CaptureComposer.tsx`, `components/todo/QuickTaskAdd.tsx:323`)

With ↻ on, the green line "Revise on <days>" (`:282-286`) becomes a button showing the preview of the user's default; a click opens the picker in a popover (`compact`). The chosen rule goes as `schedule` in `createCapture`. `revisionDaysFrom` (`lib/learning/dates.ts:90`) is replaced by the twin's `planFor`. The ↻ button's title (`QuickTaskAdd.tsx:323`) loses "(+1, +3, +7, +21 days)".

### 6.4 Settings (`components/learning/home/SettingsSheet.tsx`)

A row "Revision schedule" under the daily budget: the current default as text ("1, 3, 7 and 21 days") and "Change", which opens the picker (`allowDates={false}`) and saves `revisionSchedule`. Hint: "Used when you start revising without choosing."

New doc's "Revise this" switch (`components/docs/library/NewDocDialog.tsx:284`) uses the default and names it in its hint; no picker there.

### 6.5 Every "of 4" and every guessed day

| File | Change |
|---|---|
| `lib/learning/plan.ts:16-33` | `nextReviewDay` goes; callers read `rev.thenDay` (an old server sends none: show no "next" then) |
| `lib/store/learningStore.ts:252, 275, 286, 346` | `nextDue` from `thenDay`; the next cycle is the chain's next pending row, not `cycleNumber + 1`; mastered from the answer |
| `components/learning/home/TodaySlip.tsx:46, 198, 210` | `reviewWords(rev)`: `2/5`, or `6` for repeating; the title names the lesson for a page (`inside`) |
| `components/learning/recall/RecallSheet.tsx:172, 306` | `Review 2 of 5`; the target type gains `cycles` |
| `components/docs/page/DocProperties.tsx:246, 253` (`CYCLES`) | the row's `cycles` |
| `components/learning/RevisionsDue.tsx:85`, `MoveCalendar.tsx:212` | the same words |
| `app/(phone)/m/today/page.tsx:79-80`, `app/(phone)/m/library/page.tsx:76`, `components/phone/parts.tsx:63` | `reviewWords(cycleNumber, cycles)` |

One helper, `reviewWords(cycleNumber, cycles)` in `lib/learning/schedule.ts`: `review 2 of 5`, or `review 6` when `cycles` is null. `components/learning/DocRevisionButton.tsx` is mounted nowhere (checked): leave it. The landing pages' "review 3 of 4" copy stays (it is a story).

### 6.6 Screens (from 912, `recollect/tests/shots/revision-schedules.mjs`, the QA account on dev)

Start dialog: spaced default, on dates, repeating (laptop light, laptop dark, phone); the "pages inside have their own schedule" block; a page's Lesson row with "Own schedule"; a page on its own schedule; the timeline of a 6-review and of a repeating schedule with Change and Stop; Ctrl+K with the picker open; Settings' row; Home with a page's review ("· in <lesson>") and `2/5`. Checked like a person (glide, click, type), not by state injection.

## 7. MCP (`mcp/`, rides in the unpublished kaaga-setup 0.6.0)

**Size guards decided here (the trim is Fable's call): no new parameter on any tool the web lists.** The web list sits at 23,998 of 24,000 characters and the web instructions under their 3,200 guard; every text below is the same length or shorter than the one it replaces. Opus runs `catalogue.test.ts` and `server.test.ts:196` and, if either fails, shortens only the new text.

| Where | Now | Becomes |
|---|---|---|
| `tools/revision.ts:49` (`schedule_revision`) | `Put a doc on spaced revision: reviews 1, 3, 7 and 21 days from today, on Home when due.` | `Put a doc on spaced revision: reviews on the user's usual days, on Home when due.` |
| `server.ts:71` and the web twin (`:92` on) | `spaced revision (reviews 1, 3, 7 and 21 days after a doc is scheduled)` | `spaced revision (reviews on set days, 1, 3, 7 and 21 by default)` |
| `tools/docs.ts:184` (`create_doc`) | `(revise: true → reviews 1, 3, 7 and 21 days from today; needs a subject)` | `(revise: true → reviews on the user's usual days; needs a subject)` |
| `cards.ts:289` | `the four review days (1, 3, 7 and 21 days from today).` | `the review days.` |

- **New tool `set_revision_schedule`** in the `manage` group, where `stop_revision` is (`server.ts:549`; not listed by default; `find_tools` finds it, the web runs it through `use_tool`): `{ docId, schedule: string, pages?: 'keep' | 'join' }`. `schedule` is one line of text, parsed in `mcp/src/schedule.ts` (new) to the rule: `1,3,7,21` (days from today) · `2027-01-05,2027-02-01` (dates) · `weekly:mon,thu` · `monthly:15` · `every:14` · `default`. On a doc with no reviews it starts them (filing a page under the lesson's subject, or asking for `subject` like `schedule_revision` when there is no lesson above); on a scheduled doc it changes the coming reviews. The answer names the days and ends with the undo line. A card in `cards.ts` (keywords: custom schedule, every week, monthly, fewer reviews, own schedule for a page, change schedule); `LIFECYCLE`'s "review schedule" row gains it under `changes`; `mcp/README.md` names it and its tool count goes up by one.
- `schedule_revision` on a page inside a lesson no longer demands a subject: it files the page under the lesson's subject (`status.lesson.subjectId`) and its answer says "on its own schedule; it leaves <lesson>'s reviews while it runs". When `pagesOwn` has rows its answer adds "N pages inside keep their own schedule (set_revision_schedule with pages: join puts them into this one)".
- `format.ts:18, 104` `cycleText(cycleNumber, cycles?)`: `review 2 of 5`; with `cycles` null `review 6 (repeating)`; with `cycles` undefined (an older server) `review 2 of 4` as today. Callers: `format.ts:110`, `tools/context.ts:105-112` (`completed` with `stopped` prints "stopped after N reviews", not "mastered"), `tools/revision.ts:94-98`, `tools/manage.ts:270` ("All four reviews done: mastered." → "All its reviews done: mastered.").
- `tools/docs.ts:229`: `Revision scheduled: first review <day>.` (the fixed days go).
- `types.ts:172, 223`: `cycles?: number | null`, `thenDay?`, `inside?`.
- Tests (`mcp/test/unit/revision.test.ts`, `schedule.test.ts` new): the six text forms parse; a bad one answers a sentence naming the forms; `cycleText` in its three cases; `schedule_revision` on a page inside a lesson posts the lesson's subject; the catalogue and instruction guards pass.

### 7.1 If he flips R4 (off the path)

`Topic.onPath Boolean @default(true)`, set false by `createTopic` when a lesson is above, set true by `moveDoc` and the trash restore when a topic's doc ends at the top level. Filter `onPath: true` in the readers that list or count course topics: `path.service.ts` (`readPath`, `nextUp`, `pathPlaces`), `mirror/mirror.service.ts:62` and `stand.service.ts`, `mirror/paths.ts`, `today.service.ts:110` (the progress counts), `week.service.ts`, `rollover.service.ts`, `buddy/pulse.ts`, the subjects list's topic counts, MCP `get_learning_overview`. Readers keyed by a revision or a doc (Today's due list, statuses, Recall, notes) do not filter. Not built unless he says so.

## 8. Guaranteed by code, a model's judgement, uncertain

**Code guarantees:** what a review covers (R2, `coveredPages`); a join never deletes a topic or a done review; one coming review for a repeating schedule; the order of a chain's coming reviews; mastered = the last planned review done; every limit of §3.1; the size guards of the MCP lists; an old client's requests behave as before.

**A model's judgement:** how much deeper Recall's questions go from review to review, and from the fourth on (the prompt asks; nothing measures it).

**Uncertain, and how each is settled:**
- Whether pages-as-topics on the path read well (R4): his look at the screens of a subject with two scheduled pages; the flip is §7.1.
- Recall's questions on a sixth review and on a repeating one: a live run on his yes (§4.5).
- The override's wording ("Revise them with this doc"): his look at screen "pages inside".

## 9. Stages

Each stage ends green on its own tests and is its own commit. Full suites at the end (backend from PowerShell with `TEST_DB_NAME=recollect_test_fable`, one suite at a time; mcp; the app's unit tests and `tsc`). Restart the dev backend after backend changes (`powershell -File backend\scripts\start-recollect.ps1 -Restart backend`).

| # | Stage | Scope | Done when | About |
|---|---|---|---|---|
| 1 | The engine | §3 (`schedule.ts`, `revisions.ts`, types), no database | §3.3 passes; the existing `revisions` unit tests pass unedited except where they assert "cycle 4 = mastered" by number | 0.5 day |
| 2 | Data and services | §2 migration (dev and test DBs), §4.1-§4.4, §4.6 | §4.7 passes; the existing revision, today, plan and agent-lifecycle suites pass | 0.75 day |
| 3 | Recall | §4.5 | prompt unit tests; a 6-review item's request says "review 5 of 6" | 0.25 day |
| 4 | Pages | §5 | §5.5 passes; the doc-pages suites pass with the removed 409s rewritten | 0.75 day |
| 5 | The app | §6 | `tsc` and the app's tests green; screens from 912 taken and looked at in both themes and on the phone width | 1.25 days |
| 6 | MCP | §7 | mcp suites green, both size guards; `mcp/dist` rebuilt, the dev backend restarted, one `set_revision_schedule` call through dev `/mcp` | 0.5 day |

Recovery: every stage is additive. The migration adds four nullable or defaulted columns; old code ignores them. A bad stage is reverted by its commit; rows written with a non-standard rule keep working under old code as plain rows (a repeating row would simply not make its next one).

**He reviews:** the screens (the Start dialog first), R4, the override wording. **His steps after:** none new: the migration rides in the one backend deploy already owed, the app with it, the MCP texts in kaaga-setup 0.6.0.

## 10. As built (12-05, Opus, on his go)

All six stages built on dev and committed (he pushes). **Not deployed.** The migration `20261205120000_revision_schedules` is on the dev and test databases only; it rides in the one backend deploy already owed (after `20261204120000_work_session_spans`).

| Stage | Commit | Tests |
|---|---|---|
| 1 The engine | backend `d260e00` | `tests/unit/learning/revisionSchedule.test.ts` (§3.3 items 1-12 and thenDay); the engine suite 316 green |
| 2 Data and services | backend `3819816` | `tests/integration/revision-schedules.test.ts` (§4.7 items 1-10 and the default schedule) |
| 3 Recall | backend `0a14eb1` | `tests/unit/recall/prompts.test.ts` (review N of M, the deepest level from 4, repeating) |
| 4 Pages | backend `0955c25` | `tests/integration/page-schedules.test.ts` (§5.5 items 1-10, 4a); the withdrawn rule's tests in `doc-pages`, `agent-doc-pages` and `learning-items` rewritten |
| 5 The app | app `fe8aa38` | `tsc` and eslint clean on the changed files; screens 912-938 |
| 6 MCP | root (this commit) | `test/unit/schedule.test.ts`; the whole mcp suite 366 green with both size guards; one live `set_revision_schedule` call through the stdio server on dev |

Full backend suite at stage 4: only the three failures known before this work (`buddy-decide` J11, `week` Sunday, `work-picture`).

**Built as planned, with these differences (each the smaller or safer way):**
- The engine file is `services/learning/revisionSchedule.ts` (a `schedule.ts` for time blocks already existed). The app's copy is `lib/learning/engine/revisionSchedule.ts`, copied whole like the other engine files; the app has no unit-test runner, so the twin is tested through the server's copy (§6.1's ported tests are those).
- **`rule` is not a required argument** (plan §3.2). The rows already say their kind: `intervalDays > 0` is spaced, `0` a set date or a repeating review, `cycles === null` repeating. So complete, uncomplete and reschedule decide per row and every existing caller (the backlog spread included) stays right with no rule passed. Only a repeating completion needs the rule (to make the next review); without it the engine throws `RULE_NEEDED` instead of guessing.
- A stopped chain is `{ kind: 'completed', stopped: true }` (the wire keeps its five kinds for kaaga-setup 0.5.2); statuses carry `stopped` and `repeats` beside `state`.
- `POST /api/revisions/restore` is for the app only (not in the token routes): an agent takes a stop or a join back with `undo_edit`. App and agent stops and changes are logged (`revision_stop`, `revision_schedule` with `changed`), and an agent's filing that joined pages gives their reviews back on undo.
- MCP words: `cycleText` keeps today's form, `cycle 2/5`, and says `cycle 6, repeating` (the plan wrote "review 2 of 5"). The web texts got shorter (the web list's budget held); `set_revision_schedule` sits in the manage group with a card, a hint, three find queries, the LIFECYCLE row and the README (103 tools).
- R4 stays as planned (a page's own topic is on the path and in the counts). Checked by reading rather than a test: the coverage chart's Learning rate counts reviews done and topics with a done day; a filed page has no done day, so only its real reviews count.
- The demo on dev (QA): "How the web works (demo)" with DNS lookups (weekly Monday and Thursday), Resolvers inside it, and TLS handshakes (revised with the lesson), under the subject "Web basics".

**Screens (QA, dev):** 912-934 by `recollect/tests/shots/revision-schedules.mjs` (the lesson not scheduled, the Start dialog spaced / a review added / on dates / repeating / monthly with the pages question, a page on its own schedule, its timeline with Change schedule and Stop revising, a page revised with its lesson and its Own schedule dialog, Ctrl K's revise line and picker; dark and light 1536, dark 390). 935-938 by `revision-schedules-settings.mjs` (Settings' row and its dialog, both themes). Fixed after the first look: chosen dates lost their fill; the kind tabs stretched; a stray line beside the pages question.

**Review fixes (12-05, after a second look):**
- A stored set-dates rule read back as the standard one (the read checked the dates against a far past day): `ruleOf` now reads a stored rule without the date window; a unit test round-trips every kind. It showed as Change schedule opening on 1, 3, 7, 21 and an undo of a change writing the wrong rule.
- Home's quiz header said "Review 5 of 4" on a longer schedule: Home passes the schedule's count; a repeating card says "Review 6".
- Escape inside Ctrl K's picker closed the whole palette (the note typed so far was lost): it now closes the picker only.
- An agent's topic removal undo restores a topic whose schedule is empty.
- **The write flows run to the end in a browser** (`recollect/tests/shots/revision-schedules-flows.mjs`, 14 checks against the server, all OK): Start with "Revise them with this doc" and its Undo; a page's Own schedule (weekly); Change schedule to six reviews; Stop and its Undo; Start on set days; Today naming a page's lesson and its count; Ctrl K's picker (every month) and the note saved with its first review on the 5th; Settings' default saved. Screens 939-946 (the join toast, the six-review timeline, Home, Ctrl K's monthly picker, Settings saved, Settings' dialog at 1366 and 390). Dev only: the Next.js badge sits over a toast's corner, so the script presses Undo through the element.
- Seen, not changed: at 1366 the settings sheet stays lit beside its schedule dialog (the dialog is on top and works).

**Left for him:** his look at the screens (the Start dialog first), R4, and the override's words. The paid Recall check (a 6-review and a repeating item, about $0.05) waits for his yes.
