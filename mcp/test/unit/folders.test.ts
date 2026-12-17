// DOC_FOLDERS_PLAN §5 (stage 3): folders of docs through the tools. get_doc_tree without a doc groups the top-level
// docs by folder (an older server's flat answer prints as before: pages.test.ts); read_doc names the folder above
// Inside; search_docs prints the path the server leads with the folder; create_doc and move_doc take a folder's id as
// parentId; create_folder, rename_folder and delete_folder send their calls, answer in one line and end with the Undo
// line; they are unlisted but reachable.
import { afterEach, describe, expect, it } from 'vitest';
import { undoLine } from '../../src/format.js';
import { connect, ok, type Harness } from './harness.js';

let h: Harness | undefined;
afterEach(async () => {
    await h?.close();
    h = undefined;
});

const ZONE = { 'GET /api/learning/settings': ok({ timezone: 'Asia/Kolkata' }) };
const DAY = '2026-12-18T06:00:00.000Z';
const ALGO = { id: 'f1', name: 'AlgoMaster' };
const node = (id: string, title: string, folder: { id: string; name: string } | null, extra: Record<string, unknown> = {}) => ({
    id,
    parentId: null,
    depth: 0,
    title,
    pages: 0,
    chars: 10,
    updatedAt: DAY,
    lesson: false,
    folder,
    ...extra,
});
const undoOf = (editId: string) => undoLine(editId);

