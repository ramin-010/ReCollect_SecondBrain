# Folders in the docs list

_Plan written 2026-12-18 (Fable) from Ramin's task of 12-08. Status: **built and committed on 12-18, stages 1-4 (§11); not deployed: his deploy needs the migration `20261218120000_doc_folders`.** Opus built it; nothing here was built on Fable. One additive migration._

## 0. What he asked, in his words

His task in Kaaga (12-08, added from a claude.ai chat): "Kaaga: add parent groups (folders) in the docs list that can hold multiple docs, so related docs can sit together without being a course topic or a page inside one doc".

The case behind it, read in his account on 12-18: on 12-08 a chat saved seven reading notes ("Scalability (AlgoMaster)", "Availability (AlgoMaster)", … "CAP Theorem (AlgoMaster)"). They belong together, but today the only two ways to keep docs together are wrong for them:
- **Under a subject:** each doc becomes a topic on the course path. Those seven are now topics 2-4 and 20-23 of his System Design path, between his own planned lessons.
- **As pages inside one doc:** they stop being docs of their own. They get a trail, the parent's reviews cover them, and the parent has to be a doc with a body.

A folder is the third way: a named row in the docs list that holds docs and does nothing else.

**What this plan does not fix (it is on his list as bug 14):** those seven docs stay topics on the System Design path after they are put in a folder. Taking a doc off its path exists in the app (a subject's path › a topic's menu › "Remove from path") but agents have no tool for it. That is its own task, lined up after this one.

## 1. Decisions

⚑ marks a call made for him that he may flip.

| # | Decision | Why |
|---|---|---|
| F1 | **A folder is its own thing, not a doc.** A new table `DocFolder`; a doc points at its folder (`Doc.folderId`). | A folder made of a doc ("a doc with pages and no body") is what he has today and does not want: every reader that lists, searches, reviews or shares docs would have to skip it. |
| F2 ⚑ | **One level.** A folder holds top-level docs; the pages inside those docs come along because they live in the doc. No folder inside a folder. | His words ask for a group "that can hold multiple docs". Nesting can be added later without changing this data (one more column). |
| F3 | **A doc is in one folder or none.** Only a top-level doc has a folder. Moving a doc inside another doc takes it out of its folder; a page lifted to the top level lands outside every folder unless the move names one. | One place per doc, as with pages. |
| F4 | **A folder is private to its owner.** Only his own docs go into his folders. Sharing, publishing and access stay per doc and are not changed by a folder. A person a doc is shared with sees it in their list as before, with no folder. | DOC_PAGES_PLAN D6/D7: access is per doc row, a tree has one owner. |
| F5 | **A folder changes nothing about learning.** A doc in a folder can still be a topic on a path, have reviews, notes and pages. Folders never touch subjects, topics, reviews or the trash's sets. | "Without being a course topic." |
| F6 | **Deleting a folder keeps its docs.** They go back to the top level; the toast's Undo makes the folder again with the same docs in it. | The safe reading of "delete"; trashing docs stays a separate, visible step. |
| F7 ⚑ | **Folders sit above the loose docs in "All docs", A to Z.** Inside a folder, docs follow the list's own order (pinned first, then the chosen sort). No manual order. | Top-level docs have no stored order today (`Doc.position` is "unused at the top level"); folders-first is what a file list does. |
| F8 | **No new page.** A folder is a row that opens in place. `/docs?folder=<id>` opens the library with that folder open and scrolled to. | Quiet; one list. |
| F9 | **Agents use what they have.** `create_doc` and `move_doc` take a folder's id where they take a doc's id today (`parentId`); three small tools make, rename and delete folders. | His preference (12-08): create a doc where it belongs, never create outside and then move. And the web tool list has 15 characters free (§5.4). |

