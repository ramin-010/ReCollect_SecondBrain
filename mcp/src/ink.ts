// NOTEBOOK_CANVAS_PLAN: where the backend paints notebook ink (ToolContext.notebookInk), a diagram is a hand drawing by
// default (the owner, 12-29: "always use it by default unless asked specifically for any other tool"). Everything a model
// reads about diagrams takes its words from here then; elsewhere (production today) the board and Mermaid words stay.
import type { ToolCard } from './card.js';

/** Is ink on for a server made with these options? KAAGA_NOTEBOOK_INK=1 turns it on for a process (dev's backend/.env too). */
export const inkOnFor = (option?: boolean): boolean => option ?? process.env['KAAGA_NOTEBOOK_INK'] === '1';

export const DRAW_FIRST =
    'Diagrams are hand drawings by default, every kind (architecture, flow, sequence, data): write the doc’s text without a diagram fence, get_outline for the block ids, then add_canvas with drawing.ops and afterBlockId for each. ' +
    'A ```canvas board or a ```mermaid diagram only when the user asks for one by name.';

/** How to draw one that reads well (create_doc guide: true). Sizes measured on rendered drawings. */
export const DRAW_GUIDE = [
    'A drawing: a sheet about 900 wide, y downwards, one idea, 4 to 12 boxes. Plan the places first, then send every stroke in one call.',
    '    {type:"path",id:"b1",group:"web",color:"blue",d:"M10 0 H170 Q180 0 180 10 V60 Q180 70 170 70 H10 Q0 70 0 60 V10 Q0 0 10 0 Z",x:0,y:80}  (a box, 180×70, at 0,80)',
    '    {type:"text",id:"t1",group:"web",text:"Web app",x:10,y:102,width:160,align:"middle",px:19}  (its label: same x + 10, width − 20)',
    '    {type:"path",id:"a1",color:"green",arrow:12,d:"M188 115 H292"}  (an arrow to a box at x 300: 8 px of air at both ends)',
    '    {type:"text",id:"l1",text:"HTTPS",x:190,y:88,width:100,align:"middle",px:15,color:"grey"}  (its label, above the line)',
    '  A letter is about 0.6 × px wide and a line 1.35 × px high: break long labels with \\n so that none wraps. Leave 100 between boxes that a labelled arrow joins, 60 otherwise. Lines never cross words or boxes.',
    '  A database is a cylinder, a person a circle over a curve, a queue a box with two bars: draw the thing, not only boxes. A sequence is a column per part, with arrows going down in time.',
    '  Title px 28, headings 22, labels 19, captions 15. Then preview_diagram theme "dark": look for words on lines, wraps and overlaps, and fix them once with update_canvas.',
].join('\n');

export const INK_CARD = {
    not: 'a board or a Mermaid diagram, unless they ask for one by name (diagram; a ```mermaid fence with append_to_doc).',
    example: {
        docId: 'doccache',
        drawing: {
            ops: [
                { type: 'path', id: 'b1', group: 'web', color: 'blue', d: 'M0 0 H160 V60 H0 Z' },
                { type: 'text', id: 't1', group: 'web', text: 'Web', x: 10, y: 17, width: 140, align: 'middle', px: 19 },
                { type: 'path', id: 'a1', color: 'green', arrow: 12, d: 'M168 30 H252' },
            ],
        },
    },
} satisfies Pick<ToolCard, 'not' | 'example'>;

/** The write_lesson playbook's two steps about diagrams. */
export function inkSteps(id: string, steps: string): string {
    if (id !== 'write_lesson') return steps;
    return steps
        .replace('a diagram where structure helps (```mermaid, or a ```canvas board), ', '')
        .replace(/4\. A board: .*$/m, `4. A drawing where structure helps. ${DRAW_FIRST} preview_diagram shows it, update_canvas fixes it in place.`);
}
