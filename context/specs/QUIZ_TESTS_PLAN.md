# Quiz settings per subject, tests on a doc, exams on a subject

_Plan written 2026-12-18 (Fable) from Ramin's two tasks of 12-03 and his answer of 12-18. Status: **built and committed on 12-18, stages 1-7 (§11); not deployed: his deploy needs the migration `20261218130000_quiz_tests`. One real review quiz passed on 12-19 (§11, the end); the fuller real-model check of a test, an exam and multiple choice (§9) still waits for his yes.** Opus built it; nothing here was built on Fable. One additive migration. Built after [DOC_FOLDERS_PLAN](DOC_FOLDERS_PLAN.md)._

## 0. What he asked, in his words

His two tasks in Kaaga (12-03):
1. "Kaaga: quiz settings per subject (question count, difficulty, mode)"
2. "Kaaga: per-doc test + whole-subject exam, agent scores answers, pass % criteria, mastery tracking"

Asked on 12-18 what "mode" should choose, he picked **what kind of questions** and **how you answer**, and said: "idk what exactly would be best, just build the best one according to you". He did not pick "when feedback shows".

His standing words that bear on this (his Kaaga memory): "A review means answering without notes; re-reading doesn't count" (11-14); lessons are "one source for revision and quizzes" (11-24); a topic is done when he clears its checklist without notes and passes a final quiz (STUDY_FLOW_PLAN §2.4, enforced by nobody today).

The settings come first in the build because the tests use them (question count, pass mark).

## 1. Decisions

⚑ marks a call made for him that he may flip.