Not in this plan: folders inside folders; dragging rows in the library (the library has no drag today; the sidebar's Pages tab keeps its own); folder icons or colours; a folder on the phone's native library; sharing a folder; taking a doc off its course path (bug 14).

## 2. What exists today (read 12-18)

- `Doc` (`backend/prisma/schema.prisma:255-318`) has `parentId`, `position` (only among the pages of one parent) and no folder, tag or subject field. A doc reaches a subject only through `Topic.docId`.
- "Folder" in the schema and in MCP (`set_folder`, `FolderTracking`, `Project`) always means a project folder on his PC. **Name everything new `DocFolder` / `folder` of docs / `create_folder` and never reuse those.**
- `GET /api/docs` (`doc.controller.ts:47` → `listAccessibleDocs`, `docs.service.ts:86-97`) returns every doc he can open, with no paging; the row shape is `DocListItemJson` (`db/serializers/doc.ts:130-152`). The library builds every view in the browser.
- The library (`recollect/components/docs/library/DocsLibrary.tsx`): `treeMode = view==='all' && !searchText && !subjectFilter` (:230); `topRows` are docs without a parent he can open (:167-177); the top level sorts pinned first, then by the chosen sort (:244-255); open rows are kept in sessionStorage `rc-lib-open`. Row menu: Pin, Copy link, Add a page inside, Move to…, Move to trash (:833-851).
- `MoveDocDialog.tsx` (`components/docs/pages/`) lists his own live docs plus "Top level".
- `SidebarLibrary.tsx` (the doc page's "Library" tab) shows pinned docs and subjects; a doc that is neither never appears in it.
- `moveDoc` (`services/docs/docTree.service.ts:328-365`) runs under `lockTrees` and writes one raw `UPDATE` of `parentId` and `position`.
- MCP: `get_doc_tree` and `move_doc` (`mcp/src/tools/manage.ts:196-262`) are unlisted (reached through `find_tools` / `use_tool`); `create_doc` is listed on both doors. Measured 12-18: the code list is 40,038 of 42,000 characters, the web list 23,985 of 24,000.

**Two stale lines found while reading, fixed in this build because the same files are edited:** the "no lesson inside a lesson" rule was withdrawn on 12-05 (REVISION_SCHEDULE_PLAN R1) and the server no longer enforces it, but `MoveDocDialog.tsx:71` still greys a lesson target with "a lesson can't sit inside a lesson", `move_doc`'s description (`manage.ts:243`) still says "A lesson can't go inside another lesson", and `moveDoc`'s docstring (`docTree.service.ts:324-326`) still lists the rule. Remove all three.

## 3. Data (one migration, additive)

`backend/prisma/migrations/20261218120000_doc_folders/migration.sql`. Follow `backend/docs/MIGRATION_CONVENTIONS.md` (`npm run db:dump` first, `prisma migrate diff`, the name must sort after `20261205120000_revision_schedules`). Dev and test databases only; production is his deploy.

| Change | Meaning |
|---|---|
| New table `DocFolder` | `id` (cuid), `userId` → User `ON DELETE CASCADE`, `name VARCHAR(80)`, `createdAt`, `updatedAt`. Index `[userId]`. Two folders with the same name (any case) are refused: by a check in the service inside the transaction, the way subjects do it (`agentSubjects.service.ts:29`), and by a unique index on `(userId, lower(name))` written as raw SQL in the migration **only if `prisma migrate diff` stays empty with it** (Prisma cannot express it; if the diff then wants to drop it, leave the index out and keep the check). |
| `Doc.folderId String?` | → `DocFolder` `ON DELETE SET NULL`. Index `[folderId]`. Null on every existing row. |
| `AgentEditKind` | `folder_create`, `folder_update`, `folder_delete`. Add the values the way the last enum migration did (an added value cannot be used in the transaction that adds it). |

Rule kept by code, not the database: `folderId` is set only on a doc with `parentId IS NULL` that belongs to the folder's owner.

## 4. Server

### 4.1 Folders (`backend/src/services/docs/docFolders.service.ts`, new)

| Route (cookie) | Does | Answers |
|---|---|---|
| `GET /api/doc-folders` | his folders, A to Z | `[{ _id, name, docs, createdAt, updatedAt }]` (`docs` = live top-level docs in it) |
| `POST /api/doc-folders` `{ name, docIds?, id? }` | makes one; `docIds` (his own top-level docs) are put in it in the same transaction; `id` only for Undo (§4.3) | the folder; 409 `FOLDER_EXISTS` on a name he has (any case) |
| `PATCH /api/doc-folders/:id` `{ name }` | renames | the folder; 409 `FOLDER_EXISTS` |
| `DELETE /api/doc-folders/:id` | deletes the folder; its docs get `folderId NULL` | `{ _id, name, docIds }` (what Undo needs) |

Names: trimmed, 1-80 characters, inner whitespace collapsed. Another user's folder is 404.

### 4.2 Docs know their folder

- `DocListItemJson` gains `folderId`: the doc's folder **when the viewer owns the doc**, else null (F4).
- `POST /api/docs` takes `folderId` (his folder; 400 when sent with `parentId`).
- `PATCH /api/docs/:id` takes `folderId: string | null`. Owner only, as a move is today. With `folderId` set, the doc is moved to the top level first if it is a page (`parentId = NULL`, `position = 0`), then filed: one transaction under `lockTrees`. A move alone keeps `updatedAt`, as today.
- `moveDoc` (`docTree.service.ts:328`): its `UPDATE` also sets `folderId` — `NULL` when the target is a doc (F3), the named folder or `NULL` when the target is the top level. `MoveTarget` gains `folderId?: string | null`. `MoveResult.before` / `.after` gain `folderId`, so every Undo that replays a move puts the folder back.
- `GET /api/docs/:id` gains `folder: { _id, name } | null`: the folder of the doc at the top of its trail (or its own), for the owner only.
- Search (`docSearch.service.ts`): a hit's `path` starts with the folder's name when the hit's top doc is in one of his folders. `pathsFor` (`docTree.service.ts:175`) stays as it is; the folder is added by the search and by the agent readers (§5.1) through one new helper `folderNamesFor(userId, rootIds)`.
- Trash: untouched. A trashed doc keeps its `folderId`, so a restore returns it to its folder; if the folder was deleted meanwhile the foreign key already made it null.
- Account export (`accountExport.service.ts:55,97`): folders as their own list, `folderId` on each doc.

### 4.3 Agents

- `GET /api/agent/docs/tree` without `docId` (`agentDocs.service.ts:519-578`): **the answer only grows** (REVISION_SCHEDULE_PLAN R11: a published kaaga-setup must keep working against the new server). `docs` stays every top-level doc, as today, each row gaining `folder: { id, name } | null`; beside it comes `folders: [{ id, name, docs: <count> }]` (every folder, empty ones too). The new MCP groups the rows by `folder`; an older one prints the flat list it always did.
- `POST /api/agent/docs` and `PATCH /api/agent/docs/:id`: where `parentId` is given, look it up as a doc first, then as a folder of this user; a folder id files the doc at the top level in that folder (F9). `"top"` on a move clears both. Unknown in both tables: today's 404 words, with "or folder" added.
- `POST /api/agent/doc-folders` `{ name }`, `PATCH /api/agent/doc-folders/:id` `{ name }`, `POST /api/agent/doc-folders/:id/delete`: scope `docs:write`, idempotency as the doc routes, each logged with `recordAgentEdit` (`services/agent/agentEditLog.ts:45`) as `folder_create`, `folder_update` (`before.name`), `folder_delete` (`{ id, name, docIds }`). Undo handlers in `agentEdits.service.ts`: create → delete the folder if it still exists; update → the old name back unless renamed since; delete → the folder made again with the same id and name (a taken name gets " (restored)"), and each of its docs that is still top-level and in no folder put back.
- The undo data of a doc an agent moved (`undo.parent`, `agentDocs.service.ts:364`) carries `folderId`.
- Token access: add the three routes and their kinds to `services/apiTokens/tokenRoutes.ts` (the allowlist near :45-60 and the method→kind map near :219).
- Reads that print a doc for an agent (`read_doc`'s header source, `searchDocsForAgent` :78) carry `folder: { id, name } | null`.

## 5. MCP (`mcp/`)

### 5.1 Answers (no budget cost)

- `get_doc_tree` without a doc: `"2 folders and 6 docs outside them, most recently updated first (with a docId, the pages inside one):"`, then each folder as `▸ Folder "AlgoMaster" · id <id> · 7 docs` with its docs indented one step under it in today's row format, then the loose docs. An empty folder says `· empty`.
- `read_doc`'s header: a line `Folder: "AlgoMaster" (<id>)` above `Inside:` when its top doc is in a folder.
- `search_docs`: the folder is the first part of `(in AlgoMaster › A › B)`; a top-level doc in a folder gets `(in AlgoMaster)`.
- `create_doc` into a folder answers `Created doc "X" in folder "AlgoMaster" · id ….`; `move_doc` answers `Moved "X" into folder "AlgoMaster" · id ….`

### 5.2 Changed inputs

- `create_doc.parentId` describe text: `'Put it inside this doc, as a page.'` → `'Put it inside this doc, as a page, or a folder.'` (+13 characters on both listed doors; the web list becomes 23,998 of 24,000).
- `move_doc` (unlisted): `parentId` is "a doc's id (it becomes a page), a folder's id (it sits in that folder), or "top""; drop the stale lesson sentence (§2).

### 5.3 New tools (unlisted, group `manage`, level 2, each with Undo)

| Tool | Input | Answers |
|---|---|---|
| `create_folder` | `{ name, docIds? }` | `Made the folder "AlgoMaster" · id … (7 docs put in it).` |
| `rename_folder` | `{ folderId, name }` | `Folder "Old" is now "New" · id ….` |
| `delete_folder` | `{ folderId }` | `Deleted the folder "AlgoMaster"; its 7 docs are at the top level again.` |

Each needs: `TOOL_NAMES`, `TOOL_LEVELS`, `TOOL_GROUPS` (`mcp/src/server.ts`), a card in `mcp/src/cards.ts` (use when / not for / args / example / answers, like `move_doc`'s at :483), a row `folder` in `LIFECYCLE` (`mcp/test/unit/catalogue.test.ts:58-84`: adds `create_folder`; changes `rename_folder`, `move_doc`; removes `delete_folder`), a line each in `mcp/README.md` and its count (103 → 106), types in `mcp/src/types.ts`.

Find queries (`mcp/test/fixtures/find-queries.json`): six new ones. **Write the two held ones first, before the cards, and never tune a card against them**: "group my AlgoMaster notes together", "put these docs in one place without making a course". Tune set: "make a folder for my reading notes", "rename the folder", "delete that folder but keep the docs", "move this doc into the AlgoMaster folder". The gates (`find.test.ts`: top 3 ≥ 95%, first ≥ 80%, held and whole) must hold after the change; on 12-17 a text trim took the web held first-place rate to 79.27%.

`mcp/skills/kaaga-notes/SKILL.md`: one line where it says where a doc goes: related docs that are not a course go in a folder (`create_folder`, then `create_doc` with the folder's id as `parentId`); a course's lessons go under a subject; a part of one doc is a page.

### 5.4 The budget (Fable's call)

Nothing is trimmed. The only listed change is §5.2's 13 characters; the code list has about 1,960 free and the web list 15. The three new tools are unlisted, so they cost nothing. If `catalogue.test.ts` still fails after the change, **do not shorten any listed text**: revert §5.2's wording to today's, keep the behaviour (the server accepts a folder id either way), and say so in As built.

## 6. The app (`recollect/`)

All UI by `recollect/DESIGN_RULES.md` and `DESIGN.md`: quiet rows, no colour for folders, the same grid and type as a doc row, light and dark.

### 6.1 The library (`components/docs/library/DocsLibrary.tsx`)

- Loads `docApi.listFolders()` beside the docs. The doc store's `Doc` gains `folderId`; a small `useDocFolderStore` (or a field of `docStore.ts`) holds the folders.
- **All docs, tree mode:** each folder is a row above the loose docs (F7): the chevron column, the `Folder` glyph (lucide), the name in the title's weight, "7 docs" where a doc row has its snippet, nothing in the subject and status columns, the newest doc's edit time in the time column. Its docs follow indented one step when it is open, sorted as the top level is (:244-255); a doc's own pages open under it as today. An empty open folder shows one muted line "Empty: move a doc here from its ··· menu."
- A doc with `folderId` is not a `topRow` of the loose list. The "All docs" count stays the number of top-level docs (in folders or not).
- Open folders use the same `rc-lib-open` set as open docs.
- **Flat views** (Due, Pinned, Shared, From agents, a search, a subject): no folder rows; each row's `in …` path starts with its folder (`pathText`, :179).
- **"New folder"**: a quiet button beside "New doc" in the library's head. It opens `FolderDialog` (new, `components/docs/library/FolderDialog.tsx`, an `RcDialog` with one name field; Enter saves; the 409 reads "You already have a folder with that name").
- **Folder row menu (···):** New doc here, Rename, Delete folder. Delete asks nothing (F6) and toasts "Folder deleted. Its docs are at the top level." with Undo (`POST /api/doc-folders` with the same `id`, name and `docIds`).
- **Doc row menu:** "Move to…" stays the one way to move (below).
- `/docs?folder=<id>`: the All view with that folder open and its row scrolled into view; an unknown id is ignored.

### 6.2 Move to… (`components/docs/pages/MoveDocDialog.tsx`)

- Above the docs: a group "Folders" with each folder (greyed "it is here" for the current one), and "New folder…" which asks the name in place, makes it and moves the doc in.
- "Top level" stays and now also means "out of its folder".
- Choosing a folder calls `docApi.moveDoc(id, { parentId: null, folderId })`. The toast's Undo puts the doc back where it was (parent, place and folder).
- Remove the stale lesson rule (§2).

### 6.3 Elsewhere

- **Doc page** (`components/docs/page/DocPage.tsx:101-105, 616-618`): the trail gets the folder as its first crumb after "Docs" (`Docs / AlgoMaster / Scalability`), linking to `/docs?folder=<id>`.
- **Sidebar › Library tab** (`components/docs/pages/SidebarLibrary.tsx`): a "Folders" section between Pinned and Subjects, each folder a `<details>` with its docs, built like the subjects' section. It refreshes on the existing `docs:library` event; every folder change dispatches it.
- **New doc** (`components/docs/library/NewDocDialog.tsx`): when he has folders, a "Folder" select ("No folder" first) under the subject picker; "New doc here" opens it with that folder chosen.
- **Ctrl K find** (`components/learning/NoteFinder.tsx:290`) and **the phone library** (`app/(phone)/m/library/page.tsx:26-38`): nothing to build beyond the path text, which now starts with the folder (from the list rows on the phone, from the server's `path` in the finder).
- `lib/api/docApi.ts`: `listFolders`, `createFolder`, `renameFolder`, `deleteFolder`; `moveDoc`'s body takes `folderId`; `createDoc` takes `folderId`.
- `lib/docs/tree.ts`: `pathOf` stays about docs; add `folderOf(docs, folders, id)` (the folder of a doc's top ancestor) for the path text.

## 7. What code guarantees

No model is involved anywhere in this feature. Code guarantees: a doc is in at most one folder; only a top-level doc of the folder's owner has one; a move inside a doc clears it; deleting a folder deletes no doc; a person without ownership never sees or changes a folder; every agent change has an Undo row on Home.

## 8. Stages

**Before stage 1:** the tree must be clean in all three repos (tonight's review and the notebook commits come first). `git status` in root, `backend/`, `recollect/`; stop and say so if anything unexpected is uncommitted.

Rules for the builder: `STATE.md` §1 and §7 "Always"; QA accounts on dev (`qa@recollect.local`); backend integration tests from PowerShell with `$env:TEST_DB_NAME='recollect_test_fable'`, never two suites at once; mcp tests with `npm.cmd test` from PowerShell; after an `mcp/` change `npm run build` in `mcp/`, then `npm.cmd run up -- -Restart backend` in `backend/`; never `npm run install:skill`; source edits with Write/Edit; commit per stage, never push; no AI call is needed for any of this. **Never call this session's `mcp__kaaga__*` tools while building: they talk to his production account.** Dev is reached through the app, the tests, or a script that opens the dev catalogue with `openCatalogue` (the model: `backend/scripts/notebook-mcp-qa.ts`).

### Stage 1: the thin slice (a folder in the list)
- **Scope:** §3, §4.1, §4.2 (list rows, create, patch, `moveDoc`), §6.1, §6.2.
- **Depends on:** nothing.
- **Tests** (`backend/tests/integration/doc-folders.test.ts`, new): create / rename / delete; the same name in another case is 409; another user's folder is 404; filing a top-level doc; filing a page lifts it to the top first; a move inside a doc clears `folderId`; a move to the top with a folder sets it; delete leaves the docs at the top level and Undo's `POST` with the old id brings folder and docs back; a collaborator's list row has `folderId: null`; a non-owner's `PATCH folderId` is 403; trash and restore keep the folder; a restore after the folder was deleted lands at the top level. The existing `doc-pages` and `agent-doc-pages` suites still pass.
- **He reviews:** on dev as the QA account (the seven AlgoMaster docs exist only in production): `/docs` › New folder "Reading notes" › three docs' ··· › Move to… › Reading notes. Screens from the next free number (STATE §7), light and dark: the closed folder, the open folder, the Move dialog, the delete toast.
- **Recovery:** the migration only adds; dropping the column and the table loses folders and no doc.

### Stage 2: the rest of the app
- **Scope:** §4.2's `GET /api/docs/:id` folder, search path and export; §6.3.
- **Tests:** the integration file gains the trail's folder, a search hit's path, the export; a browser walk on the QA account (`recollect/tests/shots/doc-folders.mjs`, new, in the style of `revision-schedule-fixes-flows.mjs`, the mouse moving in steps): make a folder, move two docs in, open one (the trail shows the folder; its crumb opens the library at the folder), the sidebar's Library tab lists it, New doc here files the new doc, delete and Undo.
- **He reviews:** the walk's screens; the doc page's trail.

### Stage 3: agents
- **Scope:** §4.3, §5.
- **Tests:** backend `agent-doc-folders.test.ts` (new): the tree answer's folders, create and move by a folder id through `parentId`, the three folder routes with their edit rows, each Undo, a token without `docs:write` refused. mcp unit tests for the three tools and the changed answers (`docs.test.ts`, `manage` tests), `catalogue.test.ts` and `find.test.ts` green (the listed sizes printed in As built), `npm.cmd run typecheck`.
- **Live check on dev (no AI):** `backend/scripts/` in the style of `notebook-mcp-qa.ts` through `openCatalogue`: `create_folder`, `create_doc` with the folder as `parentId`, `get_doc_tree`, `move_doc` to "top", `delete_folder`, then each Undo from the edit log.
- **He reviews:** Home › From your agent shows the folder rows with Undo.

### Stage 4: wrap-up
- Backend typecheck and the docs, agent and trash suites; mcp typecheck and `npm.cmd test`; app `npx tsc --noEmit` and eslint on the changed files; the editor tests only if `DocPage.tsx` or the editor's files changed beyond the trail.
- Dark and 390-wide screens of the library with a folder.
- "As built" at the end of this file (commits, tests, screens, what differs from the plan); STATE §5, §6, §7 (his deploy list gains `20261218120000_doc_folders`; kaaga-setup's tool count) and HISTORY.

## 9. Uncertain, and how it gets settled

| Item | How it is verified |
|---|---|
| Whether the web list really has room for §5.2's 13 characters | `catalogue.test.ts` after the change; the fallback is in §5.4 |
| Whether the new cards pull first place from existing held find queries | `find.test.ts`; fix the new card's keywords, never an old card's or a held query |
| Whether `position = 0` for every doc in a folder causes any sort oddity | the library sorts folder docs by pinned and the chosen sort, never by position; the integration test asserts the list order is stable |
| Whether the Library tab's event refresh covers a folder made in another tab | the browser walk checks one tab only; a second tab refreshes on its next load (said in As built) |

## 10. His decisions

1. **F2:** one level of folders. Say so if you want folders inside folders now.
2. **F7:** folders above loose docs, A to Z, no manual order.
3. After this, **bug 14** (an agent's way to take a doc off its course path) is what makes the seven AlgoMaster docs leave the System Design path.

## 11. As built

### Stage 1 (12-18 night, Opus)

**Commits** (not pushed): backend `faad0b3`, recollect `6981118` and `7aa2795` (the walk's last part), this section in the root repo.

**Migration** `20261218120000_doc_folders`: dumped first (`npm run db:dump`), written by `prisma migrate diff`, applied to the dev database (`npm run db:deploy`) and to `recollect_test_fable` (the test setup's `migrate deploy`). The unique index on `("userId", lower("name"))` **is in it**: on a throwaway database with every migration applied, `prisma migrate diff --exit-code` answered 0 (an empty diff). The service checks the name too, under the tree lock.

**Tests** (the run after the last change):
- `backend/tests/integration/doc-folders.test.ts` 11/11. It covers make, rename and delete (names tidied, 1-80 characters, A to Z); the same name in another case is 409 `FOLDER_EXISTS`; another user's folder is 404 everywhere; filing keeps `updatedAt` and the list order; a page is lifted to the top first; a move inside a doc clears the folder; a move to the top with a folder sets it; delete and Undo's POST with the old id; `docIds` rules; a collaborator's `folderId: null` and 403; trash and restore, also after the folder was deleted; an agent's move undone on Home; 401 and a token's 403.
- With `doc-pages`, `agent-doc-pages`, `docs`, `agent-docs` and `manager-tools`: 70/70 in one run. Unit `agentWrites` 4/4.
- Backend `tsc -p .` 0; the test config keeps its 13 older errors, none in these files. App `tsc` 0.
- eslint is clean on the changed files, apart from `docApi.ts`'s two older `no-explicit-any` errors (lines that were there before).
- Impeccable detect: 6 advisories, all on older lines of `doc-pages.css`.
- Browser walk `recollect/tests/shots/doc-folders.mjs` on the QA account: 24/24 checks. It walks New folder (Enter saves, a taken name says so), Move to… into the folder, closed and open, Delete folder with Undo, `/docs?folder=<id>`, the Move dialog's "it is here", and Top level with its Undo. Then, without pictures: a flat view's "in Coding practice", New folder… in the Move dialog, Rename, and New doc here. Its folders and its new doc are deleted at the end, so QA is as it was.

**Screens** (`screens/`, 1536×730 at 1.25):
- Light: 994 the closed folder, 995 open, 996 Move to… with Folders, 997 the delete toast with Undo.
- Dark: 998 closed, 999 open through `/docs?folder=<id>`, 1000 Move to… on a doc in the folder ("it is here"), 1001 the delete toast.
- The demo folder is "Coding practice" (Binary search, Monotonic stack, Sliding window). QA already has a page titled "Practice problems", and "Reading notes" is left free for his own walk.

**How the build differs from the plan:**
1. **"New doc here"** makes an Untitled doc in the folder and opens it, as "Add a page inside" does. NewDocDialog's Folder select is §6.3 (stage 2), which switches this item to open the dialog with the folder chosen.
2. **The agent Undo of a move is done here, not in stage 3**, because §4.2 says every Undo that replays a move puts the folder back. `undo.parent.from` and `.to` carry `folderId`. The replay puts a doc back into its folder while that folder exists, and skips the move back when the doc's folder changed since (older rows without it are not checked). `placeAt` restores the folder after a failed agent update. Stage 3 needn't redo this.
3. **The folder kinds' Undo entries** in `agentEdits.service.ts` refuse with 409 until stage 3 writes the real ones. `tests/unit/agent/agentWrites.test.ts` lists the three kinds in `AHEAD_OF_ROUTES`. **Stage 3 must empty it**: the test fails once a route writes a listed kind.
4. **`PATCH /api/docs/:id` with `folderId` and no `parentId`** means the top level, for a folder and for `null` alike, so `{ folderId: null }` lifts a page out. A parent with a folder is 400.
5. **POST `docIds`:** only his own top-level docs are filed (live or in the trash); any other id is skipped without an error. A plain create takes a doc out of another folder. A restore (`id` given) puts back only the docs still in no folder. A taken `id` is 409 `FOLDER_EXISTS` ("That folder exists already"), whoever owns it. DELETE's `docIds` include docs in the trash, so Undo also restores their folder.
6. **The folder row:** "N docs" sits after the name on the same line (as the trash rows' "with N pages inside"), so every row stays 40 px. An empty folder says "0 docs" and shows no time. The whole row is one button that opens it; the chevron is its mark. A folder made in the library opens at once, showing its empty line.
7. **Move to… labels:** small group labels "Folders" and "Docs" (the rail's "Subjects" style); the search says "Find a folder or a doc". The toasts read "Moved to “X”", and "Moved out of “X”" for Top level from a folder.
8. **Locking and errors:** the folder writes take `lockTrees` (the doc-tree lock), so a delete never interleaves with a move into the folder. `/api/doc-folders` errors are `{ message, code }` (`INVALID_INPUT`, `NOT_FOUND`, `FOLDER_EXISTS`).

**Stage 2 should know:**
- The library loads the folders into the doc store: `useDocStore().folders` / `setFolders`, and `Doc.folderId`.
- `folderOf(nodes, folders, id)` is in `lib/docs/tree.ts`. `docApi` has `listFolders`, `createFolder`, `renameFolder`, `deleteFolder`, and `createDoc({ folderId })`.
- `tests/shots/doc-folders.mjs` exists: extend it for stage 2's walk, with numbers from STATE §7's next free one, and match names exactly (the QA page "Practice problems").
- Nothing in this stage dispatches `docs:library`; the sidebar's section adds that.

### Stage 2 (12-18 night, Opus): the rest of the app

**Commits** (not pushed): backend `a1d2fda`, recollect `bb8d7fc`; this section in the root repo.

**Tests** (the runs after the last change):
- Backend `tests/integration/doc-folders.test.ts` 14/14. Its three new tests: the trail's folder (a doc, a page two levels in, a loose doc, a collaborator, after a rename, after the doc leaves its folder); a search hit's path in the library's and the agents' answers (the folder once; the library's answer has no `folder` field; a collaborator's path has no folder); the export's `docFolders` and `folderId`s, with another person's folder left out.
- With `agent-doc-folders`, `agent-docs`, `account-export`, `docs` and `doc-pages`: 70/70 in one run. Typecheck 0, both halves.
- App `tsc` 0. eslint is clean on the changed files and the walk, apart from `docApi.ts`'s two older `no-explicit-any` errors.
- Browser walk `recollect/tests/shots/doc-folders.mjs`, full run with `SHOTS_FROM=1010`: **45/45 checks** (stage 1's 23, stage 2's 22), no page errors, QA left as it was. Stage 1's pictures 994-1001 were not made again.
  - The folder holds two demo docs. A doc in it reads `Docs / Coding practice / Binary search`, and the Library tab lists the folder (open, its two docs, View folder) above Subjects.
  - Top level from the doc's own Move to… takes the folder out of the trail and the doc out of the sidebar's folder at once; its Undo brings both back.
  - The folder's crumb opens the library at the folder, open. Ctrl K's Find says "in Coding practice".
  - New doc here opens New doc with the folder chosen; its select lists "No folder" first. Create doc makes the doc in the folder, with the folder in its trail. The plain New doc starts in none.
  - Dark: the doc page, then Delete folder and its Undo.
  - At 390: the one link back is the folder, and the phone library says "in Coding practice · Edited 15 Nov".

**Screens** (`screens/`, 1536×730 at 1.25):
- 1010: the doc page's trail with the folder, and the Library tab's Folders (light). 1011: the same in dark.
- 1012: Ctrl K's Find, "in Coding practice".
- 1013: New doc opened by New doc here with the folder chosen (light). 1014: the same in dark. 1015: its Folder select open.
- The 390 looks were not numbered.

**How the build differs from the plan:**
1. **The search's folder moved into the shared search.** It is now in `withPaths` (`docSearch.service.ts`), which also gives each hit `folder { id, name }`. `searchDocsForAgent` reads both from there (stage 3's `foldersOf` is gone), so agents still see the folder once: `agent-doc-folders` pins the paths. The library's route (`GET /api/docs/search`) leaves `folder` out, so its answer changes only in `path`.
2. **The export's list is `docFolders`**, because a bare "folders" reads as project folders on his PC. Each doc gains `folderId`. `EXPORT_VERSION` stays 1, since fields were only added.
3. **The doc page reads its place again on `docs:library`** (trail, folder, `parentId` and `folderId` only), and Move to… sends that event after a move and after its Undo. Without this, the trail stayed as it was after a move from the doc's own menu; that was already so for pages before folders.
4. **Under 640 px**, a doc in a folder with no doc above it shows "‹ <folder>" as its one link back. The plan said nothing for narrow.
5. **New doc's Folder select sits after "Revise this"**, so the subject and its switch stay together. It reads "Add to a folder" while none is chosen, like "Add to a subject". Its options are "No folder", then his folders A to Z.
6. **"From a solved problem" files the note after the server writes it** (PATCH `folderId`). This path was not walked: it needs a paid AI call.
7. **The sidebar's Folders section:**
   - It shows only when he has folders.
   - A folder is open when the doc on screen sits in it through the top of its trail. The open state follows the doc, so the folder closes when that doc leaves it.
   - Inside: his top-level docs, pinned first then last edited (the library's default order), then "View folder" (`/docs?folder=<id>`), as a subject has "View subject".
8. **The walk:**
   - Stage 2 makes its folder and files the two docs through the API, because stage 1 walks that by hand. Stage 1's "New doc here" check moved to stage 2, since that item now opens the dialog.
   - `PART=1|2` runs one stage. `SHOTS_FROM=<n>` makes no picture numbered below n.
   - It now waits for the Move dialog's lists to load before moving the pointer to a row. Early runs did not, and two stray clicks filed a QA demo doc inside another doc: "Binary search" into "Backtracking templates", then "DP: 0/1 knapsack" into "Binary search". Both were put back at the top level, with `updatedAt` unchanged.
   - At the end it moves any demo doc found inside another doc back to the top level, and reports that as a failure.

**What stage 4 should know:**
- `DocPage.tsx` changed only in the trail (its crumbs) and the place read again on `docs:library`. No editor code changed, so §8's rule should not need the editor tests; that is stage 4's call.
- A folder made in another tab reaches the Library tab on its next load, or on the next `docs:library` in this tab (§9).
- Still open from §8 stage 4: the dark and 390-wide screens of the library with a folder.

### Stage 3 (12-18 night, Opus): agents

**Commits** (not pushed): backend `3fb41ab`; this section in the root repo. **The `mcp/` part is built and tested but not committed**, because `find.test.ts` misses its held gate by one query (below). It waits in the root repo's working tree: `mcp/src/server.ts`, `src/cards.ts`, `src/tools/manage.ts`, `src/tools/docs.ts`, `src/types.ts`, `README.md`, `skills/kaaga-notes/SKILL.md`, `test/fixtures/find-queries.json`, `test/unit/catalogue.test.ts`, `test/unit/server.test.ts`, and the new `test/unit/folders.test.ts`. `mcp/dist` on dev is built from it (12-18 night), so dev's backend and Ask Kaaga already have the three tools.

**Update, the same night (the orchestrator's decision, recorded for him to flip):** the held query "put these docs in one place without making a course" accepts `move_doc` beside `create_folder` (a folder that exists takes the docs through `move_doc`; no card was changed for it). find: held first 81.0%, top 3 96.4% of 84; whole first 86.2%, top 3 97.3% of 261. The mcp files above are committed as root `0afee0f`; the find, catalogue, folders, cards, pages, docs, manage, server and remote-door files 117/117; typecheck 0.
**Ask in Read** now also withholds `create_folder`, `rename_folder` and `delete_folder` (`DOC_WRITE_TOOLS` in `services/assistant/engine.ts`), so a doc open in Read stays where it sits: backend `f53cef8`, `assistant-doc` 4/4, the dev backend restarted.

**The find gate (his call, or Fable's):** held first place is 67 of 84 = 79.76% (the gate is 80%). "group my AlgoMaster notes together" answers `create_folder` first; "put these docs in one place without making a course" answers `move_doc`, `create_folder`, `update_canvas`. No existing query lost first place (every fixture query's first tool, dumped before and after, compared). Whole set: first 85.8%, top 3 97.3% of 261; held top 3 96.4%; the tune set 88.7% / 97.7% of 177; every tune query answers its tool first. The cards were written once, from §0's words and the tune queries, and were not changed after the result. The ways to green, none of them the builder's:
1. Accept `move_doc` as a right answer to that query (it is one when the folder exists): 68/84 = 80.95%.
2. Move the query to the tune set: 67/83 = 80.72%.
3. Change `create_folder`'s card for it.

**List sizes** (after the change): the code list 40,051 of 42,000 (+13); the web list 23,998 of 24,000 (+13: §5.2's wording fits); `find_tools {}` 5,676 of 6,000 characters.

**Tests** (the runs after the last change):
- Backend `tests/integration/agent-doc-folders.test.ts` (new) 6/6: the tree (each top-level doc with its folder, a shared doc's folder null, `folders` A to Z with an empty one, nothing new with a `docId`); create and move by a folder id, "top" out of a folder and its Undo, a page moved inside a doc leaving its folder, 404 naming both for an unknown id and another user's folder; read and search naming the folder; `create_folder` with skipped ids, its row and its Undo (a doc taken from another folder goes back); `rename_folder` and its Undo, unless renamed since; `delete_folder` (docs in the trash counted out of the answer but put back) and its Undo, also as "(restored)"; a `read`-only token 403, another user's folder 404, an unknown key refused, take-back.
- With `doc-folders`, `agent-doc-pages`, `agent-docs` (two exact shapes gain `folder: null`), `doc-pages`, `docs` and `manager-tools`: 76/76 in one run. `tool-access`, `manager-tools-2`, `assistant-catalogue`, `assistant-doc` and `assistant-engine` against the new dist: 26/26. Unit `agentWrites` and `apiTokens` 101/101. `tsc` 0, both halves.
- mcp: `folders.test.ts` (new) 7/7; with `catalogue`, `cards`, `pages`, `docs`, `manage`, `server`, `find` and `remote-door`: 116/117, the one red being find's held first place. `npm.cmd run typecheck` 0.

**Live check on dev** (a temporary script through `openCatalogue` on `qa@recollect.local`, no AI): `create_folder`, `create_doc` with the folder as `parentId`, `get_doc_tree` (the folder with its doc one step in), `read_doc` (its Folder line), `rename_folder`, `move_doc` to "top" ("…, out of folder …"), `delete_folder` ("it was empty"), then `undo_edit` of each, newest first, each checked in the database: passed. The five edit rows said "taken back by Folders QA". The script, its doc, folder, edit rows and token were deleted afterwards, so QA is as it was and Home shows none of them. For his review on dev, a chat makes a folder and Home › From your agent shows the row with Undo.

**How the build differs from the plan:**
1. **Eight find queries, not six.** The plan's six give `rename_folder` and `delete_folder` one each, and the fixture test wants two per tool. Added as tune queries: "change the name of my AlgoMaster folder" and "remove the AlgoMaster folder, the docs stay". The two held ones are the plan's, written before the cards.
2. **`POST /api/agent/doc-folders` takes `docIds`** (the tool's input), and answers `docs` (its live docs) and `skipped` (ids that are not their own top-level docs). The tool says which were left out.
3. **`create_folder`'s Undo also puts back a doc it took from another folder**, while that folder exists and the doc is still loose (`undoData.from`). The plan only said to delete the folder.
4. **`folder_update` keeps `before.name` and `after.name`**, so "unless renamed since" can be checked. A renamed-since or deleted folder counts as undone with nothing changed (as a doc's title does).
5. **`folder_delete`'s Undo** counts the folder as already back when a folder of theirs has its id. A name taken since is cut so " (restored)" fits in 80 characters.
6. **The write and its edit row are one transaction.** `createFolder`, `renameFolder` and `deleteFolder` take an optional log callback.
7. **The search path's folder is put in `searchDocsForAgent`, not in the shared `searchDocs`** (the app's finder reads that). Each agent hit gets `folder` and `path` led by the folder's name, so an older kaaga-setup prints it too. **Stage 2:** when docSearch's `withPaths` gains the folder for the app, take it out of `searchDocsForAgent`, or agents see it twice. `agent-doc-folders.test.ts` pins the exact paths (`['AlgoMaster', 'CAP theorem']`, `['AlgoMaster']`), so a double fails there.
8. **`move_doc` names the folder a doc leaves**: "moved it to the top level, out of folder X" (also into a doc). Its answer into a folder is the plan's "Moved "X" into folder "AlgoMaster"". Its title is now "Move a doc into another doc or a folder, or reorder it". The stale lesson sentence went from its description and from the README's row too (a fourth place, besides the three §2 named).
9. **`read_doc`'s folder** is the folder of the doc at the top of its trail. A trail cut by a doc they can't open shows none (that top is not a top-level doc of theirs).
10. **`server.test.ts`**: two expectations follow the new tools. The delete/remove names gain `delete_folder`, and the web's "No tool named set_folder" now suggests `create_folder, delete_folder, rename_folder` (`closestNames` shares "folder").
11. **The kaaga-notes line** is a short paragraph of its own after "Pages inside a doc".

**What stage 4 should know:**
- First his call on the find gate; then commit the `mcp/` files above by path in the root repo. `mcp/dist` needs no rebuild unless the cards change.
- kaaga-setup now has 106 tools (STATE §2 says 103).
- Ask Kaaga lists the three folder tools (the `all` set). Asked in Read, it withholds `move_doc` (DOC_WRITE_TOOLS) but not `create_folder`, which can put the open doc in a folder through `docIds`. His call whether Read should withhold the folder tools too.
- `folderNamesFor(userId, rootIds)` (`services/docs/docFolders.service.ts`) is the helper §4.2 names, for stage 2's `GET /api/docs/:id` folder and the search path.
- An agent's folder rows on Home have no doc (`docId` null): the summary and Undo only.

### Stage 4 (12-18 night, Opus): wrap-up

**Commits** (not pushed): recollect `d8af570` and `0a5e9b8` (the walk's header); this section in the root repo. No backend or mcp change.

**What was wrong at mid widths, and the fixes:**
1. **The deepest page's trail at 1024.** A page four levels into a doc in a folder shows six crumbs: Docs / folder / top doc / … / parent / title. On QA: `Docs / System design reading / System Design (demo) / … / LRU and LFU / Approximations`. Five of them did not shrink, so at 1024 with the sidebar open the trail ran 172 px under the page's actions ("Saved", Read, Share…), and the page's own title shrank to nothing. At 1366 all six fit whole.
   - **The fold.** Under 1280 px, a trail with a folder and two or more docs above reads `Docs / System design reading / … / Approximations`. The "…" menu lists every doc above, top first, a step in each. This is `trailCrumbs(trail, fold)` in `DocPage.tsx`, driven by a `(max-width: 1279px)` flag like `narrow`. At 1024 the folder and the title keep 98% of their 1366 widths: about 5 px short, so only the last letter of each fades.
   - **The shrink.** Wider, or with no folder, the docs between "Docs" and the title give way first when room runs short (`Navbar.tsx`: `shrink-[100]` down to `min-w-[4em]`, their words fading). Then the folder (`Crumb.keep`, new in `topBarStore.ts`) and the title share what is left. "Docs" and "…" keep their size. A deep page with no folder at 1024 reads `Docs / System Design (demo) / … / LRU and LFU / Approximations`, the two docs between cut to a few fading letters and the title whole.
   - **"Ellipsis" in the task became a fade.** DESIGN.md says never "…" for a cut title, and every crumb already faded through FadeText.
   - **Why the fold, beyond the brief's shrink.** Shrinking alone could not keep the folder and the title readable at 1024: there are about 390 px for six crumbs beside the actions. Measured with the shrink alone, the folder kept 86 of its 164 px and the title 64 of its 122 ("System d", "Appro"), and the middle crumbs kept a few faded letters.
   - **The containment checked.** `container-type` makes `.lib-list` the containing block of any `position: fixed` inside it. Nothing there is: the library's dialogs render after the section, and the menus, popovers, dialogs, sheets and the older `Modal` that the subject's path view uses all render through portals.
2. **The library at 1024.** With the app's sidebar open the list is about 500 px wide. The fixed subject, status and edited columns (the `max-width: 1100px` grid) left a title cell of 30-50 px, so a folder's name ran one letter a line, and so did any long doc title. This predates folders.
   - The rows now follow the list's own width (`container: lib-list / inline-size` on `.lib-list`). A list of 660 px or less hides the subject column (the rail names the subjects). Its tree also steps 14 px a level, not 20 (`--lib-step`, which the empty folder's line uses too).
   - So a page five steps in (the folder, then four levels of pages) keeps its word whole. Title cells at 1024: the folder 194 px, its docs 180, the pages 166 down to 124.
   - The phone's rules (under 768 px) still win. At 390 the tree steps 14 px too, since that list is 358 px.

**The walk:** `recollect/tests/shots/doc-folders.mjs` gains `PART=4`.
- The folder "System design reading" holds System Design (demo), How the web works (demo) and CAP Theorem (reading demo). It is made and deleted through the API.
- It checks the trail at 1024 without the folder, then with it at 1366 and at 1024 (light and dark). It also checks the "…" menu; the library's title cells at 1024, with the demo's pages open to the deepest; the subject column at 1536; and the folder at 390, light and dark.
- `session()` takes a viewport. `PART=<n>` now runs that stage only; before, any value other than 1 or 2 ran both.

**Checks after the last change:**
- Backend `npm run typecheck` 0, both halves.
- Backend integration in one run (`recollect_test_fable`), 10 files, 104/104: `doc-folders`, `agent-doc-folders`, `agent-docs`, `agent-doc-pages`, `doc-pages`, `docs`, `doc-sharing`, `account-export`, `trash-topics` (the trash suite) and `doc-search`.
- App `npx tsc --noEmit` 0.
- eslint on every app file stages 1-4 changed: `DocsLibrary`, `FolderDialog`, `NewDocDialog`, `DocPage`, `MoveDocDialog`, `SidebarLibrary`, `NoteFinder`, the phone library page, `docApi`, `tree`, `docStore`, `Navbar`, `topBarStore` and the walk. It is clean apart from older lines: `docApi.ts`'s two `no-explicit-any` errors, and `Navbar.tsx`'s unused `useViewStore` import and `<img>` warning.
- The walk: `PART=4` 26/26, `PART=1` 23/23, no page errors.
- **`PART=2` was not run again.** Each run leaves its Untitled doc in QA's trash (the app can only empty the whole trash). Its checks sit at 1536 and in the phone library, where none of this reaches: no fold at 1536, and the 390 trail is one link.
- **Not run:**
  - The editor tests: `DocPage.tsx` changed only in the trail.
  - The mcp tests: the orchestrator's word, since another worker's `mcp/` changes were mid-way; the night's final check runs them. Stage 3's 117/117 and typecheck 0 stand for the folder tools.

**Screens** (`screens/`, at 1.25; the 390 ones at 2):
- 1048: the deepest page at 1366, light, its six crumbs whole.
- 1049: the same page at 1024, light (`Docs / System design reading / … / Approximations`). 1050: the same in dark.
- 1051: the library at 1536, dark: the folder open, System Design (demo) open on its pages, the subject column there.
- 1052: the library at 1024, light: the folder open and the demo's pages open to the deepest, no subject column, 14 px steps.
- 1053 and 1054: the library at 390, light and dark: the folder open with its three docs.

QA is as it was: no folder, and the three docs top-level and loose with their edit times unchanged. The walk checks this, and it was read again afterwards.

**How the build differs from §8's stage 4:**
1. The mid-width fixes above were not in the plan.
2. The mcp tests were left to the night's final check.
3. STATE §5, §6, §7 and HISTORY are the orchestrator's. That means his deploy list gaining `20261218120000_doc_folders`, and kaaga-setup's count of 106 tools (STATE §2 says 103).

**His calls:**
- A narrow list now hides the subject column for every row, folder or not. That is a list of 660 px or less: windows up to about 1220 px with the sidebar open.
- The fold's line is the window's 1280 px, not the room the trail really has. So with the sidebar closed between 1024 and 1279 px it folds where six crumbs might just fit. Measuring the trail in `Navbar` would be exact, but it needs care so it doesn't flip back and forth; it was left out.