describe('folders of docs, through the tools', () => {
    it('get_doc_tree without a doc: each folder (A to Z) with its docs one step in, an empty one says so, then the docs outside them', async () => {
        h = await connect({
            'GET /api/agent/docs/tree': ok({
                root: null,
                nodes: [node('d1', 'Scalability', ALGO, { pages: 2 }), node('d2', 'Garden plan', null), node('d3', 'CAP theorem', ALGO, { lesson: true })],
                left: [],
                folders: [
                    { ...ALGO, docs: 2 },
                    { id: 'f2', name: 'Empty shelf', docs: 0 },
                ],
            }),
            ...ZONE,
        });
        expect((await h.call('get_doc_tree', {})).text.split('\n')).toEqual([
            '2 folders and 1 doc outside them, most recently updated first (with a docId, the pages inside one):',
            '▸ Folder "AlgoMaster" · id f1 · 2 docs',
            '  - "Scalability" · id d1 · 10 characters · updated 2026-12-18 · 2 pages inside',
            '  - "CAP theorem" · id d3 · 10 characters · updated 2026-12-18 · lesson',
            '▸ Folder "Empty shelf" · id f2 · empty',
            '- "Garden plan" · id d2 · 10 characters · updated 2026-12-18',
        ]);
    });

    it('get_doc_tree: one folder and no docs yet still lists it', async () => {
        h = await connect({ 'GET /api/agent/docs/tree': ok({ root: null, nodes: [], left: [], folders: [{ ...ALGO, docs: 0 }] }), ...ZONE });
        expect((await h.call('get_doc_tree', {})).text).toBe(
            '1 folder and 0 docs outside it, most recently updated first (with a docId, the pages inside one):\n▸ Folder "AlgoMaster" · id f1 · empty'
        );
    });

    it('read_doc names the folder above Inside; search_docs prints the path the server leads with the folder', async () => {
        h = await connect({
            'GET /api/agent/docs/p1': ok({ id: 'p1', title: 'Partitions', markdown: 'Text.', subject: null, topicId: null, updatedAt: DAY, canEdit: true, path: [{ id: 'd3', title: 'CAP theorem' }], pages: [], lesson: null, folder: ALGO }),
            'GET /api/agent/docs': ok([{ id: 'p1', title: 'Partitions', subject: null, updatedAt: DAY, snippet: '', path: ['AlgoMaster', 'CAP theorem'], folder: ALGO }]),
            ...ZONE,
        });
        expect((await h.call('read_doc', { docId: 'p1' })).text).toContain('\nFolder: "AlgoMaster" (f1)\nInside: "CAP theorem" (d3)\n');
        expect((await h.call('search_docs', { query: 'partitions' })).text).toContain('- "Partitions" (in AlgoMaster › CAP theorem) · no subject');
    });

    it('create_doc with a folder id as parentId says the folder; move_doc into a folder and out of it', async () => {
        h = await connect({
            'POST /api/agent/docs': ok({ id: 'd9', title: 'Consistency', subject: null, topicId: null, nextRevision: null, editId: 'e1', folder: ALGO }, 201),
            'PATCH /api/agent/docs/d2': [
                ok({ id: 'd2', title: 'Garden plan', subject: null, topicId: null, changes: ['moved it into folder "AlgoMaster"'], editId: 'e2', parent: null, folder: ALGO }),
                ok({ id: 'd2', title: 'Garden plan', subject: null, topicId: null, changes: ['moved it to the top level, out of folder "AlgoMaster"'], editId: 'e3', parent: null, folder: null }),
            ],
        });
        const made = await h.call('create_doc', { title: 'Consistency', markdown: 'Every read sees the last write.', parentId: 'f1' });
        expect(h.requests[0]!.body).toMatchObject({ title: 'Consistency', parentId: 'f1' });
        expect(made.text).toBe(`Created doc "Consistency" in folder "AlgoMaster" · id d9.\n${undoOf('e1')}`);
        expect((await h.call('move_doc', { docId: 'd2', parentId: 'f1' })).text).toBe(`Moved "Garden plan" into folder "AlgoMaster" · id d2.\n${undoOf('e2')}`);
        expect(h.requests[1]!.body).toEqual({ parentId: 'f1' });
        expect((await h.call('move_doc', { docId: 'd2', parentId: 'top' })).text).toBe(`Moved "Garden plan" to the top level, out of folder "AlgoMaster" · id d2.\n${undoOf('e3')}`);
        expect(h.requests[2]!.body).toEqual({ parentId: null });
    });

    it('create_folder sends the name and the docs, says how many went in and which were left out', async () => {
        h = await connect({
            'POST /api/agent/doc-folders': [ok({ ...ALGO, docs: 2, skipped: ['p7'], editId: 'e1' }, 201), ok({ id: 'f2', name: 'Empty shelf', docs: 0, editId: 'e2' }, 201)],
        });
        const made = await h.call('create_folder', { name: 'AlgoMaster', docIds: ['d1', 'd3', 'p7'] });
        expect(h.requests[0]).toMatchObject({ method: 'POST', path: '/api/agent/doc-folders', body: { name: 'AlgoMaster', docIds: ['d1', 'd3', 'p7'] } });
        expect(made.text).toBe(
            `Made the folder "AlgoMaster" · id f1 (2 docs put in it). Not put in, as they are not their own top-level docs: p7 (move_doc with the folder's id lifts a page out into it).\n${undoOf('e1')}`
        );
        expect((await h.call('create_folder', { name: 'Empty shelf' })).text).toBe(`Made the folder "Empty shelf" · id f2.\n${undoOf('e2')}`);
        expect(h.requests[1]!.body).toEqual({ name: 'Empty shelf' });
    });

    it('rename_folder says the old and the new name, or that it had that name; delete_folder says where its docs are', async () => {
        h = await connect({
            'PATCH /api/agent/doc-folders/f1': [ok({ id: 'f1', name: 'Reading', before: 'AlgoMaster', docs: 2, editId: 'e1' }), ok({ id: 'f1', name: 'Reading', before: 'Reading', docs: 2, editId: null })],
            'POST /api/agent/doc-folders/f1/delete': ok({ id: 'f1', name: 'Reading', docs: 7, editId: 'e2' }),
            'POST /api/agent/doc-folders/f2/delete': ok({ id: 'f2', name: 'One', docs: 1, editId: 'e3' }),
            'POST /api/agent/doc-folders/f3/delete': ok({ id: 'f3', name: 'Nothing', docs: 0, editId: 'e4' }),
        });
        expect((await h.call('rename_folder', { folderId: 'f1', name: 'Reading' })).text).toBe(`Folder "AlgoMaster" is now "Reading" · id f1.\n${undoOf('e1')}`);
        expect(h.requests[0]).toMatchObject({ method: 'PATCH', body: { name: 'Reading' } });
        expect((await h.call('rename_folder', { folderId: 'f1', name: 'Reading' })).text).toBe('The folder "Reading" has that name already · id f1.');
        expect((await h.call('delete_folder', { folderId: 'f1' })).text).toBe(`Deleted the folder "Reading"; its 7 docs are at the top level again.\n${undoOf('e2')}`);
        expect((await h.call('delete_folder', { folderId: 'f2' })).text).toContain('Deleted the folder "One"; its 1 doc is at the top level again.');
        expect((await h.call('delete_folder', { folderId: 'f3' })).text).toContain('Deleted the folder "Nothing" (it was empty).');
    });

    it('the folder tools are not listed on the web and code doors, and run there through use_tool', async () => {
        h = await connect({ 'POST /api/agent/doc-folders': ok({ ...ALGO, docs: 0, editId: 'e1' }, 201) }, { set: 'web' });
        const listed = (await h.client.listTools()).tools.map((t) => t.name);
        expect(listed.filter((n) => n.endsWith('_folder'))).toEqual([]);
        expect((await h.call('use_tool', { name: 'create_folder', args: { name: 'AlgoMaster' } })).text).toContain('Made the folder "AlgoMaster" · id f1.');
        await h.close();
        h = await connect({});
        expect((await h.client.listTools()).tools.map((t) => t.name).filter((n) => n.endsWith('_folder') && n !== 'set_folder')).toEqual([]);
    });
});
