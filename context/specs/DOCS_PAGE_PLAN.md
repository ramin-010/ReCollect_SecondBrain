# The Docs page, redesigned (12-23 to 12-24)

**His ask (12-23 ~15:05, over `/docs`):** "Now lets see how well we can design this page to the quality of actual real product". The bar, in his words: "if a big product companny liek notion, google or gpt had to build it would it be like this ??"; "we don;t have to copy them but we need to take inspiration how they make theier feature and ui look so premium, storng , smart and better while beiing sleek".

**Status (12-24 ~14:00): built, accepted, `/docs` on dev, and committed** ("yeah you can replace the docs page"; of the spacing, "yeah good enoght but reduce the gap a bit": done, 58 px rows). `/doc-v5` leads there with its query. **On his word ("yeah do it … and yeah delelt eht old docs pages") the library before it and the trial pages `/doc-v1` to `/doc-v4` are deleted** (§4, 1). Commits: app `c737c31`, backend `6bc5cf9`; not pushed, not deployed. The backend must be deployed before the app.

## 1. What he saw and said

| # | What | His words |
|---|---|---|
| 1 | One list with the day printed once in the left margin, as a diary; first words after each title (on `/docs` itself) | "Naah i don;t like the new /doc you need to thing bettter and present me differnet options in the with diff url liek /doc-v1, v2 and all". Archived: `context/archive/docs-library-diary-2026-12-23/` |
| 2 | Four options: v1 Pages (miniature pages), v2 Reader (list and doc side by side), v3 Contents (subjects as chapters), v4 Desk (two cards, then a table) | "i don;t like any of them but still i want to work on the v4 more … i like the top go on with and to reive part but below it we need to plan bettter": think of 6 subjects, the difference between subjects and the tabs, and a subject's Notes, Quiz settings, tests and exam |
| 3 | v4: subjects as six cards with progress bars, then a table | "i don;t like this builkiness subjects btns here and also mainatain the side padding rules of our app" |
| 4 | v4: one plain list of names, as Google Drive | "wtf is this shit i mean i am disaappointed in you … you … have acces to … the interniet then why can;t you come up with smthg good" |
| 5 | v4: two columns, docs as rows with a picture and first words | "if you a tech lead of big prodcut company would you want to keep this desing for this page or not … i want you to selfreflect and want to know your honest thoughts". My answer: no; 3 docs on the first screen against 13 before, grey-bar thumbnails for most docs (8 of 27 have a picture), "due" said four times, no job settled |
| 6 | **v5 (12-23 night): one job, carry on or find any doc in seconds** (screens 1125 to 1127) | "yes build it as /doc-v5 and keep v4 untouched" |
| 7 | v5's subject page (12-23, near midnight; 1128 to 1130) | over his DSA page, still v4's: "i have the same question when you are inside a subject would you ship it ?" My answer: no (an empty page as the biggest thing, "11 of 11 done" beside 10 due, "Revise next" that only opened the doc, a Tests card of absences, 4 lessons on the screen, notes as bare names). "yes rebuild the subject page in /doc-v5" |
| 8 | Two marks (12-24, 09:24; 1131, 1132) | "i don;t like that dot infornt for subj name , can it be smthg else maybe a roudner ring or smthg but what would it reprsent and in the lessons have that circle shapes of doted,start, or completed like orginal one instead": the subject's ring in place of the square; the path's own circles in place of the numbers |
| 9 | One ink (12-24, 10:08; 1133 to 1135) | "those colors for differnt subject thing i don;t like it it make it bit funky , you have to give the identity to the subject right ? but is there a better way to do so while being sleek and premium"; "there is not back btn"; "main page still msising some detail"; of the folders "i don;t think so so remove it beucase folder gonna hold up docs anyway which are showin up inthe doc list": icons, a back arrow, a line under "Docs", each subject's next lesson, no folders |
| 10 | **Docs walked from nothing as a new person, and by MCP** (12-24, 10:24 on; 1136 to 1141) | "Now you are bit pissing me off … idk why you are not self reflecting , where is the subject creation btn ? … act like a user coming up and actually making subject, docs, revision and notes, and test and all … for every featuer aks the quesiton from yourslef that would you ship it if it were a popular product … just change or improve or build it , i give you freedom … using mcp to do the same thing". §5 |
| 11 | It becomes `/docs` (12-24 noon) | "also yeah you can replace the docs page" |
| 12 | Calmer (12-24, 12:20; 1142, 1143) | "make sure those subject ring have some common color to represent and the left side ikd why but looks bit cluttery": one green on every ring; no box round an icon and no small diagram in a row; first words a step quieter |
| 13 | Spacing in steps (12-24; 1144, 1145) | "i still feel some conjestion or idk proper spacing or what is the problem": every gap was 9 to 16 px (squeezed for eight docs on a screen, my target, never his) |
| 14 | A bit tighter (12-24, 13:05; 1146, 1147) | "yeah good enoght but reduce the gap a bit betwenen the list": rows 62 → 58 px, so 16 px between two docs (it was 20, and 10 before that) |

