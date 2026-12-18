// The manager's tools (MANAGER_AND_DOCS_PLAN §3.3), the "manage" group: the trash, reviews marked
// done or moved, a few settings, projects, what waits for the user. Level 2 tools act at once and are
// undoable; empty_trash is level 3: it only asks, and his tap on Home does it.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiError } from '../api.js';
import { ToolError } from '../errors.js';
import { KIND_WORDS, kindOfWord } from '../folders.js';
import { comingDays, dayOf, nameList, plural, quietly, quizSettingsLine, quote, scoredBy, testLine, testPoints, withUndo } from '../format.js';
import { findSubject, listSubjects } from '../subjects.js';
import { userTimeZone } from '../timezone.js';
import type { DocFolderDeleted, DocFolderMade, DocFolderRenamed, DocTests, DocTree, DocTreeNode, DocUpdated, QuizSettings, TestRecorded, TestSitting, TestSummary, TopicByDoc, TopicCreated } from '../types.js';
import { parseScheduleText, SAME, SCHEDULE_FORMS, type ScheduleRule } from '../schedule.js';
import { zDay, zDocId, zId } from '../schemas.js';
import { ADDS, CHANGES, READ_ONLY, defineTool, type ToolContext } from '../tool.js';
import { zKindWord } from './folders.js';
import { LIMITS } from '../limits.js';

interface TrashState {
    id: string;
    title: string;
    trashedAt: string | null;
    editId: string | null;
    /** DOC_PAGES_PLAN D8: how many pages went (or came back) with it; restored at the top level (its parent still in the trash). */
    pages?: number;
    detached?: boolean;
}

/** "1.2k characters" */
const sizeOf = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k characters` : `${n} characters`);

interface Suggestion {
    _id: string;
    kind: string;
    text: string;
    reason: string | null;
    proposedBy: string;
    agentName: string | null;
}

interface ChainRevision {
    cycleNumber: number;
    scheduledFor: string;
    status: string;
    /** REVISION_SCHEDULE_PLAN R7: null on a repeating schedule. */
    cycles?: number | null;
}

interface Settings {
    dailyBudgetMin: number;
    busyUntil: string | null;
    nudgeEmailEnabled: boolean;
    nudgeTime: string;
    agentProfile: string | null;
    timezone: string;
    /** REVISION_SCHEDULE_PLAN §11 (A3): the default schedule in words (an older server: absent). */
    revisionScheduleText?: string;
}

/** A note on revision (GET /api/captures/:id/revision). */
interface NoteRevision {
    title: string;
    next: { scheduledFor: string; cycleNumber: number; cycles: number | null } | null;
    done: number;
    schedule: ScheduleRule;
    scheduleText: string;
}

/** Exactly one of docId and noteId (REVISION_SCHEDULE_PLAN §11, B3: a note on revision is stopped or changed too). */
function oneItem(docId: string | undefined, noteId: string | undefined): { docId: string } | { noteId: string } {
    if (docId && noteId) throw new ToolError('Send docId or noteId, not both.');
    if (docId) return { docId };
    if (noteId) return { noteId };
    throw new ToolError('Send docId (a doc) or noteId (a note on revision: list_due shows "note <id>").');
}

interface Reminder {
    _id: string;
    taskId: string;
    task: string;
    at: string;
    when: string;
    status: string;
    createdTask?: boolean;
    /** Stage 7: it rings (an alarm), or it is silent (shows on his phone's home screen). */
    ring?: boolean;
    repeat?: string | null;
}

interface LockPin {
    _id: string;
    text: string;
    from: string;
    to: string;
    days: number[];
    until: string | null;
    now: boolean;
}

const REPEAT_WORDS: Record<string, string> = { daily: 'every day', weekdays: 'every weekday', weekly: 'every week' };
const DAY_NAMES: Record<string, string> = { mo: 'Mon', tu: 'Tue', we: 'Wed', th: 'Thu', fr: 'Fri', sa: 'Sat', su: 'Sun' };
// A series on chosen days comes as "mo,we,fr" (a newer server joins a day asked for the same thing at the same time).
const repeatWords = (repeat: string) => REPEAT_WORDS[repeat] ?? `on ${repeat.split(',').map((d) => DAY_NAMES[d] ?? d).join(', ')}`;
const howItRings = (r: Reminder) => `${r.ring ? 'rings' : 'silent'}${r.repeat ? `, ${repeatWords(r.repeat)}` : ''}`;

interface RecallResults {
    topic: { _id: string; title: string; docId: string | null };
    /** QUIZ_TESTS_PLAN §5.3: the topic's subject and its quiz settings (absent from an older server). */
    subject?: { _id: string; name: string } | null;
    settings?: QuizSettings;
    /** Stage 3: the lesson's last tests (absent from an older server). */
    tests?: TestSitting[];
    sets: Array<{
        finishedAt: string;
        cycle: number;
        result: string | null;
        counts: { strong: number; partial: number; weak: number };
        missed: Array<{ question: string; grade: string; feedback: string }>;
    }>;
    weakSpots: Array<{ _id: string; text: string }>;
}

/** A read that an older Kaaga server has no route for (a token is refused there, a cookie gets a 404): null. */
async function orOlder<T>(read: Promise<T>): Promise<T | null> {
    try {
        return await read;
    } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 403) && /cannot be used for this endpoint|not found/i.test(err.message)) return null;
        throw err;
    }
}

/** QUIZ_TESTS_PLAN §6.1: a doc's tests, newest first, each with the questions it missed (days in the user's zone). */
function testsLines(title: string, tests: readonly TestSitting[], zone: string): string[] {
    if (!tests.length) return [`Tests on ${quote(title)}: none yet.`];
    const lines = [`Tests on ${quote(title)} (the latest is where it stands):`];
    for (const t of tests) {
        lines.push(testLine(t, zone));
        for (const m of t.missed) lines.push(`  - ${m.grade}: ${quote(m.question, 160)}${m.feedback ? ` · ${m.feedback}` : ''}`);
    }
    return lines;
}

/** The user's zone, read only when there is a day to print (an answer without tests asks for nothing more). */
const zoneFor = (api: ToolContext['api'], any: boolean): Promise<string> => (any ? userTimeZone(api) : Promise.resolve('UTC'));

/** GET /api/tests?docId= for a doc that is no lesson of its own: its settings and its tests. */
function docTestsText(t: DocTests, zone: string): string {
    const lines = [quizSettingsLine(t.settings, t.subject?.name ?? null), ...testsLines(t.doc.title, t.tests, zone)];
    if (t.review) lines.push(`A review of it is due today: complete_revision ${t.review.revisionId} counts it, on their yes.`);
    return lines.join('\n');
}

/** GET /api/tests/summary: "2 of 5 lessons passed", each lesson's latest test, the last exams, what an exam covers. */
function subjectTestsText(s: TestSummary, zone: string): string {
    const lines = [quizSettingsLine(s.settings, s.subject.name), `Tests: ${s.passed} of ${plural(s.testable, 'lesson')} passed (a lesson's latest test is where it stands).`];
    for (const l of s.lessons) {
        const t = l.latest;
        lines.push(`- ${quote(l.title, 80)} · ${t ? `${t.scorePct}% ${t.passed ? 'passed' : 'not passed yet'} · ${dayOf(t.at, zone)} · ${scoredBy(t)}` : 'not tested yet'} · ${l.status.replace('_', ' ')} · doc ${l.docId}`);
    }
    if (!s.lessons.length) lines.push('No lessons with a doc yet.');
    lines.push(s.exams.length ? 'Exams:' : 'No exam yet.');
    for (const e of s.exams) lines.push(testLine({ ...e, kind: 'exam' }, zone));
    const done = s.lessons.filter((l) => l.status === 'done');
    lines.push(`An exam covers the done lessons: ${done.length ? done.map((l) => `${quote(l.title, 60)} (doc ${l.docId})`).join(', ') : 'none yet'}; ${plural(s.settings.examCount, 'question')}.`);
    lines.push("A lesson's past quizzes and weak spots: get_quiz_results with its docId.");
    return lines.join('\n');
}