| # | Decision | Why |
|---|---|---|
| Q1 | **One quiz engine, three kinds of sitting.** A *review quiz* (today's "Quiz me" at a due review), a *test* (one doc, any time), an *exam* (a subject's lessons). All three are stored in the tables Recall already has (`RecallSet`, `RecallAttempt`), told apart by a `kind`. | Questions, answers and grades are the same thing in all three. One store means one history per lesson and one place the settings apply. Today the scores sit in two stores that never meet (§2). |
| Q2 | **Settings per subject, six values:** questions in a quiz (3-15, default 5), questions in an exam (5-30, default 15), difficulty (Auto, Easy, Medium, Hard), kind of questions (Mixed, Concepts, Applied), answers (Typed, Multiple choice), pass mark (50-100%, default 70). With nothing set, every quiz behaves as today (3 to 5 questions, depth by review number, typed). | His three words, with "mode" as the two readings he chose. The pass mark sits here because his second task asks for it and it is a per-subject choice. |
| Q3 | **The settings apply to every quiz of that subject:** the review quiz, the test, the exam, and a quiz or test an agent runs in a chat (the agent is told them). A doc that is in no subject uses the defaults. | "Quiz settings per subject." A setting that only one of the four honoured would read as broken. |
| Q4 ⚑ | **Difficulty "Auto" means:** a review quiz grows with the review number, as today; a test asks at the middle level; an exam at the hardest. | A test proves a lesson; an exam is the bar for the subject. |
| Q5 ⚑ | **Typed is the default; multiple choice is a setting.** A typed answer is scored by AI against his notes. A multiple-choice answer is scored by code, at no AI cost. In a test or exam "Knew it" is not offered (only "Didn't know"): a self-mark is not a test. | His own rule: answering from memory is what counts. Multiple choice is recognition, so it is offered, not the default. |
| Q6 ⚑ | **Feedback: after each answer in a review quiz and a test; at the end in an exam.** Not a setting. | He did not pick it. A test teaches as it goes; an exam is sat whole. |
| Q7 | **The score is a percent worked out by code:** a strong answer counts 1, a partial ½, a weak or unanswered one 0; rounded to a whole percent. **Passed** = the percent is at or above the subject's pass mark at the time. The mark and the percent are stored on the sitting, so changing the mark later does not rewrite history. | "Pass % criteria." The model judges each answer; the arithmetic and the verdict never depend on a model. |
| Q8 | **Two scorers, one record.** In the app, Kaaga's own AI writes the questions and scores them. In a chat (Claude Code, claude.ai, ChatGPT), the agent asks and scores, then records the whole test with one tool (`record_test`). Both land in the same history; each row says who scored it. | "Agent scores answers." His study flow runs in a chat beside the doc; the app's own AI must not be the only way in, and it costs his AI budget while a chat's does not. |
| Q9 ⚑ | **A test never moves a review by itself.** When the lesson has a review due today or earlier, a passed test offers "Also mark today's review done" (one tap; an agent is given the review's id). A test never changes a topic's status. | A surprise change to the schedule is worse than one extra tap. |
| Q10 ⚑ | **The word "mastered" keeps its meaning** (REVISION_SCHEDULE_PLAN R7: the last planned review is done). Test results use their own words: a lesson is **Passed** (with its percent and date) or **Not passed yet**; a subject shows **"5 of 7 lessons passed"** and its **last exam**. That, with each lesson's and the subject's history, is the "mastery tracking" of his task. | Two meanings on one word would make both unreadable. Whether "mastered" should also need a passed test is his to decide later (§10). |
| Q11 | **The latest test of a lesson is its state.** An older pass does not outlive a newer fail. Every sitting stays in the history. | Simple and honest. |
| Q12 | **The wire format only grows** (R11). Review quizzes keep their routes and answers; the published kaaga-setup keeps working. | Friends' PCs update later than the server. |
| Q13 | **No paid AI call while building.** Every server test uses the fake Claude (`backend/tests/helpers/claude.ts`: `FakeClaude`, `setAiClientForTests`); the browser screens mock the routes. One real-model check waits for his yes (§9). | About $3 of the $35 test budget is left. |

Not in this plan: a timer; exams across subjects; question banks he writes himself; tests on the phone pages; test results on Where you stand; changing what "mastered" means; any change to `checkpoint`'s score.

## 2. What exists today (read 12-18)

- **Recall** is the only place the server scores answers. `backend/src/services/recall/`: `startRecall` (`recall.service.ts:56-83`) needs a pending review (`revisionId` is required on `RecallSet`, `schema.prisma:1468-1501`), writes "3 to 5 questions" (`QUESTIONS_SYSTEM_PROMPT`, `prompts.ts:30-64`; `MAX_QUESTIONS = 5`, `output.ts:16`; the schema's description, `output.ts:41`), depth by review number (`prompts.ts:52-57`). A typed answer is graded strong / partial / weak by one model call (`answerRecall`, `:140-191`); "Knew it / Didn't know" needs none. `finishRecall` (`:237-261`) turns the counts into one of three results (`outcome.ts:39-45`) and moves the review. Routes are cookie-only (`routers/recall.routes.ts:14-17`), so an agent cannot use them.
- **The nightly batch** (`batch.service.ts:47-80`) pre-writes review sets with the same request.
- **Agents** quiz in the chat and report a self-made score through `checkpoint` (`WorkSession.scoreDone/scoreTotal`); they read past Recall with `get_quiz_results` (`mcp/src/tools/manage.ts:612-634`, unlisted). The playbook `quiz_me` (`mcp/src/playbooks.ts:29-38`) says "Ask 4-6 questions".
- **The two stores never meet:** Where you stand's quiz dots and `get_standing` read only session scores; Recall results reach only the coach, the brief and the stand's AI take.
- **Subject** (`schema.prisma:759-783`) has no settings; the web app can create and delete a subject but has no screen that edits one (`learningApi.updateSubject`, `lib/api/learningApi.ts:412`, has no caller). `PATCH /api/learning/subjects/:id` exists (`routers/learning.routes.ts:64`).
- **"Mastered"** is `isMastered` (`services/learning/revisions.ts:435-441`): the last planned review is done. No percent, pass mark or per-subject score exists anywhere.
- **Cost on dev so far** (AiUsage, Opus 5.5): writing one review set $0.034 on average (6 calls), scoring one typed answer $0.006 (1 call). Too few calls to be more than a first idea.
- **A wrong tool name in two texts:** `mcp/skills/kaaga-study/SKILL.md:68` and MANAGER_AND_DOCS_PLAN §3.3 say `get_recall`; the tool is `get_quiz_results`. Fix the skill's line in stage 3.

## 3. Data (one migration, additive)

`backend/prisma/migrations/20261218130000_quiz_tests/migration.sql`, by `backend/docs/MIGRATION_CONVENTIONS.md` (`npm run db:dump` first; it must sort after `20261218120000_doc_folders`). Dev and test databases only.

| Table | Change | Meaning |
|---|---|---|
| `Subject` | `quizSettings Json?` | Only the values that differ from the defaults (§4.1). Null = defaults. |
| new enum `RecallSetKind` | `review`, `test`, `exam` | |
| new enum `RecallSource` | `app`, `agent` | Who wrote and scored it. |
| `RecallSet` | `kind RecallSetKind @default(review)` | Every existing row is a review. |
| | `revisionId` becomes nullable | Required for `review` (kept by code and by a CHECK: `kind <> 'review' OR "revisionId" IS NOT NULL`). |
| | `topicId String?` → Topic `SET NULL` | A test's lesson, when the doc is one. |
| | `subjectId String?` → Subject `SET NULL` | An exam's subject; a test's subject when it has one. |
| | `settings Json?` | The effective settings the questions were written with (§4.1), as a snapshot. Null on old rows = the defaults of the time. |
| | `scorePct Int?`, `passMark Int?`, `passed Boolean?` | Set at finish for a test or an exam (Q7). Null on reviews. |
| | `source RecallSource @default(app)`, `agentName String? @db.VarChar(80)` | Q8. |
| | indexes `[userId, kind, finishedAt]`, `[docId, kind, finishedAt]`, `[subjectId, kind, finishedAt]` | The readers of §5.4. |
| `AgentEditKind` | `test_record` | An agent's recorded test (Undo removes it). Add the value the way the last enum migration did. |

No new `AiFeature`: a test's calls are metered as `recall_questions` and `recall_grade`, the rows the spend meter already has.

`RecallSet.questions` (JSON) gains optional fields per question, read by `parseStoredQuestions` (`output.ts:203`): `options: string[4]` and `correct: 0..3` (multiple choice; `correct` never leaves the server before the answer), `docId` (an exam question's lesson). `RecallAttempt` is unchanged: a chosen option is stored as `answer` (its text) with grade strong or weak.

**Readers that mean "review sittings" must now say so.** Before stage 4, grep `recallSet\.` under `backend/src` and add `kind: 'review'` wherever a reader counts or lists reviews: found so far `coach/coach.service.ts:81`, `mirror/stand.service.ts:104`, `recall/recallResults.service.ts:38`, `recall/material.ts:89` (earlier questions: see §4.2), `recall/batch.service.ts` (its include). `learningDb/subjectDeletion.service.ts:123` snapshots a deleted subject's review sets for its week of undo: extend it to the subject's test and exam sets (`subjectId = the subject`, or `topicId` among its topics), removed and restored the same way.

## 4. The engine

### 4.1 Settings (`backend/src/services/recall/quizSettings.ts`, new, pure)

```ts
export interface QuizSettings {
    count: number;        // questions in a quiz or a test: 3..15
    examCount: number;    // questions in an exam: 5..30
    difficulty: 'auto' | 'easy' | 'medium' | 'hard';
    focus: 'mixed' | 'concepts' | 'applied';
    answers: 'typed' | 'choice';
    passMark: number;     // 50..100
}
export const QUIZ_DEFAULTS: QuizSettings = { count: 5, examCount: 15, difficulty: 'auto', focus: 'mixed', answers: 'typed', passMark: 70 };
export function parseQuizSettings(value: unknown): Partial<QuizSettings>;   // stored JSON → only valid keys, clamped
export function effectiveSettings(stored: unknown): QuizSettings;            // defaults + stored
export function isDefault(s: QuizSettings): boolean;
export function settingsLine(s: QuizSettings, subject: string | null): string; // for agents (§6.1)
```

`zQuizSettingsPatch` (zod, every key optional, integers, the ranges above) validates what the app and agents send; a patch is merged into the stored value and keys equal to their default are dropped, so `null` again means "all defaults".

**Whose settings:** a topic's subject; a note's (`Capture.subjectId`); a doc that is not a topic takes the lesson above it (`lessonOf`, `docTree.service.ts:209`); otherwise the defaults. One helper `settingsFor(userId, { topicId?, captureId?, docId?, subjectId? })` in `recall/material.ts`.

**"Unchanged" for a review quiz:** when the effective settings are the defaults, the question request is byte-identical to today's except for the system prompt's one changed sentence (§4.2). A unit test holds this.

### 4.2 The question request (`prompts.ts`, `output.ts`)

The system prompt and the notes stay in front of the cache breakpoints; everything per-request goes in `questionsTask`, after the last breakpoint, as today.

- `QUESTIONS_SYSTEM_PROMPT`: replace "Write 3 to 5 questions." with "Write as many questions as the request asks for (3 to 5 when it gives no number)." Add one paragraph at the end of the depth section: "When the request names a difficulty, it replaces the review-number rule: easy is review 1's level, medium is review 2 to 3's, hard is review 4's. When it names a kind of question, most questions are of that kind." And one for the two new fields (below). `QUESTIONS_SCHEMA`'s "3 to 5 questions." becomes "The questions.".
- `questionsTask` gains an `options` argument `{ count?, difficulty?, focus?, answers?, lessons? }` and adds lines only for what is set:
  - count: `Write exactly N questions.` (in place of the final "Write the questions.")
  - difficulty easy / medium / hard: `Difficulty: <level>.` (auto in a review: no line; auto in a test: medium; auto in an exam: hard)
  - focus concepts: `Kind of question: concepts. Mostly recall and explain.`; applied: `Kind of question: applied. Mostly apply, pattern, complexity and edge: new situations, trade-offs and failure cases, as an interviewer would ask.`
  - answers choice: `Answer format: multiple choice. For each question write options: exactly four short answers in the same style and length, one correct and three mistakes a learner really makes; never "all of the above" or "none of the above". Put the correct one's position (0 to 3) in correct.`
- `QUESTIONS_SCHEMA` items gain three required fields (structured outputs need every field required): `options` (array of strings; "empty unless the request asks for multiple choice"), `correct` (integer; "-1 unless multiple choice"), `lesson` (string; "the id of the doc the question is from when the notes are several docs, else empty").
- `parseQuestionsOutput(text, max = 5, lessonIds?)`: keeps at most `max` (a hard ceiling `QUESTIONS_CEILING = 30`); a question with exactly four distinct non-empty options and `correct` in 0..3 is multiple choice, **its options shuffled by the server** (the stored `correct` follows) so the right answer's position does not lean on the model; any other question is a typed one (so a set can never be unanswerable); `lesson` is kept only when it is one of `lessonIds`.
- `MAX_QUESTIONS` stays 5 as the default; `QUESTIONS_MAX_TOKENS` (16,000) is enough for 30 short questions with their keys.
- **Earlier questions** (`earlierQuestions`, `material.ts:87`): a lesson's earlier sets of every kind count (by `topicId` for tests, as well as through `revision`), so a test does not repeat last week's review quiz.

### 4.3 The review quiz honours the settings (`recall.service.ts`, `batch.service.ts`)

- `startRecall` and `planNightlyRecall` read `settingsFor(...)`, pass count, difficulty (unless auto), focus and answers into the request, call `parseQuestionsOutput` with `max = count`, and store the snapshot in `RecallSet.settings`.
- **The nightly batch has two halves, and both need the count.** The planner builds the request; hours later the poller reads the result through `questionsFromMessage` (`recall.service.ts:30`), which today has no `max` and would keep 5 of 8. So: the pending row the batch creates carries the `settings` snapshot, `questionsFromMessage` takes `max`, and the poller passes the pending row's `settings.count`.
- **A set written before the settings changed:** when `startRecall` finds the review's ready set with **no answer yet** and a snapshot that differs from the settings now, it writes a fresh set in its place (the existing take-over path, `storeReadySet`, `:86-112`). A set he has started answering is kept as it is. A null snapshot equals the defaults.
- `answerRecall` takes `choice: 0..3` beside `answer` and `selfMark`: no model call, strong when it is `correct`, else weak; the attempt's `answer` is the chosen option's text, `quote` the question's `sourceQuote`. The answer JSON gains `correct` (the right position) for a multiple-choice question.
- `serializeRecallSet` (`db/serializers/recall.ts`): questions gain `options` (never `correct`); the set gains `kind`, `answers`, `feedback: 'each' | 'end'`, `passMark`.
- A review's result still comes from `recallResult` and still moves the schedule exactly as today.

### 4.4 Score and verdict (`outcome.ts`, pure)

```ts
export function scorePct(counts: RecallCounts): number;                 // round(100 * (strong + partial / 2) / n); 0 when n is 0
export function testVerdict(counts: RecallCounts, passMark: number): { scorePct: number; passed: boolean };
```
`RecallEffectKind` gains `'none'` (a test or an exam moves nothing); `parseStoredOutcome` accepts it and the new optional outcome fields.

### 4.5 A test (`backend/src/services/recall/tests.service.ts`, new)

`startTest(userId, { docId, fresh? })`:
1. The doc must be his to read (`findAccessibleDoc`); its material is the review's (`materialOf`'s doc branch: the doc and the pages a review of it would cover); under 150 characters is 422 `NO_CONTENT`.
2. An unfinished app test of this doc is returned as it stands (he resumes); with `fresh: true` it is deleted first. The check and the create run in one transaction holding the doc's row (`SELECT … FOR UPDATE`), the model call outside it, as `storeReadySet` does.
3. `assertUnderCap`, one question call with the subject's settings (count = `count`; auto = medium), `recordAiUsage` before the output is read, then the set: `kind: 'test'`, `docId`, `topicId` (the doc's own topic, if any), `subjectId`, `settings`, `passMark`, `source: 'app'`, `cycleNumber: 0`.

Answers go through `answerRecall` (typed answers are scored against the doc, as today; "Knew it" is refused for a test or exam with 400 `NO_SELF_MARK`; "Didn't know" is weak). Weak spots open and clear as in a review, on the doc's topic.

`finishRecall` branches on `kind`: for a test it calls no revision service; it stores `result` (the same three-way rule, for the readers that use it), `scorePct`, `passed`, and the outcome `{ result, effect: { kind: 'none', nextDay: null }, counts, scorePct, passMark, passed, review }` where `review` is `{ revisionId }` of the lesson's earliest pending review **due today or earlier**, or null (Q9). Idempotent as today.

### 4.6 An exam

`startExam(userId, { subjectId, topicIds?, fresh? })`:
1. **Lessons:** the subject's topics that have a doc he can open, in path order. Default: those with status `done`; `topicIds` chooses otherwise (any of the subject's topics with a doc). Each lesson's text is the review's material. A lesson under 150 characters is left out and named in the answer.
2. Fewer than two lessons with notes: 422 `NOT_ENOUGH_LESSONS` ("An exam needs two lessons with notes. Test the lesson instead.").
3. **The notes block:** each lesson as its own `<doc id="L1">` … `</doc>` (a new `lessonsBlock` beside `docBlock`, same escaping), in path order, cached. `EXAM_MATERIAL_MAX = 120_000` characters in all: when the lessons are longer, each is cut to an equal share from its start (a pure function `shareOut(lengths, max)`: short lessons keep their whole text and their unused share goes to the long ones). The answer says which lessons were cut.
4. **The task** (after the breakpoint): "This is an exam on the subject \"X\": N lessons. Spread the questions over the lessons as evenly as their notes allow, and set each question's lesson." with the settings' lines (count = `examCount`; auto = hard), up to 8 open weak spots across the lessons, and up to 20 questions of the subject's last two exams not to repeat.
5. One call, parsed with `max = examCount` and the lesson ids; the set: `kind: 'exam'`, `subjectId`, `docId: null`, questions carrying `docId`.

Answering: the same route. **A typed exam answer is scored against the question's answer key and source quote, without the notes** (`gradeRequest` with `material: null`; `GRADE_SYSTEM_PROMPT` already covers "If the notes are not available"), which keeps each call small. The answer JSON for an exam is `{ questionId, held: true }`: the grade is stored and not shown (Q6). Weak spots follow each question's lesson.

Finish: as a test, plus `lessons: [{ docId, title, counts, scorePct }]` and `answers: [{ questionId, grade, feedback, quote, correct? }]` in the outcome, so the summary can show every answer.

### 4.7 A test an agent ran (`recordAgentTest`, same file)