## 2. What real products do (looked at as pictures, 12-23)
Notion's Library (tabs are words with an icon, only the chosen one has a fill, no box), Readwise Reader (a row = picture, title, first words, facts, progress; places at the side), Craft (documents as their pages), Google's notebooks (few things, each with its own picture). In common: **every row shows something real; one thing leads; the chrome is almost not there; one grid.** Copies of the pictures: scratchpad `docs/refs/`.

## 3. The page as built
**One job:** carry on, or find any doc within seconds. **Kinds of things, never mixed:** a subject is a place (right column, its own page); the tabs only change which docs the list shows; a subject's exam, tests, notes and quiz settings live on its page.

**Frame and spacing.** The app's frame: 1160 wide (1200 from 1600 px), 40 at the sides, 28 above; one left edge at 104 px from the sidebar at 1536, the same at the right. Columns: the rest, and 372 px, 24 between. **Gaps in steps (px):** 2 inside a row, 16 between rows, 22 from the line to the cards, 28 from the cards to the tabs, 36 from a doc's words to its subject. **One number for every row: `--row: 58px`** at the top of `find.css` (docs, lessons, subjects; 60 on a phone). Six docs on the first screen at 1536 × 730.

**Colour.** One ink. A subject is known by a line icon read from its name (`SubjectMark.tsx`: 21 rules in order, else its initials), never by a colour. **One green means learned:** the ring that fills with a subject's lessons, the review bars, "Mastered". A board on the card is drawn in ink; his own drawings keep their colours.

**The main page.**
- The line under "Docs": "23 docs · 17 of 20 lessons learned · 1 mastered".
- "Go on with" (132 px): the last edited doc that has words; its picture, or how its page begins when it has more than 180 characters, else only the words. With no doc yet: the first lesson planned.
- Tabs: Recent, Pinned, Shared, From agents (one with nothing in it is not offered); at their end sort and trash. "All 15", the trash and a folder's link open as a tab of their own until closed.
- A row: icon, title, first words, subject (else its folder), day; the menu takes the day's place. The doc on the card is not said again. **"Fading"** beside a title: revised at least once and now later than that review's whole interval (my rule, his to flip).
- Right: "To revise" (the three that have waited longest; "All N"; with nothing due, what is coming up and when) and Subjects ("+"; ring, next lesson or "Exam in progress", "6 of 9"; a menu: Rename, Delete).
- Nothing in the library: `FindStart`, three ways to begin.

**A subject's page (`/docs?subject=<id>`).** A back arrow, the ring, the name, a switcher, its menu. One line ("11 learned · 10 to revise · 1 mastered"). The card: the lesson in progress or next, else the review that has waited longest; "I've learned it" on a lesson in progress with something written (ticks it, starts its reviews, Undo); "Quiz me" on a due review (Recall's sheet on that review: his AI key). Tests: the exam's button (once two lessons have something written), the last score, "Lessons passed" once something was tested, a gear for the quiz settings. Lessons: the path's circles (dotted, half, ticked); a word at the end only for Fading, Mastered, In progress, Planned; the whole row opens, a planned one gets its doc and is started; "Add lessons", or paste a list. To revise: the same rows by waiting, Quiz me on hover. Notes: "+", each with its first words.

