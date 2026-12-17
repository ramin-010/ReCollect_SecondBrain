// Paths (BUDDY_PLAN B1): a subject's topics in order (a course: "01 · How the web works" …
// "16 · Machine coding"), each planned, in progress, done or skipped, and what comes next. Agents
// plan the course, insert a topic where it is needed, and move a topic along as the user studies it.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ToolError, orNotFound } from '../errors.js';
import { plural, quote, withUndo } from '../format.js';
import { zId, zSubjectName } from '../schemas.js';
import { resolveSubject } from '../subjects.js';
import { ADDS, CHANGES, READ_ONLY, defineTool, type ToolContext } from '../tool.js';
import type { NextUp, PathStatus } from '../types.js';

type TopicStatus = PathStatus;

export interface PathTopic {
    _id: string;
    title: string;
    status: TopicStatus;
    position: number;
    docId: string | null;
    nextStep: string | null;
    /** QUIZ_TESTS_PLAN §6.1: the lesson's latest test (GET only; absent from an older server). */
    test?: { scorePct: number; passed: boolean; at: string } | null;
}

export interface Path {
    subject: { _id: string; name: string };
    topics: PathTopic[];
    next: PathTopic | null;
    done: number;
    total: number;
}

const MARK: Record<TopicStatus, string> = { done: '✓', in_progress: '▶', planned: '○', skipped: '–' };

function topicLine(t: PathTopic): string {
    return [
        `${MARK[t.status]} ${t.position}. ${t.title}`,
        ...(t.nextStep ? [`next step: ${t.nextStep}`] : []),
        // The lesson's latest test (Q11): "test 85% ✓" passed, "test 55%" not yet.
        ...(t.test ? [`test ${t.test.scorePct}%${t.test.passed ? ' ✓' : ''}`] : []),
        ...(t.docId ? [`doc ${t.docId}`] : []),
        `id ${t._id}`,
    ].join(' · ');
}

/** "System Design: ▶ 5. Caching · next step: … · 4 of 16 done · topic id t5" */
export function nextUpLine(n: NextUp): string {
    return [
        `${n.subject.name}: ${MARK[n.topic.status]} ${n.topic.position}. ${n.topic.title}`,
        ...(n.nextStep ? [`next step: ${n.nextStep}`] : []),
        `${n.done} of ${n.total} done`,
        `topic id ${n.topic._id}`,
    ].join(' · ');
}

/** The whole path in a few lines: done/total, what is next, then every topic. */
export function pathText(p: Path): string {
    const head = `${p.subject.name}: ${p.done} of ${plural(p.total, 'topic')} done · ${p.next ? `next: ${p.next.position}. ${p.next.title}` : 'nothing planned next'}`;
    return [head, ...p.topics.map(topicLine)].join('\n');
}

export function registerPathTools(server: McpServer, ctx: ToolContext): void {
    const { api } = ctx;

    defineTool(
        server,
        ctx,
        'get_path',
        {
            title: "A subject's path",
            description:
                "The topics of a subject in their order, like a course: ✓ done, ▶ in progress, ○ planned, – skipped, with each one's next step and doc, and the topic to do next. " +
                'Read it before studying with them.',
            input: { subject: zSubjectName.describe('The subject name, e.g. "System Design".') },
            annotations: READ_ONLY,
        },
        async ({ subject }) => {
            const s = await resolveSubject(api, subject);
            return pathText(await api.get<Path>(`/api/subjects/${s.id}/path`));
        }
    );

    defineTool(
        server,
        ctx,
        'plan_topics',
        {
            title: 'Plan topics on a path',
            description:
                "Put topics on a subject's path as planned (not studied yet, no doc): a whole course at once, or one topic where it is needed (after: the topic it follows). " +
                'Keep titles short, without numbers (the order gives them). The user can undo it.',
            input: {
                subject: zSubjectName.describe('The subject name.'),
                titles: z.array(z.string().trim().min(1).max(200)).min(1).max(50).describe('The topic titles, in order.'),
                after: zId('topic').nullable().optional().describe('The topic they follow (get_path shows ids); null puts them first; leave out for the end.'),
            },
            annotations: ADDS,
        },
        async ({ subject, titles, after }) => {
            const s = await resolveSubject(api, subject);
            const result = await api.post<{ created: string[]; path: Path }>(`/api/subjects/${s.id}/path`, { titles, ...(after !== undefined ? { after } : {}) });
            return withUndo(`Planned ${plural(result.created.length, 'topic')} in ${quote(s.name, 60)}.\n${pathText(result.path)}`, result);
        }
    );

    defineTool(
        server,
        ctx,
        'update_topic',
        {
            title: 'Move a topic along its path',
            description:
                'Change one topic on its path: status (in_progress when the user starts it, done when learned, skipped, or back to planned), its next step (null clears it), ' +
                'its place (after), or a planned topic’s title.',
            input: {
                topicId: zId('topic').describe('The topic id (get_path shows them).'),
                status: z.enum(['planned', 'in_progress', 'done', 'skipped']).optional(),
                nextStep: z.string().max(300).nullable().optional().describe('What to do next on it, one line.'),
                after: zId('topic').nullable().optional().describe('Move it after this topic; null puts it first.'),
                title: z.string().trim().min(1).max(200).optional().describe('A planned topic’s new title.'),
            },
            annotations: CHANGES,
        },
        async ({ topicId, status, nextStep, after, title }) => {
            if (status === undefined && nextStep === undefined && after === undefined && title === undefined) throw new ToolError('Send status, nextStep, after or title.');
            const body = {
                ...(status !== undefined ? { status } : {}),
                ...(nextStep !== undefined ? { nextStep } : {}),
                ...(after !== undefined ? { after } : {}),
                ...(title !== undefined ? { title } : {}),
            };
            const { topic, path, ...answer } = await orNotFound(
                api.patch<{ topic: PathTopic; path: Path }>(`/api/topics/${topicId}/path`, body),
                `No topic with id ${topicId} (get_path shows them).`
            );
            return withUndo(`${topicLine(topic)}\n${pathText(path)}`, answer);
        }
    );

    // TOOL_ACCESS_PLAN §12.4: a topic off its path. A planned one holding nothing goes at once (Undo); one with a doc,
    // reviews, notes or sessions only asks: their tap on Home.
    defineTool(
        server,
        ctx,
        'remove_topic',
        {
            title: 'Take a topic off its path',
            description:
                'Take a topic off its subject’s path (get_path shows ids). A planned topic holding nothing goes at once (Undo on Home); one with a lesson doc, reviews, notes or sessions only asks: they tap "Do it" on Home (its doc stays). To keep its place but not study it: update_topic status skipped.',
            input: { topicId: zId('topic'), reason: z.string().trim().max(200).optional().describe('Shown on their card when it asks.') },
            annotations: CHANGES,
        },
        async ({ topicId, reason }) => {
            const r = await api.post<{ id: string; title: string; removed: boolean; asked: boolean; text?: string; editId?: string }>(`/api/agent/topics/${encodeURIComponent(topicId)}/remove`, reason ? { reason } : {});
            if (r.asked) return `Asked: ${r.text}. Nothing changes until they tap "Do it" on Home (Suggested).`;
            return withUndo(`Took ${quote(r.title, 80)} off its path · id ${r.id}.`, r);
        }
    );
}