interface Sharing {
    title: string;
    published: { url: string; since: string } | null;
    people: Array<{ name: string; role: string }>;
    requests: Array<{ name: string; requestedAt: string }>;
}

interface Spread {
    moved: number;
    spreadDays: number;
    asked: boolean;
    card: { _id: string; text: string } | null;
}

interface Project {
    _id: string;
    key: string;
    name: string;
    /** PERSONAL_OFFICE_PLAN (newer servers): personal, study or work. */
    kind?: 'personal' | 'study' | 'work';
    nextStep: string | null;
    isArchived: boolean;
    goal: { _id: string; title: string } | null;
}

const TAP = 'Waiting for the user’s tap: it shows under Suggested on their Home with "Do it"; nothing happens until they tap it.';
/** DOC_PAGES_PLAN §7: each page has its own sharing; this does the same to every page inside the doc. */
const WITH_PAGES = z.boolean().optional().describe('Also every page inside it (each page has its own sharing).');

function settingsText(s: Settings): string {
    return [
        `Daily budget: ${s.dailyBudgetMin} min`,
        `Busy until: ${s.busyUntil ?? 'not busy'}`,
        `Morning email: ${s.nudgeEmailEnabled ? `on, at ${s.nudgeTime}` : 'off'}`,
        `Time zone: ${s.timezone} (agents can't change it)`,
        `Profile for agents: ${s.agentProfile ? quote(s.agentProfile, 300) : 'none'}`,
        ...(s.revisionScheduleText ? [`Default revision schedule: ${s.revisionScheduleText}`] : []),
    ].join('\n');
}