**Search and address.** Titles at once, from three letters the server's text search, the match marked. `?show=`, `?folder=`, `?q=`, `?subject=` hold where he is, so Back from a doc finds the same list; `?id=` (old links) opens the doc. **A folder has no place on the page:** its link (in a doc's sidebar "View folder", or a doc's trail) opens it as a tab with New doc here, Rename and Delete.

**Under 1100 px** one column: the cards, the tabs and docs, then the subjects.

**The doc page, changed with it.** Docs / Subject / Lesson in the trail; Previous and Next lesson at the foot; a new doc's caret in its title from a template too, a lesson's in its empty page; "Tomorrow" for tomorrow's review, with Mark as revised and Timeline in the open properties until it is due; icons for subjects there, in New doc and in the sidebar's library.

**The server.** A doc filed under a subject is **in progress** (an agent's too); starting its revisions makes it learned; opening a planned lesson starts it; an agent's undo puts the state back (`createTopic`, `ensureTopicDoc` in `items.service.ts`, `startItemRevisions` in `revisions.service.ts`, `learningEdits.ts`, `agentEdits.service.ts`). `GET /api/docs/previews` (every doc's first blocks and first board, in memory until the doc changes), `GET /api/docs/:id/drawing/:canvasId` (a drawing's stored PNG), `GET /api/docs/:id/read` (only v2 uses it), `excerpt` on `GET /api/docs`. A new arrow on a board goes round the other boxes (`wayBetween` in `diagram/merge.ts`). No migration.

**Code.** `app/(app)/docs/page.tsx` → `components/docs/options/`: `OptionFind.tsx` (the page), `FindSubject.tsx`, `FindParts.tsx` (the card, Fading), `FindStart.tsx`, `FindTrash.tsx`, `SubjectActions.tsx` (make, rename, delete, undo), `SubjectMark.tsx` + `subject-mark.css`, `find.css`, and from the trial pages `useLibrary.tsx`, `parts.tsx`, `DeskParts.tsx`, `TestsCard.tsx`, `useStanding.ts`, `options.css`. `components/docs/pages/LessonFootNav.tsx`; `SubjectPath.tsx` (`bare`, `stateOf`, `underOf`, `onPath`, `addAsked`), `DocNotes.tsx` (`said`, `unlabelled`, `empty`), `RecallSheet.tsx` ("To read again"), `QuickTaskAdd.tsx` (Ctrl K knows the open subject).

**Checks** (in `recollect/`, one after another): `node tests/shots/doc-find.mjs` (25, ~10 s, the QA account, writes nothing), `node tests/shots/doc-journey.mjs` (24, ~60 s, a new account each run, removed at its end, no AI). Last runs 12-24 ~13:10 to 13:20: 25/25 and 24/24, app and backend types 0, lint clean, backend docs unit tests 422/422; the 31 integration files the lesson states touch passed that morning but the known `week` Sunday review. His own docs in pictures: scratchpad `docs/opt.mjs <out> v5` (`Q="?subject=<id>"`, `SAMPLES=1` adds two made-up subjects); the gaps measured: `DO="$(cat ../journey/gaps.txt)"`.

## 4. Left
1. **DONE 12-24 ~14:00, on his word:** the library before it (`DocsLibrary.tsx`; `SubjectDeletionWords` now in `SubjectActions.tsx`) and v1 to v4 are deleted (their routes; `OptionPages`, `OptionReader`, `OptionContents`, `OptionDesk`, `DeskSubject`; `GET /api/docs/:id/read` with `docToRead` and `docApi.readDoc`; the `/doc-v` lines in `Navbar.tsx` and `Sidebar.tsx`; `doc-desk.mjs`). What the page used of them moved first: `TestsCard.tsx`, `useStanding.ts`; `DeskParts.tsx` and `parts.tsx` keep only what `/docs` uses. `/docs` and a subject's page pictured before and after: the same. Committed: app `c737c31`, backend `6bc5cf9`. A copy of what was deleted (never committed before) lies in this session's scratchpad, `before-delete-1224/`, until that folder is cleared. **Left from it:** `options.css` and `docs-library.css` still hold the removed pages' rules (`.v1-`, `.v2-`, `.v3-`, the unused `.v4-` and `.lib-` ones): trim them with a before/after picture.
2. **Tests for the server's new parts:** the previews and the drawing's picture (tried by hand: signed out 401, somebody else's doc 404), and the lesson states with their undo (the old tests pass; none asks for the new states).
3. `tests/shots/doc-folders.mjs` still reads the removed library: rewrite it for a folder's tab, or drop those parts. (`doc-desk.mjs` went with `/doc-v4`.)
4. **Lighter:** the previews of every doc are read though only the card shows a picture now; each subject's row reads its path and its tests (two requests).
5. Not carried over: the "Not filed" list; a doc's pages opening in the list (it says "2 pages inside").
6. Coloured squares for subjects are still on Home's Next up, the goal sheet and the move calendar (not asked for yet).
7. Not tried: a real scored test and a real exam in the app (AI money: only if it decides something), sharing from the new page, drawing by hand, Safari, Firefox, a real phone, a production build.

## 5. The walk of 12-24 (a new dev account in the browser, then a chat through the dev MCP server)
| What a new person met | Now |
|---|---|
| No way to make a subject; an empty page with "Nothing today." | "+" beside Subjects; an empty library is three ways to start (`FindStart`): a subject, a doc, a prompt for their AI chat |
| (no dialog) | `SubjectActions.tsx`: name with its icon as it is typed, and the lessons, one a line (a pasted syllabus loses its numbers and bullets); rename and delete from a subject's row and page; a deleted one waits a week in the trash |
| An empty new doc was "learned", its subject "All learned" | Server: a doc filed under a subject is **in progress**; starting its revisions makes it learned. "I've learned it" on the subject's card does it, with Undo |
| A planned lesson did nothing when clicked; the page did not count what was added below it | It opens its doc, the caret in the page; the page follows every change (`onPath`); a pasted list adds them all |
| A doc from a template lost the first words typed (no caret in its title) | The title starts empty with the caret in it, as a blank one did |
| A doc said only "Docs / Title"; no way on to the next lesson | Docs / Subject / Lesson; Previous and Next lesson at the foot (`LessonFootNav`) |
| "Press Ctrl K" on a subject's page saved the note to the inbox | It goes to that subject; Notes has a "+" |
| Search read titles only; Back lost the list | The server's text search, the match marked; the tab, folder and search stay in the address |
| No sort, no empty trash, folders without a home | Sort and Trash at the end of the tabs; `?folder=` opens a folder with New doc here, Rename, Delete |
| "Ready early" on a review of tomorrow; six buttons in two lines | "Tomorrow"; Mark as revised and Timeline wait in the open properties until it is due |
| A quiz ended with counts only | "To read again": each missed question with the doc's own words |
| MCP: a box added to a board sent its arrow behind its neighbour | `wayBetween` in `diagram/merge.ts` routes a new arrow round the others |

Through MCP on dev: create_subject, plan_topics, create_doc on a topic (board, table, callout, sequence diagram, toggle), add, update and preview a canvas, add_note, schedule_revision, record_test, update_subject, undo_edit, search_docs. One real review quiz in the app: $0.053. The walk's helpers: scratchpad `journey/` (`lib.mjs`: a browser signed in as the walk's person, `WHO=journey2`; `mcp.mjs`: a study chat through the built server with its own dev token, revoked at the end).