`POST /api/agent/tests` (scope `learning:write`, idempotent):
```ts
{ docId?: string; subject?: string;            // exactly one: a doc (test) or a subject by id or name (exam)
  questions: Array<{ prompt: string;           // 1..400 characters
                     answer?: string;          // what they said, at most 2,000
                     grade: 'strong' | 'partial' | 'weak';
                     feedback?: string;        // at most 500
                     docId?: string }>;        // exam: the lesson the question is from
}                                              // 1..40 questions
```
It stores a finished set in one transaction: `source: 'agent'`, `agentName` (the token's agent), `model: 'agent'`, `status: 'ready'`, questions `q1…` with empty keys, one attempt each, the settings snapshot, `scorePct`, `passMark`, `passed`, `result`, `finishedAt`. Each weak answer opens a weak spot on its lesson (`openWeakSpots`, source `recall`, the prompt clipped to 160). It answers the percent, the verdict, the pass mark, the subject's question count when the agent asked a different number, and a due review's id. Logged with `recordAgentEdit` as `test_record` `{ setId, weakSpotIds }`; Undo deletes the set and those weak spots that are still open.

**What code guarantees here:** the percent, the verdict against the stored mark, that the row says an agent scored it, and the Undo. **What is a model's judgement:** the questions, each grade, and whether the agent followed the settings and asked without notes. The row's "scored by Claude Code" is how the app tells him which kind of evidence it is.

## 5. Server routes

### 5.1 Settings
- `PATCH /api/learning/subjects/:id` (exists) takes `quizSettings` (a patch, or null to reset); `serializeSubject` (`db/serializers/learning.ts:54`) returns `quizSettings` as the **effective** six values plus `quizDefault: boolean`.
- `PATCH /api/agent/subjects/:id` (`agentSubjects.service.ts:24`) takes `quiz` the same way; the `subject_update` edit's `before` carries the old stored value and `undoSubjectUpdate` (`:60`) puts it back.

### 5.2 Tests and exams (cookie; the same AI gates as `recall.routes.ts:14`)
- `POST /api/tests` `{ docId, fresh? }` or `{ subjectId, topicIds?, fresh? }` → the set (§4.3's JSON, with `lessons: [{ docId, title, cut }]` and `leftOut: [title]` for an exam).
- Answer and finish: the existing `POST /api/recall/sets/:id/answer` and `/finish`.
- `DELETE /api/tests/:id`: an unfinished app test of his (Start over, or Leave).

### 5.3 Reading (cookie and token `read`)
- `GET /api/tests?docId=` → `{ settings, tests: [{ id, at, scorePct, passed, passMark, counts, source, agentName, missed: [{ question, grade, feedback }] }] (last 10), live: id | null, review: { revisionId } | null }`.
- `GET /api/tests/summary?subjectId=` → `{ subject, settings, lessons: [{ topicId, docId, title, status, latest: { scorePct, passed, at, source, agentName } | null }], passed, testable, exams: [{ id, at, scorePct, passed, passMark, questions, source, agentName }] (last 5) }`. `testable` = topics with a doc whose status is `done` or `in_progress`; a lesson's `latest` is its newest finished test (Q11).
- `GET /api/topics/:id/recall` (what `get_quiz_results` reads): gains `settings` and `tests` (the last 5, as above); its `sets` stay review sittings.
- Add each new route to `services/apiTokens/tokenRoutes.ts`.

## 6. MCP (`mcp/`)

**No listed tool changes: the web list (23,985 of 24,000, or 23,998 after the folders build) and the code list keep their exact size.** Everything below is an unlisted tool (group `manage`), an answer line, a playbook or a skill line.

### 6.1 Changed
- `update_subject` (`tools/pocket.ts:86-99`): new input `quiz: { count?, examCount?, difficulty?, focus?, answers?, passMark? } | null`. Answer adds `· quiz: 8 questions, hard, applied, typed, pass mark 80% (exam 15)`.
- `get_quiz_results` (`tools/manage.ts:612-634`): also takes `subject` (a name or id). Its answer starts with the settings line, e.g. `Quiz settings for System Design: 8 questions, hard, applied, typed answers, pass mark 80%; exam 15 questions.` For a doc it then lists the tests (`- 2026-12-12 · test · 85% passed (mark 70) · scored by Claude Code`) before the review sittings; for a subject it lists each lesson's latest test, "5 of 7 lessons passed", the last exams and the lessons an exam would cover.
- `get_path`'s lesson rows gain `· test 85% ✓` or `· test 55%` when the lesson has one. The text costs no budget; the path's JSON (`GET /api/learning/subjects/:id/path`, `routers/learning.routes.ts:70`) gains `test: { scorePct, passed, at } | null` per topic, read in one query for the whole path. Built in stage 6 with the other agent readers.
- Playbook `quiz_me` (`playbooks.ts:29-38`): step 2 reads "get_quiz_results for its topic: this subject's quiz settings, the questions they missed before, their open weak spots"; step 3 "Ask as many questions as the settings say (4-6 when it gives none), of that difficulty and kind, typed or multiple choice as set; weak spots first, one at a time; let them answer before you explain." Keep it under 1,400 characters (`server.test.ts:209`).

### 6.2 New
- `record_test` (level 2, Undo): input as §4.7. Answer: `Recorded the test on "CAP Theorem": 6½ of 8 · 81% · passed (pass mark 70%). Weak: "…"; "…". A review of it is due: complete_revision <id> if they want it counted.`
- Playbook `test_lesson` ("Test them on a lesson"): 1 `get_quiz_results { docId }`: the settings, earlier tests, missed questions, weak spots. 2 `read_doc`; write the questions from the doc only, as many and of the kind the settings say, missed ones and weak spots first. 3 Ask one at a time; no notes, no hints; they answer before you say anything. 4 After each answer say strong, partial or weak in a line and the right point (strong: every essential point and nothing wrong; partial: on track, a point missing; weak: wrong or "don't know"). 5 `record_test` with every question, their answer in a line and your grade; Kaaga works out the percent and whether it passed: tell them what it answers. 6 A due review is named in the answer: `complete_revision` on their yes. Then `checkpoint` (kind "review").
- Playbook `subject_exam` ("Give them an exam on a subject"): the same with `get_quiz_results { subject }` (the lessons to cover, the exam's question count), questions spread over the lessons, **no verdict until the end**, each question's `docId` in `record_test`.
- Each new or changed tool: card, README line and count (106 → 107 after folders), `LIFECYCLE` row `test` (adds `record_test`; removes: its Undo, written as the row's note the way an undo-only kind is handled there today; read the test before choosing), types, find queries. **Held queries written first and never tuned:** "give me a test on this lesson", "set my DSA quizzes to 10 questions". Tune set: "exam me on system design", "what's my pass mark", "make quizzes harder for this subject", "save the score of the test we just did". `find.test.ts`'s gates must hold.
- `mcp/skills/kaaga-study/SKILL.md`: §2's "a short quiz of 2-4 questions" stays (a lesson's own check); §3b's "a final quiz" becomes "a test (find_tools: test them on a lesson) they pass at the subject's pass mark"; §3c gets the settings sentence; fix `get_recall` → `get_quiz_results`.

## 7. The app (`recollect/`)

All UI by `recollect/DESIGN_RULES.md` and `DESIGN.md`: quiet, rows and label lines, no badges or hero numbers, light and dark. He judges built screens.

### 7.1 Quiz settings (stage 1)
- A subject's page (`/docs?subject=<id>`, `components/docs/library/SubjectPath.tsx`): its head gets a quiet "Quiz settings" entry (in the subject's ··· menu if the head has one, else a small quiet button; read the head first).
- `components/learning/quiz/QuizSettingsDialog.tsx` (new, `RcDialog`): six rows, each a label and a control built from `components/rc-ui/` (the stepper Settings uses for the daily budget; segmented choices for the three enums): Questions in a quiz · Questions in an exam · Difficulty (Auto / Easy / Medium / Hard) · Questions (Mixed / Concepts / Applied) · Answers (Typed / Multiple choice) · Pass mark. Under Difficulty, one muted line while it is Auto: "Reviews get deeper each time; a test is medium, an exam hard." "Reset to defaults" as a quiet link when anything differs. Saves on Done through `learningApi.updateSubject`.

### 7.2 The sheet (`components/learning/recall/RecallSheet.tsx`)
One sheet for all three kinds; `RecallTarget` becomes a union: `{ revisionId… }` (today's), `{ kind: 'test', docId, title }`, `{ kind: 'exam', subjectId, title, topicIds? }`; `lib/api/recallApi.ts` gains `startTest`, `startExam`, `discardTest`, the new fields and `choice`.
- **Multiple choice:** the four options as a list of rows (radio behaviour, keys 1-4, Enter checks); after checking, the chosen and the right one are marked and the quote shows, as a typed answer's feedback does.
- **Test:** the head says "Test" and the subject; "Knew it" is absent; the summary leads with `81%` and "Passed" or "Not passed yet · pass mark 70%", then the counts, then "Also mark today's review done" when `review` is set (it calls the existing complete; the button becomes "Review marked done").
- **Exam:** the head says "Exam · System Design" and "Question 4 of 15"; after an answer the sheet moves on at once (no grade shown); the last question's button is "Finish exam"; the sheet waits for the answers still being scored ("Scoring your answers…"), offers "Try again" for any that failed and "Finish without them" (they count as unanswered); the summary shows the percent and verdict, a row per lesson (title, its percent), then every question with his answer, the grade, the feedback and the quote.
- **Leaving** a test or exam midway keeps it; opening it again resumes, with "Start over" as a quiet link.
- **When AI can't run** (`recallErrorKind`): the same calm lines with "test" for "review", no "Mark as revised", and one more action: **Copy test prompt** (`Test me on my Kaaga doc "<title>" (doc id <id>). find_tools "test them on a lesson" and follow its steps.`; for an exam, the subject and "give them an exam on a subject"). A test in his chat needs none of the app's AI.

### 7.3 Where tests start and show
- **Doc page** (`components/docs/page/DocProperties.tsx`): a row "Test" under the revision rows: "Not tested yet" / "Passed · 85% · 12 Dec" / "Not passed yet · 55% · 12 Dec", with a quiet "Take a test" ("Take it again" after one). The value opens a small popover with the last sittings (date, percent, verdict, "scored by Claude Code" or "by Kaaga"). Shown for a doc he owns with enough text; the row is the only place a test starts on a doc.
- **Subject page** (`SubjectPath.tsx`): one line in the head, "5 of 7 lessons passed · last exam 78% on 12 Dec" (or "No tests yet"), with "Take the exam"; the line opens `components/learning/quiz/TestResultsDialog.tsx` (new): each lesson with its latest percent, verdict and date, then the last exams. Each lesson row on the path shows its latest percent, muted, where it has one.
- **Take the exam** opens a short step before the sheet: the lessons with a tick each (done lessons ticked), "15 questions · hard · typed" from the settings with "Quiz settings" beside it, and Start. With fewer than two lessons with notes the step says so.

## 8. Stages

The order puts **his own chat running a test** (his words: "agent scores answers") straight after the settings: it needs no AI of the app's, so it can be proven end to end tonight. The app's own test and exam come after it; their server side is proven with the fake Claude and their screens with mocked routes, and a real sitting waits for his yes (§9).

**Before stage 1:** the folders build is committed and the tree is clean in all three repos. The builder's rules are those of DOC_FOLDERS_PLAN §8, plus: **no real AI call**; **never call this session's `mcp__kaaga__*` tools (they talk to production): dev is reached through the app, the tests, or a script that opens the dev catalogue with `openCatalogue`**; load the `claude-api` skill before touching `prompts.ts` or `output.ts`; after a prompt change run the recall unit and integration files.

### Stage 1: settings, honoured by the review quiz (his task 1, the thin slice)
- **Scope:** §3 (the whole migration), §4.1, §4.2 without multiple choice and `lesson`, §4.3's count / difficulty / focus, the stale-set rule and the batch, §5.1, §7.1.
- **Tests:** unit `quizSettings.test.ts` (parse, clamp, merge, defaults dropped), `prompts` (with defaults the request's user text equals today's; each setting adds exactly its line; the count line replaces the last line), `output` (keeps up to `max`); integration `recall.test.ts` gains: a subject with `count: 8` → the fake's request contains "Write exactly 8 questions." and 8 are stored; a ready set with another snapshot and no answer is rewritten; one with an answer is kept; **the nightly batch: the planned request carries the settings, the pending row carries the snapshot, and a `succeededLine` with 8 questions stores 8**; `PATCH` validates ranges; a reset stores null.
- **He reviews:** the subject page's Quiz settings dialog (screens, light and dark, from the next free number in STATE §7).
- **Recovery:** the migration only adds columns and enum values; `quizSettings` null everywhere restores today's behaviour.

### Stage 2: agents read and set the settings
- **Scope:** §6.1 (without `get_path`'s marks), the skill's lines.
- **Tests:** mcp unit tests for `update_subject.quiz` (and its Undo through the backend's edit log test), `get_quiz_results`' settings line for a doc and a subject, the playbook's length; `catalogue.test.ts` (sizes unchanged: print them) and `find.test.ts` green; `npm.cmd run typecheck`; build `dist`, restart the backend.

### Stage 3: a test his chat runs (his task 2, the thin slice)
- **Scope:** §4.4, §4.7, §5.3 (all three readers), §6.2, `get_path`'s marks; in the app the **reading** half of §7.3: the doc page's Test row (state and history popover, no "Take a test" yet), the subject page's line, its Test results dialog and the path rows' percents; the `kind: 'review'` filters (§3).
- **Tests:** unit `outcome` (percent and verdict at the edges: 0 questions, all partial, the mark exactly met); backend `agent-tests.test.ts` (new): a doc test and a subject exam recorded; the percent with halves; exactly one of `docId` / `subject`; the stored mark does not change when the subject's mark changes later; weak spots opened; the edit row and its Undo (set gone, its open weak spots gone, a weak spot he cleared meanwhile left alone); a token without `learning:write` refused; the summary's `passed` / `testable` and `latest` follow Q11; the coach's and the stand's counts ignore tests; deleting the subject and undoing it brings the tests back. mcp unit tests for `record_test`, both playbooks' length, cards, README count, `LIFECYCLE`, `find.test.ts`.
- **Live check on dev (no AI):** a script through `openCatalogue` in the style of `backend/scripts/notebook-mcp-qa.ts`, on the QA account: `update_subject` quiz → `get_quiz_results` → `record_test` (8 questions, two partial, one weak) → `get_quiz_results` shows it → Undo from the edit log → gone.
- **He reviews:** on the QA account, a doc's Test row "Passed · 81% · scored by …" and the subject page's "1 of N lessons passed" (screens); Home › From your agent's row with its Undo.

### Stage 4: a test in the app
- **Scope:** §4.5, §5.2's doc half, the sheet's test mode, "Take a test" on the doc's row, "Copy test prompt" (§7.2, §7.3).
- **Tests:** integration `tests.test.ts` (new, fake Claude): start writes one set with the settings; a second start resumes; `fresh` replaces; "Knew it" is 400; finish stores percent, mark, verdict and moves no review (the lesson's chain is byte-equal before and after); `review` is set only when one is due. Browser: `recollect/tests/shots/quiz-tests.mjs` (new), with `/api/recall/*` and `/api/tests*` answered by Playwright route mocks from fixtures (no AI): a typed question, the passed and the not-passed summaries, "Also mark today's review done", the no-AI state with "Copy test prompt".
- **He reviews:** those screens (the real sheet needs AI: §9).

### Stage 5: multiple choice
- **Scope:** the `options` / `correct` fields (§4.2), `choice` answers (§4.3), the sheet's option rows (§7.2).
- **Tests:** unit: four distinct options kept and shuffled with `correct` following (seed the shuffle in the test), three options or a bad index → a typed question; integration: a right and a wrong choice make no model call (`fake.calls` unchanged) and grade strong / weak; `correct` is absent from the start JSON and present in the answer JSON. Browser (mocked): a multiple-choice question before and after checking.
- **He reviews:** those two screens.

### Stage 6: an exam in the app
- **Scope:** §4.6, §5.2's subject half, the exam step, the exam mode of the sheet, "Take the exam" (§7.2, §7.3).
- **Tests:** unit `shareOut` (short lessons whole, the rest shared, the total never over the max) and `lessonsBlock`; integration: default lessons are the done ones in path order; `topicIds` chooses; one lesson with notes is 422; answers come back `held`; a typed answer's grade request carries no notes; finish returns per-lesson rows and every answer; weak spots land on each question's lesson. Browser (mocked): the exam step, a held answer moving on, "Scoring your answers…", the summary with its lesson rows.
- **He reviews:** those screens and the subject page's head.

### Stage 7: wrap-up
- Backend typecheck, the recall, tests, agent and learning suites, then the full integration suite once (the known reds are in STATE §2); mcp `npm.cmd test`; app `npx tsc --noEmit` and eslint on the changed files.
- Dark and 390-wide screens of the dialog, the sheet's three kinds and the subject page.
- "As built" at the end of this file (commits, tests with numbers, screens, every place the build differs, the measured sizes of both tool lists); STATE §5-§7 (his deploy list gains `20261218130000_quiz_tests`; kaaga-setup's tools), HISTORY.

**If the night runs short:** stages 1-3 are his two tasks in their smallest whole form (settings, and a test his chat runs with the result tracked in the app). Stop at a stage's end, never inside one.

## 9. Uncertain, and how it gets settled

| Item | How it is verified |
|---|---|
| Whether Opus 5.5 keeps to "exactly N questions", four good options, and the lesson ids | The parser makes every outcome safe (fewer questions, typed fallback, no lesson). Quality is seen only in **the real-model check, which waits for his yes**: one test (8 typed) and one exam (15, half multiple choice) on the QA account's demo lessons, estimated at $0.50-0.80 in all from dev's averages; the run prints each call's cost. |
| What an exam costs | The same check. The estimate rests on 7 calls; if an exam is above about $0.60, lower `EXAM_MATERIAL_MAX` and say so. |
| Whether the changed system-prompt sentence shifts ordinary review quizzes | The request with default settings is asserted equal to today's apart from that sentence; the real-model check includes one default review quiz. |
| Whether equal shares from each lesson's start skew an exam toward the start of long docs | It does, by design, and the exam step says which lessons were cut. If he minds, the next step is sections taken in rotation (not built). |
| How agents follow the settings | Not guaranteed (a model's judgement). The record says who scored it, and `record_test` answers when the count differs from the settings. |
| Structured outputs with three more required fields | `claude-api` skill before the change; the fake's sample questions gain the fields; a schema error would show in the real-model check as a 400. |

## 10. His decisions

1. **Q4:** what Auto means (a test medium, an exam hard).
2. **Q5:** typed by default, multiple choice as a setting; no "Knew it" in a test.
3. **Q6:** an exam shows nothing until the end; a test tells after each answer.
4. **Q9:** a passed test only offers to mark the due review done.
5. **Q10:** "mastered" keeps meaning "the reviews are finished". Should it also need a passed test? That would change Home's and Progress's counts, so it is left for his word.
6. **The real-model check** (about $0.50-0.80 of the $3 left in the test budget): yes or no, after the build.

## 11. As built

### Stage 1: settings, honoured by the review quiz (12-18 night, Opus)

**Commits:**
- backend `b46a226`: the migration, `quizSettings.ts`, the request and the parser, the review quiz and the batch, both PATCH routes, the unit tests.
- backend `37f72c7`: the integration tests.
- recollect `d3da3a4`: the dialog and its entry.
- recollect `e14defb`: a long subject name wraps at the title's right.
- The backend went in two commits on purpose. A third worker started on `services/agent/*` and the `AHEAD_OF_ROUTES` list mid-stage, so the server part was committed while those files held only this stage's hunks.

**Migration** `20261218130000_quiz_tests` (additive, after `doc_folders`):
- Everything in §3, plus the CHECK `RecallSet_review_has_revision`, added by hand.
- `RecallSet.revision` keeps `onDelete: Cascade`.
- Applied to dev and to `recollect_test_quiz`. `prisma migrate diff` after the deploy is empty.

**Tests**, all run after the last change, no real AI call:
- Unit: `quizSettings`, `prompts`, `output`, `agentWrites` 54/54. Today's question-task text is pinned as two literals that were checked against the code before the change. Rerun after the last change together with the rest of `tests/unit/recall`, `agent`, `db` and `coach`: 288/288.
- Integration (`recollect_test_quiz`): `recall` + `tool-access` 34/34, and the neighbours `learning-items`, `coach`, `buddy-recall` 30/30.
- Backend typecheck 0 (both halves). App: `tsc` 0, eslint clean on the changed files.
- Browser walk `recollect/tests/shots/quiz-settings.mjs`: 13/13 checks on dev, QA account, subject DSA. It checks the server's stored values after Done, that Cancel saves nothing, that the dark dialog opens on the saved values, that Reset then Done stores null, that the rows stay put, and that QA is left on the defaults.

**Screens** (1002-1005 were taken by another worker):
- 1006 `quiz-settings-defaults-light`
- 1007 `quiz-settings-changed-light`
- 1008 `quiz-settings-defaults-dark`
- 1009 `quiz-settings-changed-dark`

**Where the build differs from the plan:**
1. **Route:** the app's subject route is `PATCH /api/subjects/:id`. The plan wrote `/api/learning/subjects/:id`, but learning routes are mounted at `/api`.
2. **What makes a ready set stale:** only a different count, difficulty or kind of question, compared on effective values. A new pass mark, exam count or answers setting never pays for a rewrite; stage 5 adds `answers` to `sameReviewQuiz`. When the rewrite can't run (review not pending, no AI, the cap, a failed or unreadable call), the stale set opens as it is: a usable set never becomes a 4xx/5xx. The rewrite takes over the same row, only while it is still live and unanswered, under the revision lock plus that set's row lock.
3. **A review asks only for non-default values:**
   - "Write exactly N questions." appears only when the count isn't 5. A subject at 5 keeps "3 to 5", and `max` stays 5.
   - Auto difficulty and Mixed add no line.
   - The Difficulty and Kind of question lines sit just before the last line, one line each.
   - A named difficulty drops the review-4 "Ask at the deepest level." line, which would contradict "Difficulty: easy."
4. **`settingsFor` and `settingsLine`:**
   - `settingsFor(userId, { topicId?, captureId?, docId?, subjectId? })` returns `{ subjectId, subject, settings }`. A doc goes through `lessonOf`, which covers the doc itself.
   - `settingsForRevision` reads the `subjectId` that `recallRevisionInclude` now selects.
   - `settingsLine` says "auto difficulty (a test medium, an exam hard)" and, with no subject, "Quiz settings (no subject, so the defaults): …".
5. **The patch schema:** `zQuizSettingsPatch` is strict, so an unknown key is a 400. A `quiz` or `quizSettings` that is a string is a 400 too.
6. **The agent PATCH:**
   - The edit's `before` holds `quizSettings` only when the settings changed, so undoing a rename never puts back settings changed since.
   - The answer adds `quiz` (the six effective values) and `quizDefault`; `editId` is null when nothing changed.
   - The summaries are "changed its quiz settings" and "put its quiz settings back to the defaults".
   - `subjectOf` now returns `quizSettings` too.
7. **Smallest guards for a set without a revision** (none exists yet):
   - `serializeRecallSet.revisionId` stays a string, `''` for such a set.
   - `finishRecall` refuses one with 409 `NOT_A_REVIEW` until stage 4 branches on `kind`.
   - The coach titles one "Review".
   - Answers read the weak spots' topic only through a revision.
   - The `kind: 'review'` filters are still stage 3's.
8. **`test_record`'s Undo** is `notYetUndoable` in `agentEdits.service.ts`, and `agentWrites.test.ts` lists it in `AHEAD_OF_ROUTES`. Stage 3 replaces both.
9. **Earlier questions** already include a lesson's sets by `topicId` (an OR with the revision's item).
10. **The app:**
    - **The entry:** a quiet text button "Quiz settings" beside "Notes · N" on one line under the path's summary. The path's head has no ··· menu, and the rail's subject menu was left alone.
    - **Labels:** the kind row is called **Kind of question**; the plan's "Questions" would read like "Questions in a quiz".
    - **Steppers:** the exam count and the pass mark step by 5. `RcStepper` gained an optional `display` prop for the visible value only.
    - **Answers:** while Multiple choice is chosen, a muted line says quizzes still ask for typed answers. Stage 5 removes it. The value is stored but has no effect until then.
    - **Position:** the dialog is held from its top (14vh), not centred, so a muted line coming or going never moves a row under the pointer.
    - **Loading:** the dialog reads the subject fresh from `GET /api/subjects` each time it opens.
    - **Saving:** Done sends only the changed keys; every value back at its default sends null.

**What stage 2 should know:**
- `PATCH /api/agent/subjects/:id { quiz }` is built and tested (patch, null, Undo). The answer carries `quiz` and `quizDefault`; a 400's message names the key (e.g. `quiz.count: …`).
- An agent can read every subject's effective settings from `GET /api/subjects` (token scope `read`, already in `tokenRoutes.ts`): `quizSettings` (six values) and `quizDefault` per subject.
- `GET /api/topics/:id/recall` does not carry settings yet; that is §5.3, stage 3.
- **Undo of a quiz-only agent edit** also puts back the name and description of that time, because `before` always carries both (as it did before this stage). A rename made in the app since would be undone with it. Carrying only what changed is a small fix in `agentSubjects.service.ts`, left alone tonight because `services/agent/*` belongs to another worker.
- The backend's `settingsLine` gives the agent wording, but mcp formats its own text, so mirror it there or add the line to an answer.
- The web and code tool lists must keep their sizes (§6). Run `find.test.ts` from PowerShell; another worker is changing `mcp/` tonight, so check `git status` before staging.

### Stage 2: agents read and set the settings (12-18 night, Opus)

**Commits:**
- backend `5e1bfea`: `settings` and `subject` on the recall route; the subject edit's Undo puts back only what that edit changed.
- root `3b665d6`: `update_subject`'s `quiz`, `get_quiz_results` by subject and its settings line, the `quiz_me` playbook, the skill's §3c, cards, README, find queries.

**Tests**, all run after the last change, no AI call:
- Backend: `tool-access` + `manager-tools-2` 13/13 (`recollect_test_quiz`); typecheck 0 (both halves); `assistant-catalogue`, `assistant-doc`, `assistant-engine` 9/9 against the new mcp dist.
- mcp: `pocket`, `manage`, `cards`, `server`, `catalogue`, `find` 54/54; typecheck 0. `quiz_me` is 674 of 1,400 characters.
- find_tools on the web door: held first 81.2% (69/85), top 3 96.5%; whole first 86.4%, top 3 97.3% of 264. The held "set my DSA quizzes to 10 questions" was written before the cards and answers `update_subject` first; the tune ones answer first too. Compared query by query before and after the cards, no other query's first answer changed.
- List sizes: code 40,051 of 42,000 and web 23,998 of 24,000 (unchanged), `find_tools {}` 5,721 of 6,000 (+45, the two titles).
- Live check on dev through the MCP catalogue, QA account, subject DSA: `get_quiz_results { subject }`, `update_subject` quiz, `get_quiz_results` by topic and by doc (the new values on the first line), `undo_edit`, the defaults again. QA's DSA was left on the defaults.

**Where the build differs from the plan:**
1. **The recall route** also answers `subject { _id, name }` (null when none) beside `settings`, because the settings line names the subject. Its `tests` (§5.3) are stage 3's.
2. **`get_quiz_results { subject }`** reads `GET /api/subjects` (already on the token allowlist) and matches the id first, then the name. This stage it answers the settings line and a pointer ("A lesson's past quizzes and weak spots: get_quiz_results with its topicId"). Lessons passed, exams and the lessons an exam covers need stage 3's summary route.
3. **One wording:** `update_subject`'s answer uses the settings line's words (`· quiz: 8 questions, hard, applied, typed answers, pass mark 80%; exam 15 questions`), not the plan's shorter "typed … (exam 15)", and adds "(the defaults)" after a reset.
4. **Titles:** "Rename a subject, describe it, or set its quiz settings" and "Quiz settings and Recall results". Both descriptions gain a sentence; nothing listed changed.
5. **The skill's §3c** now calls `get_quiz_results` before any quiz on a topic (it was only after a Recall), since the settings apply to every quiz. It names `update_subject { subject, quiz }` for changes on their word. §3b's test wording waits for stage 3.
6. **The subject edit's Undo** (stage 1's leftover): `before` holds the name only when renamed, the description only when it changed, and of the quiz settings only the values that changed, as they were (`before.quiz`, e.g. `{ count: 5 }`). Undo merges those values into the settings as they are now, in a transaction holding the subject's row, so a rename, a description or another quiz value changed in the app since is kept. Rows logged earlier undo as before: their name and description, and stage 1's whole `quizSettings` (dev only).
   - **Not built, his call:** a value the edit changed and that was changed again since still goes back to the edit's old value, as subject undos always did. The folder rename's Undo skips in that case; the brief asked only for "only what changed".
7. **An older server:** `update_subject` with `quiz` says the server keeps no quiz settings yet; `get_quiz_results` prints no settings line when the route sends none.
8. **The input is strict:** an unknown key inside `quiz` is refused by the tool, as the server would.

**What stage 3 should know:**
- `GET /api/topics/:id/recall` carries `settings` and `subject`. Add `tests` there, and `kind: 'review'` on its `sets`.
- `?by=doc` is still 404 for a doc that is not a topic's (a page under a lesson, a note's doc). `get_quiz_results { docId }` for those needs `GET /api/tests?docId=`.
- The subject branch of `get_quiz_results` is the place for the summary: replace its second line.
- find's held set has one first place to spare: 69 of 85. If "give me a test on this lesson" (held) misses first, 69 of 86 (80.2%) still passes; any further held miss then fails the gate. The playbook query "test me on caching, don't show the answers yet" answers `quiz_me` today; a `test_lesson` playbook may compete for it.
- The skill's wrong tool name (§2's last bullet) is fixed already.

### Stage 3: a test his chat runs; the results in the app (12-18 night, Opus)

**Commits:**
- backend `eb565fd`: the percent and verdict, `POST /api/agent/tests` with its Undo, the three readers, the `kind: 'review'` filters, the subject deletion, the tests.
- root `92cfc8b`: `record_test`, `get_quiz_results` by doc, topic and subject, `get_path`'s marks, the playbooks `test_lesson` and `subject_exam`, cards, README, `LIFECYCLE`, find queries, the kaaga-study skill's §3b.
- recollect `53897e0`: the doc's Test row and its history, the subject's line, Test results, the path rows' percents, the walk.
- Follow-ups after review: recollect `eeb81a4` (the subject's line reads the summary again after a status change or a move on the path) and root `166cfd5` (`get_quiz_results`' description and its `subject` input say it answers tests and exams too; no find answer changed, sizes unchanged).

**Tests**, all run after the last change, no AI call:
- Backend unit: `outcome` (the percent and verdict at the edges: no questions, all partial, the mark exactly met, halves rounded in whole numbers), the rest of `tests/unit/recall`, `agentWrites` 118/118. Typecheck 0 (both halves).
- Backend integration (`recollect_test_quiz`): `agent-tests.test.ts` (new) 10/10; with `manager-tools-2`, `paths`, `learning-items`, `coach`, `mirror`, `recall`, `tool-access`, `doc-pages`, `page-schedules`, `trash-topics` 112/112. Against the final mcp `dist`: `assistant-catalogue`, `assistant-doc`, `assistant-engine`, `tool-access`, `manager-tools-2`, `agent-tests` 32/32.
- mcp: `manage`, `paths`, `catalogue`, `cards`, `server`, `find`, `study`, `learning`, `pocket`, `remote-door` 93/93; typecheck 0. Playbooks: `test_lesson` 961 and `subject_exam` 870 characters of 1,400.
- find_tools on the web door: held first 81.4% (70 of 86), top 3 96.5%; whole first 86.5%, top 3 97.4% of 267; the playbook queries no miss (30). Every query's answer was taken before any change and compared after: no tool query's first answer changed, and no playbook query's playbook.
- List sizes: code 40,051 of 42,000 and web 23,998 of 24,000 (unchanged: `record_test` is unlisted), `find_tools {}` 5,778 of 6,000.
- App: `tsc` 0, eslint clean on the changed files; `tests/shots/test-results.mjs` 14/14 checks on dev (QA, no AI, makes nothing).
- The other suites that read the path's GET: `ahead`, `brief`, `doc-topics`, `sessions`, `stand-take`, `week` 32/33; the one red is `week.test.ts`'s Sunday review, the known red in STATE §2 (the same assertion before this stage).
- Home › From your agent on QA (looked at, not clicked): the kept test's row reads its summary, "Claude Code · … ago", Keep and Undo, with no Open (the edit has no doc).
- Not tried in a browser: the Test row on a page inside a lesson (built and covered by the server tests only), and 390 px.

**Live check on dev** through the MCP catalogue (a temporary script with its own `read` + `learning:write` token, agent name "Claude Code"; deleted after), QA account, DSA › "Sliding window": `get_quiz_results` (settings, "Tests on … none yet") → `record_test` (8 questions, two partial, one weak: "6 of 8 · 75% · passed (pass mark 70%)", the weak spot, "Their quiz settings ask for 5 questions", the due review) → `get_quiz_results` by doc (the test, scored by Claude Code, the three missed questions), by subject ("1 of 11 lessons passed") → `get_path` ("test 75% ✓") → `undo_edit` → gone. Then one test was recorded again and **left for the owner**: DSA › "Sliding window", 75%, passed, scored by Claude Code (set `cmxs7bhi4000etwxbyys6f4fa`, its Undo on Home › From your agent, edit `cmxs7bhib000otwxbvd164row`), with its weak spot on the lesson. The two revoked tokens and the two taken-back edit rows were deleted.

**Screens** (QA, 1536×730 at 1.25):
- 1020 `doc-test-row-light` (the doc's summary line)
- 1021 `doc-test-history-light`
- 1022 `subject-tests-line-light`
- 1023 `test-results-dialog-light`
- 1024 `doc-test-history-dark`
- 1025 `subject-tests-line-dark`
- 1026 `test-results-dialog-dark`
- 1027 `doc-test-not-passed-light` (a newer fail over an older pass, from a route mock)

**Where the build differs from the plan:**
1. **The arithmetic:** the brief's sitting (8 questions, two partial, one weak) is 6 of 8 = 75%. The plan's example "6½ of 8 · 81%" is one partial. The live check and the kept test say 75%.
2. **Undo:** `test_record`'s undo data is `{ setId, weakSpotIds, reopened }`. A weak spot it made goes while still open; one it opened again goes back to cleared with its old date; one open before, or cleared by him since, is left alone. With `weakSpotIds` alone, a spot that existed before would have been deleted.
3. **No doc on the edit row:** a recorded test changes no doc, so the library's "From agents" and the doc's Agent row don't list it. Home › From your agent shows it with its Undo.
4. **`testable`** also counts a lesson tested already, so "N of M lessons passed" never reads 3 of 2. A lesson's latest is keyed on its doc, never on `RecallSet.topicId`.
5. **The readers** sit on the learning router (cookie and token `read`), not behind Recall's AI gates (a token is refused there, and a server with no key answers 503).
6. **Weak spots:** a page's go on its lesson; an exam question with no lesson of the subject goes on the subject; a doc in no subject opens none (a weak spot needs a topic or a subject). Exam docIds that are no lesson of the subject come back as `notLessons`.
7. **`record_test`'s answer** names a due review only when the test passed, adds "Their quiz settings ask for N questions…" when the count differs, and answers each exam lesson's share. A trashed doc is 404.
8. **`get_quiz_results { docId }`** for a doc that is no topic's falls back to `GET /api/tests` (its settings and tests). Days are in the user's zone, read only when a test is shown. The review sittings' days are unchanged (UTC, as before).
9. **The subject deletion** also snapshots every set's answers (`recallAttempt`), the reviews' too: before, an undone deletion brought review sets back without them. A sitting whose doc was deleted for good since comes back without it.
10. **`get_path`'s marks** are built now. §6.1 put them in stage 6; the brief put them here.
11. **Find:**
    - Six playbook queries added (three a playbook, a third held), though the plan named none.
    - `get_quiz_results`' card gained "exam results" and "lessons passed": it answers a subject's exams now, and the tune query "exam me on system design" answers it first.
    - `test_lesson` has no bare "take a test" trigger ("take the pdf off my lesson note" took it), and `subject_exam` no bare "exam" ("example" holds it).
12. **`LIFECYCLE`:** the row "test result" takes it back with `undo_edit` alone, and `record` joined the adding-tools pattern, so a future `record_*` tool needs a row.
13. **The app:**
    - The subject's line is a third quiet link beside Notes and Quiz settings, not a line of its own.
    - The path row's percent reads " · test 75%" inside the title's link, as the page count does.
    - One summary read feeds the line, the dialog and the rows, since the path's answer to a reorder or a status change carries no tests.
    - "Not tested yet" shows only in the expanded properties.
    - "A doc he owns with enough text" is not checked: nothing starts a test from the row yet.
14. **The live check's order:** the screens show the kept test, taken after the check's own record, read, Undo and gone.

**His call:** "test me on caching, don't show the answers yet" still answers the `quiz_me` playbook (a review quiz, as the fixture pins), while `record_test`'s card now comes first among its tools. Whether "test me on X" should mean a scored test (`test_lesson`) is his to say; the trigger "test me on this lesson" already leads to `test_lesson`.

**What stage 4 should know:**
- `services/recall/tests.service.ts` holds `recordAgentTest` and `undoTestRecord`: `startTest` goes beside them. `finishRecall` still refuses a set without a revision (409 `NOT_A_REVIEW`): stage 4 branches on `kind`. `scorePct`, `testVerdict` and the `none` effect are in `outcome.ts`, and `parseStoredOutcome` keeps the new fields.
- `GET /api/tests?docId=` answers `live` (an unfinished app test) and `review` (the doc's own review due today or earlier), ready for the sheet's resume and "Also mark today's review done".
- `DocTestRow.tsx` is where "Take a test" goes, with the enough-text rule. DocProperties reads the tests in `load()`, which the sheet's `onFinished` already calls. `testWords.ts` has the words; `learningApi.getDocTests` and `getTestSummary` exist.
- `answerRecall` reads the weak spots' topic only through a revision: a test needs its own (the doc's lesson, as `recordAgentTest` does).
- An agent's recorded questions (kind `recall`, empty keys) count as earlier questions for the lesson, so an app test won't repeat them.
- find's held set has one first place to spare: 70 of 86.

### Stage 4: a test in the app (12-18 night, Opus)

**Commits:**
- backend `c489963`: `POST /api/tests` and `DELETE /api/tests/:id`, `startTest`, `finishTest`, the answer route's test rules, `canTest`, the tests.
- recollect `0a74789`: the Test row's "Take a test", the sheet's test mode, the walk.

**Tests**, all run after the last change, no AI call:
- Backend integration (`recollect_test_quiz`): `tests.test.ts` (new) 8/8; with `recall.test.ts` and `agent-tests.test.ts` 47/47.
- Backend unit: `tests/unit/recall` 115/115 (`prompts` gains the test's task, line by line). Typecheck 0 (both halves).
- App: `tsc` 0, eslint clean on the changed files and the walk.
- `tests/shots/quiz-tests.mjs` 19/19 checks on dev (QA, DSA's "Sliding window"). Every `/api/tests`, `/api/recall` and the review's complete is a route mock from fixtures; any other write there is aborted and counted. The server's tests are read before and after: nothing made.

**Screens** (QA, 1536×730 at 1.25):
- 1028 `doc-test-take-again-light` (the expanded row with "Take it again")
- 1029 `test-question-typed-light`
- 1030 `test-passed-light` (with "Also mark today's review done")
- 1031 `test-review-marked-light`
- 1032 `test-not-passed-light`
- 1033 `test-no-ai-light` (Copy test prompt, its toast)
- 1034 `test-question-typed-dark`
- 1035 `test-passed-dark`

**The button on the real server:** QA's DSA lessons are one-line docs, so `canTest` is false on all eleven and their row offers no test; the screens' "Take it again" comes from the mock. QA docs with real notes do offer it (`canTest` true, read on dev): "DNS lookups", "CAP Theorem (reading demo)", "Sliding window (demo)", "How the web works (demo)". **No real sitting ran** (§9): the questions and the grades of a real test wait for his yes.

**Where the build differs from the plan:**
1. **The test's request:** `testQuestionOptions` always sends the count and a difficulty (auto = medium), the kind when not mixed, and `sitting: 'test'`, which gives the task its own first line ("This is a test of these notes, not a scheduled review: …") in place of "This is review 1 of 4". The earlier-questions header says "reviews and tests". The system prompt and every review request are unchanged (stage 1's pinned literals pass).
2. **Earlier questions:** a new `earlierQuestionsOfDoc` (by `userId` and `docId`, plus the lesson's sets when the doc is one). The review's `earlierQuestions` would, for a doc with no topic, have matched every user's topic reviews.
3. **`fresh`** deletes the old unfinished test in the store transaction after the model call, not first, so a failed or capped Start over keeps the test in progress.
4. **The pass mark** is the one kept on the set at the start; a mark changed during the test is not used.
5. **Grading:** a test's typed answers are graded against `docMaterial` (the doc and its covered pages, pulled out of `materialOf`). Weak spots go on `lessonOf(doc)`'s topic, so a page's go on the lesson above it.
6. **"Knew it"** is refused before any other check (400 `NO_SELF_MARK`), also for an exam.
7. **The set JSON** gains `kind`, `feedback`, `passMark` and `subject`. `answers` waits for stage 5.
8. **The review offer** shows only when the test passed and a review is due (Q9). The outcome's `review` is set whenever one is due, as the server's readers do.
9. **DELETE `/api/tests/:id`** is built and tested; the sheet never calls it. Leaving keeps the test (§7.2 over §5.2's "or Leave"), and Start over is `POST { fresh: true }`.
10. **"Start over"** shows beside Close only on a resumed test that already has answers.
11. **`canTest`** on `GET /api/tests` is the enough-text rule, read without opening Yjs: his own doc, not in the trash, whose search words are 150 characters or more, not written yet, or with pages inside it. The start's 422 has the last word.
12. **"Continue the test"** is the row's word while an unfinished app test exists ("Take a test" there would resume without saying so).
13. **The collapsed line:** "Take a test" shows in the doc's collapsed summary line on every long doc of his that has no test yet, as "Start revising" does on the Revision row. No screen shows that state: **his call** whether it belongs only in the expanded properties.
14. **The readers:** an app test's unanswered question is listed in `missed` as weak with "Not answered.", as the score counts it.
15. **Two calm lines** say what the study chat can do; a failed start offers Copy test prompt beside Try again; too little text and a finished test offer only Close.

**What stage 5 should know:**
- `answerRecall` is where `choice` goes. It now reads `set.kind`: "Knew it" is refused for a test or an exam, `materialForSet` reads the doc for a test, and `weakSpotTopicOf` chooses the lesson.
- `serializeRecallSet(set, title, subject)` is where `options` (never `correct`) and the set's `answers` go. `testQuestionOptions` and `reviewQuestionOptions` are where `answers: 'choice'` joins the request; `sameReviewQuiz` gains `answers` (stage 1's note).
- The sheet's question block is in `RecallSheet.tsx`. The option rows replace the textarea when a question has `options`. The test summary (`TestSummary`) and the review summary already read `counts`, so a chosen option graded strong or weak needs no change there.
- `quiz-tests.mjs`'s fixtures and route mocks take a multiple-choice question as they stand. Its picture numbers are 1028-1035, so the next free one is 1036.

### Stage 5: multiple choice (12-18 night, Opus)

**Commits:**
- backend `1e0ef74`: the schema's two fields, the prompt line and the task line, the parser and its shuffle, `choice` answers, the set and answer JSON, the batch's poller, the tests.
- recollect `ac918e4`: the option rows in the sheet, the focus fix, the dialog's muted line gone, the walk's `PART=5`.

**Tests**, all run after the last change, no AI call:
- Backend unit: `tests/unit/recall` 124/124. The parser is tested with a seeded shuffle: four options kept and shuffled with `correct` following, and every position reached over 40 seeds. Three or five options, alike or empty ones, and a bad index all give a typed question. Options are dropped when the request asked for none. The choice line is checked in a review and in a test.
- **"Unchanged apart from the planned line":** without its one new line, the system prompt's sha256 is the one taken from the code before the change (3,849 characters). The schema without its two new fields matches its old hash too. A default review quiz's task is the pinned literal, byte for byte.
- Backend integration (`recollect_test_quiz`): `tests.test.ts` 11/11 and `recall.test.ts` 31/31, 42/42 in one run. A right and a wrong choice make no model call (`fake.calls` unchanged, no `recall_grade` row) and grade strong and weak. `correct` is absent from the start JSON and present in the answer JSON. Also covered: 0 as a choice, the nightly batch both ways, and a typed review set rewritten as multiple choice.
- The neighbours `agent-tests`, `buddy-recall`, `coach` 22/22. Typecheck 0 (both halves).
- App: `tsc` 0, eslint clean on the changed files.
- `PART=5 node tests/shots/quiz-tests.mjs` 21/21 checks on dev (QA, DSA's "Sliding window", every test and recall route mocked, nothing made).
- Stage 4's typed walk, rerun after the sheet's change: 19/19. Its pictures went to the scratchpad through `OUT=`, so 1028-1035 are untouched.

**Screens** (QA, 1536×730 at 1.25):
- 1036 `test-choice-picked-light`
- 1037 `test-choice-checked-light` (a wrong pick: "Right answer" and "Your answer")
- 1038 `test-choice-picked-dark`
- 1039 `test-choice-checked-dark`

**Where the build differs from the plan:**
1. **Options are kept only when the request asked for them** (the subject's answers setting; the batch's poller reads the pending row's snapshot). The plan kept any question with four good options. This way a typed quiz stays typed by code, even when the model sends options anyway.
2. **The parser's signature** is `parseQuestionsOutput(text, max, { choice, random })`, an object in place of the plan's positional `lessonIds?`. `random` seeds the shuffle in tests. Stage 6 adds `lessonIds` to the object.
3. **The system prompt's line** is one item under "For each question, also write": "options and correct: when the request asks for multiple choice, the four options it describes and the correct one's position in them (0 to 3); otherwise an empty list and -1. Write answerKey and sourceQuote either way." The last sentence matters because the parser drops a question without an answer key. Options are clipped at 200 characters, and "alike" ignores case and spaces.
4. **A wrong choice's feedback** reads `You chose "X"; the answer is "Y".` (the plan named none). The tests' history and `get_quiz_results`' missed lines show it. The sheet hides it, since the rows already say it.
5. **The answer JSON** carries `correct` and also `choice` (null for "Didn't know"). An answered choice question's attempt in a resumed set carries both too, so a resumed test can mark it. A question never carries `correct`.
6. **The set's `answers`** comes from its questions ("choice" when any has options), not from the snapshot. A set asked for multiple choice whose options all fell back reads "typed".
7. **The server is lenient where the plan said nothing:**
   - A typed answer to a choice question is still graded by the AI, for an app that knows no options (Q12).
   - "Knew it" on a choice question in a review is still accepted by the server; the sheet doesn't offer it.
   - A choice for a typed question is 400 `NOT_MULTIPLE_CHOICE`.
   - The body takes exactly one of answer, self-mark and choice.
8. **The sheet:**
   - Each row has its key 1-4 in a small kbd square, and the native radio sits inside the row.
   - The picked row is on the selected fill with its key dark.
   - After checking: the right row is on the good tint with "Right answer" and a check ("Your answer" when he picked it). A wrong pick says "Your answer" with the slash. The rest step back to ink 2 and lock.
   - The first row has the focus when a question opens.
   - Enter checks only from a row or the sheet itself, never on a button.
9. **A fix that also served typed answers:** "Next question" reused the "Check answer" button's element, so its `autoFocus` never ran. After a check the focus fell to the dialog, and Chrome drew its default ring around the whole sheet. The two action rows now have their own keys.
10. **The walk:** `PART=5` deletes and takes only 1036-1039, and `OUT=` sends the pictures elsewhere.
11. Stage 1's muted line under Answers in the Quiz settings dialog is gone.

**Known, not built (his call):**
- **Re-answering replaces an attempt**, as before. Once `correct` comes back, a second POST with the right choice turns a weak answer strong. Typed answers have the same hole (the quote shows the answer), and the sheet never re-answers. The smallest guard: the first answer to a choice question stands.
- **No real sitting ran (§9).** Whether Opus 5.5 writes four good options with the right `correct` is seen only in the real-model check that waits for his yes. The parser makes every outcome safe.

**What stage 6 should know:**
- **The exam's task** needs `answers: 'choice'` too: build its options the way `testQuestionOptions` does, and `CHOICE_LINE` follows.
- **The parser:** pass `{ choice, lessonIds }` to `parseQuestionsOutput`.
- **Held answers must not leak `correct`** (Q6):
  - `answerRecall` returns `serializeRecallAttempt(…, question)`, which adds `correct` and `choice` for a choice question. An exam's `{ questionId, held: true }` must branch before that.
  - `serializeRecallSet` adds them to an answered choice question's attempt. A resumed exam must pass no question there.
  - The finish's `answers[].correct` comes from the stored question.
- **The sheet:** `Options` takes `answered` and draws the marks. In an exam a choice moves on at once, with no marks, so `answered` stays false there or the rows aren't shown again.
- **Fixtures and pictures:** the fake has `sampleChoiceQuestions(n)` (the right option first; the server shuffles). `quiz-tests.mjs` takes `PART=`. Screens 1040-1047 are free (1048-1054 and 1070-1075 are taken).

### Stage 6: an exam in the app (12-18 night, Opus)

**Commits:**
- backend `32a5ecc`: `POST /api/tests { subjectId, topicIds?, fresh? }`, `startExam` and `finishExam`, `lessonsBlock`, `shareOut`, the exam's task and request, the schema's `lesson`, held answers, the first answer standing in a test or an exam, `liveExam` on the summary, the tests.
- recollect `a154e72`: "Take the exam" on the subject's line, the exam step, the sheet's exam mode, the walk's `PART=6`.
- Follow-up after review: recollect `6e689de`. A resumed exam with a gap moves on to the next question with no answer yet (by index it would have asked held ones again, and their 409s would have dropped his answers). "Start over" is a test's only. A test whose reply was lost reads itself again on 409.

**Tests**, all run after the last change, no AI call:
- Backend unit: `tests/unit/recall` 130/130. `shareOut` at its edges and never over the max; `lessonsBlock`'s labels, order and escaping; the exam's task line by line with its caps (20 earlier questions, 8 weak spots) and multiple choice; the request's cache breakpoints. The schema without `options`, `correct` and `lesson` still has its hash from before stage 5, and a default review's task is still stage 1's pinned literal.
- Backend integration (`recollect_test_quiz`): `exams.test.ts` (new) 9/9. With `tests.test.ts` and `recall.test.ts`: 51/51. `agent-tests` and `coach`: 20/20. Typecheck 0 (both halves).
- App: `tsc` 0, eslint clean on the changed files.
- `PART=6 node tests/shots/quiz-tests.mjs` 24/24 checks on dev (QA, DSA), after the follow-up. The summary and every `/api/tests` and `/api/recall` call are route mocks; a typed answer is held after a pause and q4 fails once. It also walks a resume with a gap (q1 and q3-q5 held): "Question 2 of 5" with "Finish exam", only q2 sent, then the result. The server's exams were read before and after: nothing made.
- Stage 4's typed walk, rerun after the follow-up: 19/19. Stage 5's choice walk: 21/21. Both sent their pictures to the scratchpad, so 1028-1039 are untouched.

**Screens** (QA, 1536×730 at 1.25):
- 1040 `subject-exam-line-light` (the line with "Take the exam")
- 1041 `exam-step-light`
- 1042 `exam-question-held-light` (question 2, right after a typed answer was sent)
- 1043 `exam-scoring-light` ("Scoring your answers…", "1 still to score")
- 1044 `exam-scoring-retry-light` (one answer not scored: Try again, Finish without it)
- 1045 `exam-summary-light`
- 1046 `exam-step-dark`
- 1047 `exam-summary-dark`

**Where the build differs from the plan:**
1. **Lesson ids:** the notes block labels the lessons `<doc id="L1">`, `L2`, … in path order. The parser takes `lessonIds` (the lessons' doc ids, in block order) and stores a question's label, or a lesson's own id, as its `docId`. Any other label gives the question no lesson.
2. **The `lesson` field:** the schema's description explains it ("the id of the doc the question is from when the notes are several docs, else an empty string"), and so does the exam's task. The system prompt is unchanged: stage 5's line already covers the plan's "one paragraph for the new fields", and every review request stays as it was.
3. **The exam's task:** the plan's words, plus "each in its own <doc> with an id" and "set each question's lesson to the id of the doc it is from". The weak spots are taken from the lessons in turn (one from each, round and round, up to 8), and each line carries its lesson's label. Earlier questions come from the subject's last two exams of any scorer.
4. **The lessons:** `topicIds` ids that are not the subject's topics with a doc are ignored, not a 400. Lessons in the trash, or ones he can no longer open, are skipped. A cut lesson is cut at a line's end when one is near.
5. **`lessons` and `leftOut`** come only with the start that wrote the exam (there is no column for them). A resumed exam's `lessons` are its questions' lessons with `cut: false`, and its `leftOut` is empty.
6. **Held answers:** an exam's answer is `{ questionId, held: true }`. A resumed exam's attempts are held too, so no grade, words, quote, right option or choice leaves before the finish (not only `correct`).
7. **The finish's `answers`** carry `docId`, `answered`, `answer` (his text, or the option's text) and `choice` beside the plan's fields. An unanswered question reads "Not answered." with its source quote. Lessons come in path order; a question with no lesson counts in the percent but in no lesson's row. `review` is null.
8. **Weak spots:** a question with no lesson opens none. Stage 3's recorded exam puts those on the subject; the app's exam doesn't.
9. **The first answer stands** (the brief's fix of stage 5's hole), in a test and an exam: 409 `ALREADY_ANSWERED`, checked before any model call and again under the set's row lock, where the attempt is created rather than upserted. A review still replaces its attempt. A failed grading stores nothing, so it can be tried again.
10. **`liveExam`** on `GET /api/tests/summary`: the line reads "Continue the exam", and the step offers "Continue the exam" and "Start a new one" (fresh, on the ticked lessons). Resuming ignores the ticks. The sheet offers no "Start over" on an exam: on one resumed through "Continue the exam" it would have started a new exam on the done lessons, not the ticked ones.
11. **The step:**
    - A lead line, then the settings line above the lessons, so a long path never pushes it out of sight.
    - Each lesson has its status. Clicking the row or the tick toggles it.
    - "Tick at least two lessons." shows below the list.
    - "Quiz settings" closes the step, opens the dialog, then brings the step back with the summary read again.
12. **The sheet:**
    - The title is "Writing your exam", then "Question N of M", "All N answered" while scoring, and "Your result" at the end. The subject stays on the line above.
    - The first question notes the lessons left out or asked from their start.
    - "Finish without it" or "Finish without them", by count.
    - A 409 `ALREADY_ANSWERED` on a retry counts as held. In a test, a 409 reads the test again, so the stored grade shows.
    - An exam moves on to the next question with no answer yet, and "Finish exam" shows when no other question is open (a resumed exam can hold answers after its first open one).
    - A cap or a failure mid-exam is a failed answer, never the whole-sheet fallback.
    - Done at the summary's end is not focused, so the result opens at its top.
    - "Copy exam prompt" replaces "Copy test prompt" for an exam.
    - 422 `NOT_ENOUGH_LESSONS` has its own calm line.
13. **One process slip:** the unit test block for the exam was first appended to `prompts.test.ts` with a bash heredoc, against the rule. The bytes were checked (the escaped `<\/doc>` came through), and every later change went through Edit.

**Known, not built (his call):**
- **No real sitting ran (§9).** Whether Opus 5.5 spreads the questions and labels them well, and what an exam costs, is seen only in the real-model check that waits for his yes.
- **A long lesson is asked from its start:** its share is cut from the start of its notes (§9's item, unchanged). The sheet's first question says which lessons were cut.
- **Not tried in a browser:** 390 px, and the step's "Continue the exam" (mocked `liveExam` null in the walk; the server's `liveExam` is covered by `exams.test.ts`).

**What stage 7 should know:**
- The full suites are still to run: the backend's recall, tests, agent and learning suites, the full integration suite once, mcp `npm.cmd test`, and the app's `tsc` and eslint.
- The 390-wide and dark screens still to take: the step, the exam sheet (question, scoring, summary) and the subject's line. The light and dark pictures of 1040-1047 are desktop only.
- Screen numbers: 1040-1047 are used now. 1048-1054 and 1070-1075 were taken before; 1055-1069 were free at the end of this stage (checked in `screens/`).
- The app's `RecallSet.docId` type is `string | null` now, and `attempts` may hold `HeldAnswer`s (`isHeld`).
- An app exam is listed by the readers as any exam (`source: 'app'`), so `get_quiz_results { subject }` shows it as Kaaga's.

### Stage 7: wrap-up (12-18 morning, Opus)

**Commits** (not pushed): recollect `87f8f82` (the exam step's rows on a phone) and `296a149` (the walk's `PART=7`); this section in the root repo. No backend or mcp change.

**The suites**, run after tonight's last backend commit (`32a5ecc`) and last mcp commit (root `0170ca6`); no real AI call:
- Backend typecheck 0 (both halves).
- Backend unit: 1376/1376 (104 files).
- Backend integration, the whole project on its own database (`recollect_test_final`, created and migrated on first use): **1057/1062** (132 files, 624 s). The five reds:
  - **Known** (STATE §2): `week.test.ts`'s Sunday review and `buddy-decide.test.ts`'s J11.
  - **Three new, all clocks.** None is tonight's work. No commit since 12-18 00:00 touches these three tests, `src/services/buddy/`, `sessions.service.ts`, `leetcode.service.ts` or their controllers. Tonight's changes nearby only add things: the learning router's two test readers, and the fake Claude's question samples (which these tests don't use). The dates below match the values received. Each still fails alone (the three files: 23/26).
    1. `buddy-capture.test.ts`, "done when: a task and a private worry from one message…". The drain is pinned to 11-16, and the counts it writes land on that day. `/api/buddy/usage` shows only the last 30 days from the real today (`buddyUsage` in `spend.ts`), so since 12-16 `kept`, `notes` and `items` read 0. `seen`, written today, still reads 3.
    2. `buddy-day-active.test.ts`, "LeetCode: a username is checked, then the last 30 days come in…". The two problems it expects were solved on 11-14 and 11-16, and `PUT /api/leetcode` imports 30 days back from the real clock (`FIRST_IMPORT_DAYS` in `leetcode.service.ts`). It has imported 1 of 2 since the evening of 12-14, and 0 since that of 12-16.
    3. `session-spans.test.ts`, "a checkpoint made the row first…". The checkpoint makes the row at the run's own time, and the hook then sends a span of 10:00-10:25 IST *today*. The hook's start replaces the row's only when it is earlier (`sessions.service.ts`: "an earlier start than the row's … is kept"). Run before 10:00 IST, the row keeps the run's time: 07:54 and 07:57 here. By that rule it passes when run after 10:00 IST (not seen: the test ran only before).
    - Each fix belongs in its test (a day taken from the real one, as `work-picture.test.ts` got tonight in `aa76871`), not in the code. Not this plan's, so left for the orchestrator.
- mcp: typecheck 0; `npm.cmd test` 389/389 (34 files, 28 s).
- **List sizes**, measured from the built `dist` with `scripts/catalogue-report.mjs`: code 40,336 of 42,000 (46 tools), web 23,998 of 24,000 (35 tools). Code was 40,051 after stage 3; bugs 13 and 14 raised it (their commits say so). No quiz stage after 3 changed a listed tool, since `record_test` is unlisted.
- App: `tsc` 0; eslint clean on the 15 files the quiz stages changed, run after this stage's two commits.

**Screens** (QA, the walk's own route mocks: no AI, nothing written). `PART=7 node tests/shots/quiz-tests.mjs`: 37/37 checks after the fix. The server is read before and after: the same exams and tests, none in progress, DSA's quiz settings as they were.
- Dark at 1536×730 (1.25):
  - 1055 `subject-exam-line-dark`
  - 1056 `exam-question-held-dark`
  - 1057 `exam-scoring-dark`
- 390×844 (2×), light and dark:
  - 1058-1059 `subject-line-light-390`, `-dark-390`
  - 1060-1061 `quiz-settings-light-390`, `-dark-390` (opened and cancelled; a write to `/api/subjects` would be aborted and counted)
  - 1062 `test-question-typed-light-390`
  - 1063 `test-choice-checked-dark-390`
  - 1064 `test-passed-light-390` (with "Also mark today's review done")
  - 1065-1066 `exam-step-light-390`, `-dark-390`
  - 1067 `exam-question-light-390`
  - 1068-1069 `exam-summary-light-390`, `-dark-390`
- Each 390 picture checks that the page, and the dialog or sheet, is no wider than the screen. All fit. Next's dev badge is hidden in them (at 390 it covered the dialog's Done); it is not in production.
- Taken in dark before this stage: the dialog (1008-1009), Test results (1024-1026), the test's question, result and choices (1034-1035, 1038-1039), the exam's step and result (1046-1047).
- Fifteen numbers, so the test at 390 is split across the themes: its question and result in light, a checked choice in dark. The next free screen number is 1077 (1076 is the other worker's).

**Fixed: the exam step on a phone** (recollect `87f8f82`). Below 520 px, Test results' rows turn into a column, the title over its state. The step's rows reuse them, with `align-items: center` for the tick. So at 390 each lesson's tick and title stood centred mid-screen, with "Done" centred under it. The step's rows now keep one line there, as on a laptop: the tick and the title at the left, the state's one word at the right. Test results' rows are unchanged. The fix is inside the 520 px rule, so the desktop pictures (1041, 1046) and stage 6's walk are unaffected.

**Looked at and left** (not broken; his call):
- The step's Cancel and Start sit at the footer's left (the footer's default). The Quiz settings dialog it opens, the folder dialog and the schedule dialog put theirs at the right. Moving them is one wrapper (`flex w-full justify-end gap-2`, as in `FolderDialog.tsx`).
- On the subject's page the links sit 10 px left of the summary above them (`.path-summary`'s padding against the links' −6 px margin). It was so before stage 1, with Notes alone.
- At 390 the subject's line wraps after "1 of 11 lessons passed", so "Take the exam" starts a second line.
- At 390 a checked choice's mark ("Right answer", "Your answer") keeps the row's right part, so a long option wraps to four lines (1063).

**Still his:**
- The deploy, with the migration `20261218130000_quiz_tests` (it sorts after `20261218120000_doc_folders`). The mcp side (`record_test`, `update_subject`'s quiz, `get_quiz_results` by subject) reaches friends' PCs with his next kaaga-setup publish.
- The real-model check (§9), about $0.50-0.80 of the test budget.
- §10's decisions, stage 3's "test me on X", and stage 4's "Take a test" on the collapsed line.

### After stage 7 (12-18 morning)

- Home's review Quiz me sheet walked with mocked routes (`PART=review` in `tests/shots/quiz-tests.mjs`): 25/25, "Knew it" offered in a review, focus on "Next question" after a check; one old word fixed ("1 of 3 answers strong"), app `8c631ea`; screens 1077-1080.
- **The real-model check could not run:** with his yes (~$0.04, one review quiz on QA), the first call stopped at "The AI is paused: the Claude key was not accepted" (dev's `CLAUDE_API_KEY` refused; nothing spent). Run it once the key works, before the deploy: every question request now carries the changed instruction and the new answer-format fields.
- **12-19, the key replaced: the small check passed.** One real review quiz on the QA account through `startRecall` (Opus 5.5): the API took the new answer format, 5 questions came back, and one typed answer was graded weak ($0.0396 + $0.0197 = $0.0593). Not covered by it: a test, an exam, multiple choice, and how well the lesson labels are spread (§9).