export function registerManageTools(server: McpServer, ctx: ToolContext): void {
    const { api } = ctx;

    defineTool(
        server,
        ctx,
        'trash_doc',
        {
            title: 'Move a doc to the trash',
            description: 'Move a doc of theirs to the trash (kept 30 days, then gone; restore_doc takes it out). For "delete this doc".',
            input: { docId: zDocId },
            annotations: CHANGES,
        },
        async ({ docId }) => {
            const s = await api.post<TrashState>(`/api/agent/docs/${docId}/trash`, {});
            const pages = s.pages ? ` and the ${plural(s.pages, 'page')} inside it` : '';
            return s.editId ? withUndo(`Moved ${quote(s.title)}${pages} to the trash (30 days).`, s) : `${quote(s.title)} was already in the trash.`;
        }
    );

    defineTool(
        server,
        ctx,
        'restore_doc',
        {
            title: 'Restore a doc',
            description: 'Take a doc out of the trash (where trash_doc or the user put it), as it was.',
            input: { docId: zDocId },
            annotations: CHANGES,
        },
        async ({ docId }) => {
            const s = await api.post<TrashState>(`/api/agent/docs/${docId}/restore`, {});
            const pages = s.pages ? ` and ${plural(s.pages, 'page')}` : '';
            const top = s.detached ? ' It came back at the top level: the doc it was in is still in the trash.' : '';
            return s.editId ? withUndo(`Restored ${quote(s.title)}${pages}.${top}`, s) : `${quote(s.title)} was not in the trash.`;
        }
    );

    // DOC_PAGES_PLAN §6.2: docs inside docs, as a tree, and moving one (both take ids only: R1, R4).
    defineTool(
        server,
        ctx,
        'get_doc_tree',
        {
            title: "A doc's pages, as a tree",
            description:
                'The pages inside a doc (sub-pages, nested docs), as an indented tree: id · title · size · last update, lessons marked. Without docId: the top-level docs. ' +
                "content: true adds every page's Markdown in tree order (up to 60,000 characters; the rest are named). Use it before reorganising, and to read a whole course in one call.",
            input: {
                docId: zDocId.optional().describe('The doc whose pages to show. Leave out for the top-level docs.'),
                depth: z.number().int().min(1).max(64).optional().describe('How many levels down (default: all).'),
                content: z.boolean().optional().describe("true: each page's Markdown too."),
            },
            annotations: READ_ONLY,
        },
        async ({ docId, depth, content }) => {
            const [tree, zone] = await Promise.all([
                api.get<DocTree>('/api/agent/docs/tree', { ...(docId ? { docId } : {}), ...(depth ? { depth } : {}), ...(content ? { content: 1 } : {}) }),
                userTimeZone(api),
            ]);
            const row = (n: DocTreeNode) =>
                `${'  '.repeat(n.depth)}- ${quote(n.title, 80)} · id ${n.id} · ${sizeOf(n.chars)} · updated ${dayOf(n.updatedAt, zone)}${n.pages ? ` · ${plural(n.pages, 'page')} inside` : ''}${n.lesson ? ' · lesson' : ''}`;
            if (!tree.root) {
                const folders = tree.folders ?? [];
                if (!tree.nodes.length && !folders.length) return 'No docs yet.';
                if (!folders.length) return [`${plural(tree.nodes.length, 'top-level doc')}, most recently updated first (with a docId, the pages inside one):`, ...tree.nodes.map(row)].join('\n');
                // DOC_FOLDERS_PLAN §5.1: each folder (A to Z) with its docs one step in, then the docs outside every folder.
                const known = new Set(folders.map((f) => f.id));
                const loose = tree.nodes.filter((n) => !n.folder || !known.has(n.folder.id));
                const lines = [`${plural(folders.length, 'folder')} and ${plural(loose.length, 'doc')} outside ${folders.length === 1 ? 'it' : 'them'}, most recently updated first (with a docId, the pages inside one):`];
                for (const f of folders) {
                    lines.push(`▸ Folder ${quote(f.name, 80)} · id ${f.id} · ${f.docs ? plural(f.docs, 'doc') : 'empty'}`);
                    lines.push(...tree.nodes.filter((n) => n.folder?.id === f.id).map((n) => `  ${row(n)}`));
                }
                return [...lines, ...loose.map(row)].join('\n');
            }
            const where = tree.root.path.length ? `, inside ${tree.root.path.map((p) => `${quote(p.title, 60)} (${p.id})`).join(' › ')}` : '';
            const lines = [`${quote(tree.root.title, 80)}${where}: ${plural(tree.nodes.length - 1, 'page')} inside${depth ? ` (${depth} level${depth === 1 ? '' : 's'} down)` : ''}.`, ...tree.nodes.map(row)];
            if (content) {
                for (const n of tree.nodes) if (n.markdown !== undefined) lines.push('', '---', `# ${n.title} (id ${n.id})`, '', n.markdown.trim() || '(empty)');
                if (tree.left.length) {
                    lines.push('', '---', `Not shown (one answer holds 60,000 characters): ${tree.left.map((l) => `${quote(l.title, 60)} (id ${l.id}, ${sizeOf(l.chars)})`).join(', ')}. read_doc each, or get_doc_tree on one of them.`);
                }
            }
            return lines.join('\n');
        }
    );

    defineTool(
        server,
        ctx,
        'move_doc',
        {
            title: 'Move a doc into another doc or a folder, or reorder it',
            description:
                'Put a doc inside another doc as its page (parentId), into one of their folders (parentId: the folder\'s id), take it out to the top level and out of its folder (parentId: "top"), ' +
                'or change its place among its sibling pages (after: a sibling\'s id, or "start"). Everything inside it moves with it. The user can undo it.',
            input: {
                docId: zDocId,
                parentId: z.string().trim().min(1).max(64).optional().describe('A doc\'s id (it becomes a page), a folder\'s id (it sits in that folder), or "top".'),
                after: z.string().trim().min(1).max(64).optional().describe('A page of the same parent to go after, or "start" to go first.'),
            },
            annotations: CHANGES,
        },
        async ({ docId, parentId, after }) => {
            if (parentId === undefined && after === undefined) throw new ToolError('Say where it goes: parentId (a doc id, a folder id, or "top") and/or after (a sibling page\'s id, or "start").');
            const moved = await api.patch<DocUpdated>(`/api/agent/docs/${docId}`, {
                ...(parentId !== undefined ? { parentId: parentId === 'top' ? null : parentId } : {}),
                ...(after !== undefined ? { after } : {}),
            });
            const change = moved.changes.find((c) => c.startsWith('moved it'));
            if (!moved.editId || !change) return `${quote(moved.title)} is already there.`;
            const into = moved.parent ? ' Everything inside it moved with it.' : '';
            return withUndo(`Moved ${quote(moved.title)}${change.slice('moved it'.length)} · id ${moved.id}.${into}`, moved);
        }
    );

    // DOC_FOLDERS_PLAN §5.3: folders in their docs list (a named group of docs, one level; nothing about learning).
    // create_doc and move_doc take a folder's id as parentId; get_doc_tree without a docId lists the folders.
    defineTool(
        server,
        ctx,
        'create_folder',
        {
            title: 'Make a folder',
            description:
                'Make a folder in their docs list, to keep related docs together without being a course topic or a page inside one doc. ' +
                'docIds puts their own top-level docs in it now; create_doc and move_doc take its id as parentId. The user can undo it.',
            input: {
                name: z.string().trim().min(1).max(80).describe('The folder name (up to 80 characters).'),
                docIds: z.array(zDocId).max(200).optional().describe('Their own top-level docs to put in it now.'),
            },
            annotations: ADDS,
        },
        async ({ name, docIds }) => {
            const f = await api.post<DocFolderMade>('/api/agent/doc-folders', { name, ...(docIds?.length ? { docIds } : {}) });
            const inIt = f.docs ? ` (${plural(f.docs, 'doc')} put in it)` : '';
            const skipped = f.skipped?.length
                ? ` Not put in, as they are not their own top-level docs: ${f.skipped.join(', ')} (move_doc with the folder's id lifts a page out into it).`
                : '';
            return withUndo(`Made the folder ${quote(f.name)} · id ${f.id}${inIt}.${skipped}`, f);
        }
    );

    defineTool(
        server,
        ctx,
        'rename_folder',
        {
            title: 'Rename a folder',
            description: 'Rename one of their folders. The user can undo it.',
            input: {
                folderId: zId('folder').describe('The folder (get_doc_tree without a docId lists them with ids).'),
                name: z.string().trim().min(1).max(80).describe('The new name (up to 80 characters).'),
            },
            annotations: CHANGES,
        },
        async ({ folderId, name }) => {
            const f = await api.patch<DocFolderRenamed>(`/api/agent/doc-folders/${encodeURIComponent(folderId)}`, { name });
            if (!f.editId) return `The folder ${quote(f.name)} has that name already · id ${f.id}.`;
            return withUndo(`Folder ${quote(f.before)} is now ${quote(f.name)} · id ${f.id}.`, f);
        }
    );

    defineTool(
        server,
        ctx,
        'delete_folder',
        {
            title: 'Delete a folder',
            description: 'Delete one of their folders; the docs in it stay, at the top level (no doc is deleted). The user can undo it.',
            input: { folderId: zId('folder').describe('The folder (get_doc_tree without a docId lists them with ids).') },
            annotations: CHANGES,
        },
        async ({ folderId }) => {
            const f = await api.post<DocFolderDeleted>(`/api/agent/doc-folders/${encodeURIComponent(folderId)}/delete`, {});
            const docs = f.docs ? `; its ${plural(f.docs, 'doc')} ${f.docs === 1 ? 'is' : 'are'} at the top level again` : ' (it was empty)';
            return withUndo(`Deleted the folder ${quote(f.name)}${docs}.`, f);
        }
    );

    defineTool(
        server,
        ctx,
        'empty_trash',
        {
            title: 'Empty the trash (needs their tap)',
            description: "Ask to delete the docs in their trash for good. It can't be undone, so it only asks: they tap \"Do it\" on Home.",
            input: { reason: z.string().trim().max(200).optional() },
            annotations: ADDS,
        },
        async ({ reason }) => {
            const card = await api.post<Suggestion>('/api/actions', { action: 'empty_trash', reason });
            return `Asked: ${card.text}. ${TAP}`;
        }
    );

    defineTool(
        server,
        ctx,
        'complete_revision',
        {
            title: 'Mark a review done',
            description: 'Mark a due review done (list_due shows ids) when they have just reviewed it with you; the next one is scheduled.',
            input: { revisionId: zId('revision') },
            annotations: CHANGES,
        },
        async ({ revisionId }) => {
            const r = await api.post<{ item: { title: string; cycleNumber: number }; chain: ChainRevision[]; mastered: boolean }>(`/api/revisions/${revisionId}/complete`, {});
            const next = r.chain.find((c) => c.status === 'pending');
            return withUndo(`Done: ${quote(r.item.title)}, review ${r.item.cycleNumber}. ${r.mastered ? 'All its reviews done: mastered.' : next ? `Next review ${next.scheduledFor}.` : ''}`.trim(), r);
        }
    );

    defineTool(
        server,
        ctx,
        'move_revision',
        {
            title: 'Move a review',
            description: 'Move a pending review to another day (today or later).',
            input: { revisionId: zId('revision'), day: zDay },
            annotations: CHANGES,
        },
        async ({ revisionId, day }) => {
            const r = await api.post<{ item: { title: string; cycleNumber: number } }>(`/api/revisions/${revisionId}/reschedule`, { day });
            return withUndo(`Moved ${quote(r.item.title)} (review ${r.item.cycleNumber}) to ${day}.`, r);
        }
    );

    // TOOL_ACCESS_PLAN §12.4: a review ticked by mistake, and a doc taken off revision (each with an Undo).
    defineTool(
        server,
        ctx,
        'uncomplete_revision',
        {
            title: 'Mark a review not done',
            description: 'A review marked done by mistake goes back to waiting (its id: from the complete_revision answer, list_due or recent_agent_edits).',
            input: { revisionId: zId('revision') },
            annotations: CHANGES,
        },
        async ({ revisionId }) => {
            const r = await api.post<{ revisionId: string; title: string; scheduledFor: string; editId: string }>(`/api/agent/revisions/${encodeURIComponent(revisionId)}/uncomplete`, {});
            return withUndo(`The review of ${quote(r.title)} is waiting again (due ${r.scheduledFor}).`, r);
        }
    );

    // REVISION_SCHEDULE_PLAN §7: a schedule they choose (fewer reviews, set days, every week or month), for a doc or a
    // page inside a lesson; on a scheduled doc it replaces the coming reviews (done ones stay). Undo on Home.
    defineTool(
        server,
        ctx,
        'set_revision_schedule',
        {
            title: 'Set a revision schedule',
            description:
                `Choose the review schedule of a doc or of a note on revision: start it (again), or change the coming reviews (done ones stay). schedule: ${SCHEDULE_FORMS}. ` +
                'A page inside a lesson gets its own schedule under that lesson\'s subject. pages "join" moves pages inside that have their own schedule into this one.',
            input: {
                docId: zDocId.optional(),
                noteId: zId('note').optional().describe('A note on revision instead of a doc (list_due shows "note <id>").'),
                schedule: z.string().trim().min(1).max(200).describe('The schedule as one line (see the forms above).'),
                pages: z.enum(['keep', 'join']).optional().describe('Pages inside with their own schedule: keep it (default) or revise them with this doc.'),
            },
            annotations: CHANGES,
        },
        async ({ docId: docIdIn, noteId, schedule, pages }) => {
            const which = oneItem(docIdIn, noteId);
            const parsed = parseScheduleText(schedule);
            const rule = parsed === SAME ? null : parsed;
            const resume = parsed === SAME;
            const days = comingDays;
            // A note: start it (again) or change its coming reviews.
            if ('noteId' in which) {
                const note = await api.get<NoteRevision>(`/api/captures/${encodeURIComponent(which.noteId)}/revision`);
                const target = { captureId: which.noteId };
                const title = quote(note.title, 100);
                if (!note.next) {
                    const started = await api.post<{ chain: ChainRevision[]; scheduleText?: string }>('/api/revisions/start', { ...target, ...(rule ? { schedule: rule } : {}), ...(resume ? { resume: true } : {}) });
                    return withUndo(`Revising the note ${title}${started.scheduleText ? ` (${started.scheduleText})` : ''}: reviews on ${days(started.chain)}.`, started);
                }
                if (!rule) throw new ToolError(`The note ${title} is already on revision (${note.scheduleText}). Name the new schedule: ${SCHEDULE_FORMS}.`);
                const changed = await api.put<{ chain: ChainRevision[] }>('/api/revisions/schedule', { ...target, schedule: rule });
                return withUndo(`Changed the note ${title}'s schedule: coming reviews on ${days(changed.chain)} (done ones stay).`, changed);
            }
            const docId = which.docId;
            const status = await api.get<TopicByDoc>(`/api/topics/by-doc/${encodeURIComponent(docId)}`);
            const joinedText = (joined?: Array<{ title: string }>) => (joined?.length ? ` ${plural(joined.length, 'page')} inside now revised with it (${joined.map((j) => quote(j.title, 40)).join(', ')}).` : '');
            if (!status.topic) {
                if (!status.lesson) throw new ToolError("This doc isn't filed under a subject yet: schedule_revision with a subject files it, then set_revision_schedule chooses its days.");
                const made = await api.post<TopicCreated & { joined?: Array<{ title: string }> }>('/api/topics', {
                    docId,
                    subjectId: status.lesson.subjectId,
                    startRevisions: true,
                    ...(rule ? { schedule: rule } : {}),
                    ...(pages ? { pages } : {}),
                });
                return withUndo(`Scheduled ${quote(made.topic.title, 100)} on its own (under ${status.lesson.subjectName}): reviews on ${days(made.chain)}.${joinedText(made.joined)}`, made);
            }
            const target = { topicId: status.topic._id };
            const title = quote(status.topic.title, 100);
            const pendingNow = status.chain.some((r) => r.status === 'pending');
            if (!pendingNow) {
                const started = await api.post<{ chain: ChainRevision[]; joined?: Array<{ title: string }>; scheduleText?: string }>('/api/revisions/start', {
                    ...target,
                    ...(rule ? { schedule: rule } : {}),
                    ...(resume ? { resume: true } : {}),
                    ...(pages ? { pages } : {}),
                });
                return withUndo(`Scheduled ${title}${started.scheduleText ? ` (${started.scheduleText})` : ''}: reviews on ${days(started.chain)}.${joinedText(started.joined)}`, started);
            }
            if (!rule) throw new ToolError(`${title} is already scheduled${status.scheduleText ? ` (${status.scheduleText})` : ''}; "default" and "same" only start a schedule. Name the new schedule: ${SCHEDULE_FORMS}.`);
            const changed = await api.put<{ chain: ChainRevision[] }>('/api/revisions/schedule', { ...target, schedule: rule });
            return withUndo(`Changed ${title}'s schedule: coming reviews on ${days(changed.chain)} (done ones stay).`, changed);
        }
    );

    defineTool(
        server,
        ctx,
        'stop_revision',
        {
            title: 'Stop revising a doc or a note',
            description:
                'Stop or cancel the reviews of a doc or of a note on revision (a repeating schedule ends only this way): its coming reviews go; reviews already done stay as its history. Undo on Home puts them back. One review on another day instead: move_revision.',
            input: {
                docId: zDocId.optional(),
                noteId: zId('note').optional().describe('A note on revision instead of a doc (list_due shows "note <id>").'),
            },
            annotations: CHANGES,
        },
        async ({ docId, noteId }) => {
            const which = oneItem(docId, noteId);
            if ('noteId' in which) {
                const note = await api.get<NoteRevision>(`/api/captures/${encodeURIComponent(which.noteId)}/revision`);
                if (!note.next) return `The note ${quote(note.title)} has no coming reviews: nothing to stop.`;
                const r = await api.post<{ removed: number; kept: number; editId?: string }>('/api/revisions/stop', { captureId: which.noteId });
                return withUndo(`Stopped revising the note ${quote(note.title)} (${note.scheduleText}): ${plural(r.removed, 'coming review')} removed${r.kept ? `, ${plural(r.kept, 'done review')} kept` : ''}.`, r);
            }
            const r = await api.post<{ docId: string; title: string; removed: number; kept: number; editId: string }>(`/api/agent/docs/${encodeURIComponent(which.docId)}/stop-revision`, {});
            return withUndo(`Stopped revising ${quote(r.title)}: ${plural(r.removed, 'coming review')} removed${r.kept ? `, ${plural(r.kept, 'done review')} kept` : ''}.`, r);
        }
    );

    defineTool(
        server,
        ctx,
        'get_settings',
        { title: 'Settings', description: 'Their learning settings: daily budget, busy days, the morning email, the profile agents read.', input: {}, annotations: READ_ONLY },
        async () => settingsText(await api.get<Settings>('/api/learning/settings'))
    );

    defineTool(
        server,
        ctx,
        'update_settings',
        {
            title: 'Change settings',
            description: 'Change their daily budget (minutes), busy-until day (null ends it), the morning email (on/off, time HH:mm) or the profile agents read.',
            input: {
                dailyBudgetMin: z.number().int().min(5).max(LIMITS.dailyBudgetMin).optional(),
                busyUntil: zDay.nullable().optional(),
                nudgeEmailEnabled: z.boolean().optional(),
                nudgeTime: z.string().regex(/^\d{1,2}:\d{2}$/).optional(),
                agentProfile: z.string().max(600).nullable().optional(),
                revisionSchedule: z.string().trim().min(1).max(200).optional().describe('Their default revision schedule, as set_revision_schedule writes it (no set days); "default" puts back 1, 3, 7, 21.'),
            },
            annotations: CHANGES,
        },
        async ({ revisionSchedule, ...rest }) => {
            const patch: Record<string, unknown> = { ...rest };
            if (revisionSchedule !== undefined) {
                const rule = parseScheduleText(revisionSchedule);
                if (rule === SAME) throw new ToolError('"same" starts a stopped schedule; a default is a schedule: "1,3,7,21", "weekly:mon", "monthly:15", "every:14" or "default".');
                patch['revisionSchedule'] = rule;
            }
            if (Object.values(patch).every((v) => v === undefined)) throw new ToolError('Send at least one setting.');
            const settings = await api.patch<Settings>('/api/learning/settings', patch);
            return withUndo(`Changed.\n${settingsText(settings)}`, settings);
        }
    );

    defineTool(
        server,
        ctx,
        'update_project',
        {
            title: 'Change a project',
            description: 'Change a coding project (by key or name, as get_brief shows): its name, next step, goal, archive it, or what it is (build, study, work: work time is not counted as progress), only when the user asks.',
            input: {
                project: z.string().trim().min(1).max(120),
                name: z.string().trim().min(1).max(120).optional(),
                nextStep: z.string().trim().max(300).nullable().optional(),
                goalId: zId('goal').nullable().optional(),
                isArchived: z.boolean().optional(),
                kind: zKindWord([] as const).optional(),
            },
            annotations: CHANGES,
        },
        async ({ project, ...patch }) => {
            if (Object.values(patch).every((v) => v === undefined)) throw new ToolError('Send name, nextStep, goalId, isArchived or kind.');
            const all = await api.get<Project[]>('/api/projects');
            const want = project.toLowerCase();
            const found = all.find((p) => p.key.toLowerCase() === want) ?? all.find((p) => p.name.toLowerCase() === want);
            if (!found) throw new ToolError(`No project ${quote(project)}. Projects: ${all.map((p) => p.key).join(', ') || 'none'}.`);
            const p = await api.patch<Project>(`/api/projects/${found._id}`, { ...patch, ...(patch.kind ? { kind: kindOfWord(patch.kind) } : {}) });
            return withUndo(`Project ${quote(p.name)}: next ${p.nextStep ? quote(p.nextStep) : 'not set'}${p.goal ? ` · goal ${quote(p.goal.title)}` : ''}${p.isArchived ? ' · archived' : ''}${p.kind ? ` · ${KIND_WORDS[p.kind]}` : ''}.`, p);
        }
    );

    defineTool(
        server,
        ctx,
        'list_suggestions',
        {
            title: 'Waiting for the user',
            description: "What waits under Suggested on their Home: proposals and actions that need their tap. Agents can't accept them.",
            input: {},
            annotations: READ_ONLY,
        },
        async () => {
            const list = await api.get<Suggestion[]>('/api/suggestions');
            if (list.length === 0) return 'Nothing is waiting for them.';
            const by = (s: Suggestion) => (s.agentName ? ` · from ${s.agentName}` : s.proposedBy === 'app' ? ' · from the app' : '');
            const clip = (t: string) => (t.length > 160 ? `${t.slice(0, 159)}…` : t);
            return [`${plural(list.length, 'item')} waiting:`, ...list.map((s) => `- ${s.kind === 'action' ? '[needs their tap] ' : ''}${clip(s.text)}${by(s)}`)].join('\n');
        }
    );

    // ── Stage 4 part 2: reminders, Recall results, sharing (read), the spread ──

    defineTool(
        server,
        ctx,
        'set_reminder',
        {
            title: 'Set a reminder',
            description:
                'Remind them: silent unless they ask for an alarm (ring: true). On a task (taskId) or a title (a new task). at: "HH:mm", "YYYY-MM-DDTHH:mm" (their zone) or ISO.',
            input: {
                at: z.string().trim().min(4).max(40),
                taskId: zId('task').optional(),
                title: z.string().trim().min(1).max(200).optional(),
                ring: z.boolean().optional(),
                repeat: z.enum(['daily', 'weekdays', 'weekly']).optional(),
            },
            annotations: ADDS,
        },
        async ({ at, taskId, title, ring, repeat }) => {
            if (!taskId === !title) throw new ToolError('Give taskId (an existing task) or title (a new task), one of them.');
            const base = { at, ...(taskId ? { taskId } : { title }) };
            let r: Reminder & { createdTask?: boolean };
            try {
                r = await api.post<Reminder>('/api/reminders', { ...base, ...(ring ? { ring } : {}), ...(repeat ? { repeat } : {}) });
            } catch (err) {
                // An older Kaaga server (before stage 7's release) refuses ring and repeat: there a reminder rings, once.
                if (!(err instanceof ApiError) || err.status !== 400 || !(ring || repeat) || !/\b(ring|repeat)\b/.test(err.message)) throw err;
                r = await api.post<Reminder>('/api/reminders', base);
            }
            // An older server says nothing of how it rings: there every reminder rings (an alarm on the phone, an email), once.
            const kind = r.ring === undefined ? ' (this Kaaga server rings every reminder, once: silent and repeating ones come with its next release)' : ` (${howItRings(r)})`;
            return quietly(ctx.workMode, withUndo(`Reminder set: ${quote(r.task)} at ${r.when}${kind}${r.createdTask ? ' (a new task)' : ''} · id ${r._id}.`, r));
        }
    );

    defineTool(
        server,
        ctx,
        'list_reminders',
        { title: 'Reminders', description: 'Their reminders still to come, soonest first, with ids for cancel_reminder.', input: {}, annotations: READ_ONLY },
        async () => {
            const list = await api.get<Reminder[]>('/api/reminders');
            if (list.length === 0) return 'No reminders to come.';
            return [`${plural(list.length, 'reminder')}:`, ...list.map((r) => `- ${r.when} · ${quote(r.task)}${r.ring === undefined ? '' : ` · ${howItRings(r)}`} · id ${r._id}`)].join('\n');
        }
    );

    // Stage 7 (V1): his own words on the lock screen for a window; his pin wins over the buddy's words in it.
    defineTool(
        server,
        ctx,
        'show_on_lock_screen',
        {
            title: 'Show on their lock screen',
            description:
                'Put their words on their phone\'s lock screen for a window, on their say-so. from/to "HH:mm" (their time; default now to midnight); days "weekdays", "weekends" or 0-6 (Sunday 0) repeat it; until "YYYY-MM-DD". Without days or until: today only.',
            input: {
                text: z.string().trim().min(1).max(120),
                from: z.string().trim().max(5).optional(),
                to: z.string().trim().max(5).optional(),
                days: z.union([z.enum(['weekdays', 'weekends']), z.array(z.number().int().min(0).max(6)).max(7)]).optional(),
                until: z.string().trim().max(10).optional(),
            },
            annotations: ADDS,
        },
        async ({ text, from, to, days, until }) => {
            const p = await api.post<LockPin>('/api/lock-pins', { text, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(days ? { days } : {}), ...(until ? { until } : {}) });
            const when = `${p.from}-${p.to === '00:00' ? 'midnight' : p.to}${p.days.length ? ` on ${p.days.length === 5 && !p.days.includes(0) && !p.days.includes(6) ? 'weekdays' : `days ${p.days.join(',')}`}` : ''}${p.until ? ` until ${p.until}` : ''}`;
            return `On their lock screen: ${quote(p.text)} ${when}${p.now ? ' (showing now)' : ''} · id ${p._id}. clear_lock_line takes it off.`;
        }
    );

    defineTool(
        server,
        ctx,
        'clear_lock_line',
        {
            title: 'Clear their lock screen line',
            description: 'Take their pinned words off the lock screen: the one showing now, one by id (from show_on_lock_screen), or all.',
            input: { id: z.string().trim().min(1).max(40).optional(), all: z.boolean().optional() },
            annotations: CHANGES,
        },
        async ({ id, all }) => {
            const r = await api.post<{ cleared: number }>('/api/lock-pins/clear', { ...(id ? { id } : {}), ...(all ? { all } : {}) });
            return r.cleared ? `Cleared ${plural(r.cleared, 'pinned line')} from their lock screen.` : 'Nothing pinned was showing.';
        }
    );

    defineTool(
        server,
        ctx,
        'cancel_reminder',
        { title: 'Cancel a reminder', description: 'Cancel a reminder still to come (list_reminders shows ids). The task stays.', input: { reminderId: zId('reminder') }, annotations: CHANGES },
        async ({ reminderId }) => {
            const r = await api.post<Reminder>(`/api/reminders/${reminderId}/cancel`, {});
            return withUndo(`Cancelled the reminder for ${quote(r.task)} (${r.when}).`, r);
        }
    );

    defineTool(
        server,
        ctx,
        'get_quiz_results',
        {
            title: 'Quiz settings and Recall results',
            description:
                "A topic's last tests and Recall sessions: grades, the questions they missed with the grader's words, open weak spots. To quiz them on what they get wrong. topicId, or docId. First comes the quiz settings to follow (the subject's: how many questions, difficulty, kind, typed or multiple choice, pass mark); subject (its name or id) answers those settings, each lesson's latest test and the last exams.",
            input: { topicId: zId('topic').optional(), docId: zDocId.optional(), subject: z.string().trim().min(1).max(100).optional().describe('A subject, by its id or name: its quiz settings and its tests.') },
            annotations: READ_ONLY,
        },
        async ({ topicId, docId, subject }) => {
            if ([topicId, docId, subject].filter((v) => v !== undefined).length !== 1) throw new ToolError('Give topicId, docId or subject, one of them.');
            // QUIZ_TESTS_PLAN stage 2: a subject's settings, from the subject list (its id first, then its name).
            if (subject !== undefined) {
                const subjects = await listSubjects(api);
                const s = subjects.find((x) => x._id === subject) ?? findSubject(subjects, subject);
                if (!s) throw new ToolError(`No subject named ${quote(subject, 60)}. Subjects: ${nameList(subjects.map((x) => x.name))}.`);
                if (!s.quizSettings) return `${quote(s.name)} · id ${s._id}: this Kaaga server keeps no quiz settings yet.`;
                // Stage 3: each lesson's latest test, lessons passed, the last exams (an older server: the settings alone).
                const summary = await orOlder(api.get<TestSummary>(`/api/tests/summary?subjectId=${encodeURIComponent(s._id)}`));
                if (summary) return subjectTestsText(summary, await zoneFor(api, summary.exams.length > 0 || summary.lessons.some((l) => l.latest)));
                return `${quizSettingsLine(s.quizSettings, s.name)}\nA lesson's past quizzes and weak spots: get_quiz_results with its topicId (get_path lists them).`;
            }
            let r: RecallResults;
            try {
                r = await api.get<RecallResults>(topicId ? `/api/topics/${topicId}/recall` : `/api/topics/${docId}/recall?by=doc`);
            } catch (err) {
                // A doc that is no topic's (a page in a lesson, a note's doc): its tests alone (stage 3's reader).
                if (!docId || !(err instanceof ApiError) || err.status !== 404) throw err;
                const tests = await orOlder(api.get<DocTests>(`/api/tests?docId=${encodeURIComponent(docId)}`));
                if (!tests) throw err;
                return docTestsText(tests, await zoneFor(api, tests.tests.length > 0));
            }
            const lines = r.settings ? [quizSettingsLine(r.settings, r.subject?.name ?? null)] : [];
            if (r.tests) lines.push(...testsLines(r.topic.title, r.tests, await zoneFor(api, r.tests.length > 0)));
            lines.push(`Recall on ${quote(r.topic.title)}:`);
            if (r.sets.length === 0) lines.push('No finished Recall session yet.');
            for (const s of r.sets) {
                lines.push(`- ${s.finishedAt.slice(0, 10)} · review ${s.cycle} · ${s.result ?? 'no result'} (${s.counts.strong} strong, ${s.counts.partial} partial, ${s.counts.weak} weak)`);
                for (const m of s.missed) lines.push(`  - ${m.grade}: ${quote(m.question, 160)}${m.feedback ? ` · ${m.feedback}` : ''}`);
            }
            lines.push(r.weakSpots.length ? `Open weak spots: ${r.weakSpots.map((w) => quote(w.text, 80)).join('; ')}` : 'No open weak spots.');
            return lines.join('\n');
        }
    );

    // QUIZ_TESTS_PLAN §4.7, §6.2: a test (a doc) or an exam (a subject) this chat asked and scored. The grades are the
    // agent's; the percent and the verdict against the subject's pass mark are Kaaga's. Undoable (test_record).
    defineTool(
        server,
        ctx,
        'record_test',
        {
            title: 'Record a test they took',
            description:
                'Record a test you gave them on a lesson (docId) or an exam on a subject (subject): every question with their answer in a line and your grade (strong: every essential point and nothing wrong; partial: on track, a point missing; weak: wrong or "don\'t know"). Kaaga works out the percent and whether it passed the subject\'s pass mark; a weak answer becomes a weak spot on its lesson. Undoable.',
            input: {
                docId: zDocId.optional().describe('A test: the lesson (or any doc of theirs) it was on.'),
                subject: z.string().trim().min(1).max(100).optional().describe('An exam: the subject, by its id or name.'),
                questions: z
                    .array(
                        z
                            .object({
                                prompt: z.string().trim().min(1).max(400).describe('The question as you asked it.'),
                                answer: z.string().max(2000).optional().describe('What they answered, in a line or two.'),
                                grade: z.enum(['strong', 'partial', 'weak']),
                                feedback: z.string().max(500).optional().describe('What was missing or wrong, in a line.'),
                                docId: zDocId.optional().describe('An exam: the lesson the question is from.'),
                            })
                            .strict()
                    )
                    .min(1)
                    .max(40),
            },
            annotations: ADDS,
        },
        async ({ docId, subject, questions }) => {
            if ((docId ? 1 : 0) + (subject ? 1 : 0) !== 1) throw new ToolError('Send docId (a test on a lesson) or subject (an exam on a subject), one of them.');
            let r: TestRecorded;
            try {
                r = await api.post<TestRecorded>('/api/agent/tests', { ...(docId ? { docId } : { subject }), questions });
            } catch (err) {
                if (err instanceof ApiError && (err.status === 404 || err.status === 403) && /cannot be used for this endpoint|^not found$/i.test(err.message)) {
                    return 'This Kaaga server is older: it records tests from its next release. Nothing was saved; tell them the score yourself.';
                }
                throw err;
            }
            const asked = r.kind === 'exam' ? r.settings.examCount : r.settings.count;
            const lines = [
                `Recorded the ${r.kind} on ${quote(r.title, 60)}: ${testPoints(r.counts)} · ${r.scorePct}% · ${r.passed ? 'passed' : 'not passed yet'} (pass mark ${r.passMark}%).`,
            ];
            if (r.lessons?.length) lines.push(`By lesson: ${r.lessons.map((l) => `${quote(l.title, 40)} ${l.scorePct}%`).join(', ')}.`);
            if (r.notLessons?.length) lines.push(`Not lessons of ${quote(r.title, 40)} (their questions were kept without a lesson): ${r.notLessons.join(', ')}.`);
            if (r.weak.length) lines.push(`Weak (now weak spots on the lesson): ${r.weak.map((w) => quote(w, 80)).join('; ')}.`);
            if (r.questions !== asked) lines.push(`Their quiz settings ask for ${plural(asked, 'question')} in ${r.kind === 'exam' ? 'an exam' : 'a test'}${r.subject ? ` of ${quote(r.subject.name, 40)}` : ''}; ask that many next time.`);
            if (r.review && r.passed) lines.push(`A review of it is due: complete_revision ${r.review.revisionId} if they want it counted (only on their yes).`);
            return withUndo(lines.join('\n'), r);
        }
    );

    defineTool(
        server,
        ctx,
        'get_sharing',
        {
            title: 'Who can see a doc',
            description: 'Who can see a doc of theirs: published to the web or not (its read-only link), the people added with their roles, and who asks to edit.',
            input: { docId: zDocId },
            annotations: READ_ONLY,
        },
        async ({ docId }) => {
            const s = await api.get<Sharing>(`/api/agent/docs/${docId}/sharing`);
            const web = s.published ? `published since ${s.published.since.slice(0, 10)} (${s.published.url})` : 'not published';
            const people = s.people.length ? s.people.map((p) => `${p.name} (${p.role === 'editor' ? 'can edit' : 'can view'})`).join(', ') : 'nobody added';
            const asks = s.requests.length ? ` · asking to edit: ${s.requests.map((r) => r.name).join(', ')}` : '';
            return `${quote(s.title)}: ${web} · ${people}${asks}.`;
        }
    );

    defineTool(
        server,
        ctx,
        'publish_doc',
        {
            title: 'Publish a doc to the web (needs their tap)',
            description:
                'Ask to publish a doc of theirs (anyone with the link can read it, never edit; the link stays until unpublished) or to stop publishing it (on: false; its link stops working). It leaves the app, so it only asks: they tap "Do it" on Home.',
            input: { docId: zDocId, on: z.boolean().default(true), withPages: WITH_PAGES, reason: z.string().trim().max(200).optional() },
            annotations: ADDS,
        },
        async ({ docId, on, withPages, reason }) => {
            const card = await api.post<Suggestion>('/api/actions', { action: 'publish_doc', input: { docId, on, ...(withPages ? { withPages } : {}) }, reason });
            return `Asked: ${card.text}. ${TAP}`;
        }
    );

    defineTool(
        server,
        ctx,
        'share_doc',
        {
            title: 'Share a doc with someone (needs their tap)',
            description:
                'Ask to give someone with a Kaaga account access to a doc of theirs by their email: role "viewer" (can view), "editor" (can edit), or "remove" to take it away. It only asks: they tap "Do it" on Home.',
            input: {
                docId: zDocId,
                email: z.string().trim().email().max(200),
                role: z.enum(['viewer', 'editor', 'remove']).default('editor'),
                withPages: WITH_PAGES,
                reason: z.string().trim().max(200).optional(),
            },
            annotations: ADDS,
        },
        async ({ docId, email, role, withPages, reason }) => {
            const card = await api.post<Suggestion>('/api/actions', { action: 'share_doc', input: { docId, email, role, ...(withPages ? { withPages } : {}) }, reason });
            return `Asked: ${card.text}. ${TAP}`;
        }
    );

    defineTool(
        server,
        ctx,
        'spread_backlog',
        {
            title: 'Spread the overdue reviews',
            description: 'Spread every overdue review over today and the next days, as their daily budget allows (undoable). Over 20 at once it only asks: they tap "Do it" on Home.',
            input: { reason: z.string().trim().max(200).optional() },
            annotations: CHANGES,
        },
        async ({ reason }) => {
            const r = await api.post<Spread>('/api/revisions/spread', reason ? { reason } : {});
            if (r.moved === 0) return 'Nothing is overdue: nothing to spread.';
            if (r.asked) return `Asked: ${r.card?.text ?? `spread ${r.moved} overdue reviews`}. ${TAP}`;
            return withUndo(`Spread ${plural(r.moved, 'overdue review')} over ${plural(r.spreadDays, 'day')}.`, r);
        }
    );
}
