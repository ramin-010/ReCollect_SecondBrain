# Kaaga Docs · Handwritten notebooks and free drawing

**17 December 2026 · Existing Docs trial on dev**

### Agent drawings in Docs, 17 December

The local MCP server uses the existing canvas tools. Use `add_canvas` with `drawing.ops` for a new drawing, optionally after a block. Use `preview_diagram` to see the PNG, shape ids, group membership, labels and revision. Use `update_canvas` with that revision and a batch of operations. The agent can add editable strokes and labels, move a group, change text and remove a shape. A classic board requires explicit `convert: true`. The original graph stays in its maps as a fallback. The current picture and editable scene live in the drawing map. The Markdown fence remains the fallback, and `read_doc` identifies these ids in the header.

Rendering runs in a short-lived local Chromium process using the same built studio as Docs. Only validated drawing operations and a copy of the current scene go to the renderer. Permissions, locks and revision are checked before and after rendering. A successful write is one live change with its own entry on Home → From your agent. A stale revision requires a fresh preview. This is a whole-scene save. Concurrent stroke merging and deployed rendering are outside the dev trial.

To reproduce, build `recollect/notebook-lab` and `mcp`, restart the local backend, then run `node_modules/.bin/ts-node.cmd --transpile-only scripts/notebook-mcp-qa.ts` from backend. It uses a disposable QA note and revokes its local credential at the end. From recollect, run `node tests/shots/docs-notebook.mjs` for the browser checks.

### Dark ink and the drawing rules in MCP, 17 December (finished by Claude Code after Codex ran out of usage)

His ask: drawing colours that look good and approachable on the dark theme (the light theme ignored for now, he rarely uses it), his drawings recoloured, and the rules in the MCP tools so agents follow them.

- **The dark ink** (`notebook-lab/studio.jsx`): each of tldraw's 13 colour keys has a soft dark-mode ink, the same in the picker, on shapes and in the PNGs: black is warm white `#F2EFE7`, grey `#B2BEC9`, blue `#96C6F3`, green `#80D3BD`, orange `#F1C389`, violet `#BBAAE3`, red `#EF9991`, light-blue `#A3DCEB`, light-green `#B5DB98`, light-violet `#DDB0E6`, light-red `#F2B3C2`, yellow `#EBDB8E`, white `#FBFAF6`. Fills are tinted from the ink. The semi fill and the studio's canvas take the dark page colour `#191919` (tldraw's `#010403` left black holes in the drawings). Light mode keeps tldraw's own colours.
- **The rule agents get:** black for the title, labels and key lines; grey for captions, notes and dividers; blue for section headings, icons and drawings; green for arrows and flow; orange only for step numbers and one or two highlights; violet and red rarely. One role keeps one colour in every section (never a colour per section); no heavy fills. Check with `preview_diagram` theme "dark".
- **His doc's three drawings** (parking lot, YouTube, human body) recoloured with `update_canvas` recolor operations (Codex's role plan, checked against the live shapes first: 125, 224 and 74 recolours, no unknown ids), each one change with Undo on Home → From your agent: `cmxrvri7l000ra8xbjx7hcbfh`, `cmxrvuep3000ya8xbp4nf5fl0`, `cmxrvuzeu0011a8xbagfmvfo9`. Screens 990-993. The two picture copies of the parking drawing above it (image blocks left by the old drag bug) still show the old colours: removing them is his call.
- **MCP lists ink only where the backend paints it:** `ServerOptions.notebookInk` (a dev script's catalogue passes it; `KAAGA_NOTEBOOK_INK=1` for a local stdio server). There the classic descriptions get the ink text and parameters appended. Every other listing (production, the web door, Ask Kaaga, kaaga-setup on a PC) is byte-identical to before (the code, web and all doors: 136,445 characters, compared with HEAD), and the cards are as before. Why: the first version listed `drawing.ops` everywhere (production answers it with 503, and `npm publish` packs `dist`) and shortened three listed descriptions, which took find_tools' held first-place rate to 79.3% (the gate is 80%).
- **Checked:** the lab build and its render checks; mcp docs, catalogue and find tests; `backend/scripts/notebook-mcp-qa.ts` on QA (add, grouped move, relabel, recolour, a stale revision refused, Undo exact, a classic board converted and its Undo).
- **Known:** the MCP client gives up after 60 s and a large drawing can take longer to paint: the YouTube recolour finished on the server after the client timed out (the revision guard stops a second one). Re-lettering a large drawing into the doc's font takes about 12 s.

### Diagram stability

BlockNote wrapper layout and accessibility attributes can trigger a full ProseMirror reparse. Keep BlockNote's block container and DOM spec. Ignore attribute mutations on the structural wrappers and continue processing selections, child lists and content changes. Supply Read and Edit mode to the surviving block views through React context. The browser regression test checks the wrapper, block, Mermaid SVG and React Flow viewport across eight attribute changes and checks the notebook preview separately. A mixed QA document with three large sketches, Mermaid and a board also stayed mounted and in place over 60 samples in 15 seconds.

### Existing Docs trial

Keep Docs in its current style by default. Notebook offers Shantell, Patrick Hand, Kalam and Typed. Keep the original title, theme backgrounds, type scale, weights and spacing. Shantell is the initial handwriting choice. Respect previously saved choices. Store appearance only as a browser preference. No automatic conversion or rewriting of existing notes.

Open a separate studio on Draw or /draw. Done inserts a standard canvas block with a fresh ID, a fallback label for older readers and a versioned drawing snapshot under `canvas:<id>:drawing`. Keep the editable scene and both previews together. Copy that map wherever the backend already copies the named canvas maps. Use the saved previews directly when the font matches or the drawing has no editable labels. When the selected family differs, generate local previews for nearby drawings through one temporary studio, preserving the original display dimensions and source scene. Existing drawings without a font tag use the original Shantell lettering. Ignore the monospace tool and fixed images. Destroy the studio when the queue drains. Use the lab's stable preview across editor rebuilds. Read mode, viewers and locked drawings allow expansion only. Guard edits against a changed snapshot, and fork a duplicated drawing on edit. Keep unfinished work local. This trial uses whole-scene saves and does not provide concurrent stroke merging.

For existing boards and Mermaid diagrams, offer a separate annotated copy with a fixed image underneath editable pen marks. Leave the source in place. Verify in a dev QA document with text, real sync, a fresh browser session, both themes, read mode, locks and existing diagrams. No production rollout, personal handwriting upload or live AI calls in this trial.

### Reading position and typography verification

The document owns a single position restore after sync. Wheel, touch, pointer, keyboard or scroll activity cancels it. Keep navigation, the outline and title sizing independent of font loading. On a phone only move a caret that the editing bar actually covers. Run `node tests/shots/docs-reading.mjs` in recollect against local QA for scrolling, switching writing styles, both themes, saved position and early user input.

### Diagram stability regression, 17 December

The browser marked new divs with `bis_skin_checked` once a second. ProseMirror interpreted those attributes inside toggle lists as changes, replaced the affected range, and exposed new divs to the next scan. Replacing the range can clear a board selection, repaint Mermaid and briefly shrink the document. Ignore those markers and presentational attributes on editor wrappers. Keep text, marks, links, child changes and selection under editor control. Reserve preview space on the block while its portal moves. Disable native dragging on preview images so dragging a preview cannot insert a PNG into the note.

Run `node tests/shots/docs-jump.mjs` on local QA. Two toggle lists surround a board, Mermaid, three notebook drawings and two ordinary image blocks. Reapply the marker only to fresh divs. Check that both selections persist separately, the same media elements stay mounted, and the page keeps its height and position during a simulated preview gap. Repeat scrolling in Edit and Read. Refresh the outline on structural, heading and citation changes, and follow the active section when content resizes.

### Verified in the dev app, 17 December

Open [Docs](http://localhost:3005/docs), choose a note, then choose Appearance → Notebook. The page setting is scoped to the account and document in that browser. Writing, width and size are reader preferences. Draw is the pen beside Read, inside Appearance on narrow screens, or `/draw`. Draw on a copy is available on existing unlocked boards and Mermaid diagrams. Cancel leaves the document alone. Done stores editable strokes and previews together. An imported diagram stays a locked background in the new copy. The opposite theme uses a contrast-adjusted version. The original stays editable in its original format.

- The local studio requires the separate build in `recollect/notebook-lab/README.md`. The development-only gate applies to the studio and style controls. Existing drawing previews and the read-only viewer work without loading the SDK. The Markdown and old-client fallback is a labelled canvas. New drawings do not yet have a lossless Markdown export.
- Browser QA in `recollect/tests/shots/docs-notebook.mjs` covers the toolbar, slash command, both kinds of copy, locked and reading views, editing after opening in a fresh browser session, mobile and dark mode, preserved source, and stable previews. Screens 983–988. Backend tests cover selective drawing copy in the canvas suite. No production migration.
- Whole-snapshot revision checks catch changes already visible in this browser. Two people finishing at exactly the same time or offline can still race. Avoid editing the same drawing in parallel during the trial. Live agent editing, physical stylus testing and deployment remain open.

### Separate local lab

- [Notebook lab](http://localhost:3005/lab/notebook) in the dev app. Setup and offline examples are in `recollect/notebook-lab/README.md`. The route is separate from saved Docs. No schema changes to existing documents, shared storage, migrations or deployment.
- Editable BlockNote paragraphs with Patrick Hand, Kalam and standard type on plain light or dark paper. Click a compact drawing to open tldraw, or use Draw to add a blank drawing after the current block. Done generates a transparent preview for both themes. Text and sketches stay in the current browser, scoped by account. Use one tab.
- The two examples are the backpack decision and video transcoding. They demonstrate adding a best-pair annotation or a retry queue as a single undoable edit. These are deterministic scripts.
- The design below describes the broader target. Remaining evaluation includes a long reading session, physical stylus input, larger boards, diagrams on existing pages, user preference and licensing review before release.

The first thing to prove is that you can follow an explanation, draw on it and ask an agent to extend it without losing your work. The drawing should look like it belongs between the sentences. A page should still work when the reader chooses ordinary type.

## 1. The first page to build

Use a QA lesson based on the YouTube system design section in the screenshot. The screenshot shows a large diagram at 24% zoom inside a separate grey panel. It cannot tell us whether that block came from Mermaid or Canvas. Test both. Do not modify the original lesson.

**What the reader sees**

> **How does a video become playable?**
>
> The original upload is usually too large to send to every viewer.
>
> *A small drawing on the paper shows a phone sending one file into storage. A curved arrow leads to a worker splitting the file into three strips labelled 360p, 720p and 1080p. A blue brace joins the strips. The note beside it reads “same video, different bitrates”.*
>
> The player chooses a version as your connection changes.
>
> *A second drawing shows a nearby cache serving the player. A dotted detour reaches storage on a miss. The explanation below asks which trip disappears on a hit.*

The agent draws an actual file, strips, bracket and detour. A reader circles the worker in red and writes “what if this fails?” with the pen. The reader then asks the agent to add a retry queue. The worker remains where the reader put it. Its circle and note survive. A single Undo removes the agent's addition. This is the first demo to judge.

**A second test deliberately avoids architecture.** For 0/1 knapsack, show a small table and highlight the two cells used in one decision. With capacity 5 and items (weight 2, value 3) and (weight 3, value 4), the second row compares skipping for 3 with taking for 4 + 3 = 7. Both arrows come from the previous row. Circle the winning value and write “use each item once”. The table, digits, arrows, circle and note remain separately editable. Also test a purely freehand sketch with zero boxes and a labelled anatomy illustration built from curves. Avoid assuming every visual is a graph.

## 2. What changes on the page

| Area | Proposed behaviour |
| --- | --- |
| Appearance | Add **Notebook** beside the current document styling. Preview the change on the open page. Keep existing docs visually unchanged until selected. Let someone use notebook paper with standard type, or handwriting on plain paper. |
| Paper | Plain warm ivory or dark graphite, with optional subtle paper texture. No dotted background or canvas grid on the page or drawing. Continue the paper through illustrations. Test faint ruled paper only if requested. |
| Writing | Try Kalam and Patrick Hand for prose and Caveat for short notes. Compare with Handlee, Comic Neue and the current sans on the same paragraph. Start around 19–21 px with 1.5–1.65 line height, then measure by eye and actual rendered size. Choose one body hand and one optional accent. Avoid simulated random rotation. |
| Technical content | Keep code, identifiers, equations and dense numeric grids precise. Test 0/O, 1/l/I, capacity indices, arrows, braces and mixed scripts. Fall back per missing glyph. Keep text selectable, searchable, editable and available to screen readers, Ask and revision tools. |
| Diagrams at rest | Transparent surface, tight bounds including arrow tips and notes, no permanent toolbar, separate panel or resize handle. Reveal Draw, Expand and More on hover or keyboard focus. Provide an always-reachable touch action. Include a plain-language caption and a text alternative. |
| Ink | Start with one dark or light pen, blue for movement, amber marker for emphasis and red for exceptions. Pair colour with labels or line styles. Keep a clean rendering option. Theme switches never rewrite a mark. |
| Preferences | Start with the existing browser appearance settings scoped per user, with optional per-doc overrides. Preserve old settings and provide Reset. Keep authored geometry, object styles, captions and view membership shared. A reader changing type cannot move another person's diagram. |

One continuous page is a visual goal. Keep flowing text for prose and bounded drawing coordinates for illustrations. A drawing can be as small as a single arrow between paragraphs. **Later**, underlines and margin notes can attach to selected words using stable text positions. A full-page layer of fixed pixels would drift when the font, width or previous paragraph changed. Save arbitrary pen marks in drawing regions first.

### Keep the compact preview and fullscreen

Fit the complete drawing into a bounded inline area, even when the result is 24% zoom. Keep Expand accessible on desktop, touch and keyboard. Fullscreen supports zoom, pan, fit and a return to the same place in the note. Keep page scrolling natural. Test a very large diagram without increasing document height or clipping its edges. No minimum inline label size, automatic splitting or forced detail views. A lesson can use several illustrations when that helps explain the subject.

## 3. Tool decision

**First choice for a prototype — tldraw.** The owner tried it and preferred its drawing experience. Evaluate the SDK independently of the current board. Preserve old canvases and Mermaid so existing documents keep working. Spend no time building a new drawing engine on React Flow unless the ready-made options fail the drawing or licensing tests.

| Option | What it gives us | Work still needed |
| --- | --- | --- |
| [React Flow ViewportPortal](https://reactflow.dev/api-reference/components/viewport-portal), [perfect-freehand](https://github.com/steveruizok/perfect-freehand) and [Rough.js](https://roughjs.com/) | The portal shares board coordinates. The two MIT drawing libraries provide pressure-aware stroke outlines and hand-drawn SVG or canvas geometry. Reuse current graph layout, board IDs and agent edits. | Build hit testing, lasso, transforms, brush presets, erasing, ordering and export parity. Verify mixed selection and stacking with HTML nodes in the first prototype. |
| [Excalidraw](https://github.com/excalidraw/excalidraw) | MIT editor with mature drawing tools and editable scenes. Best shortcut for a full standalone whiteboard experience. | Its [embedded package leaves collaboration to the host](https://plus.excalidraw.com/docs/sdk/excalidraw/faq). Its [programmatic skeleton API](https://plus.excalidraw.com/docs/sdk/excalidraw/api/excalidraw-element-skeleton) is beta and regenerates IDs by default. Prove stable bindings, theme, font, selective Undo and server rendering before committing. |
| [Mermaid sketch styling](https://mermaid.js.org/config/schema-docs/config-properties-handdrawnseed.html) | Retain source editing for sequence diagrams and other structured notation. Test a fixed seed and transparent rendering on supported types. | A renderer cannot turn source text into arbitrary editable brushwork. Offer a separate annotated copy where conversion is supported. Preserve the source. |
| [tldraw drawing tools](https://tldraw.dev/sdk-features/draw-shape) and [agent starter kit](https://tldraw.dev/starter-kits/agent) | Pressure-sensitive strokes, custom objects, agent pen actions and screenshot plus object context. Test this first. | The example executes actions in the browser. Kaaga also needs a closed-browser MCP path. Prove edits, export and server preview with the editor closed before adopting the SDK. |

### Licence decision for Kaaga

- Use the [default development licence](https://github.com/tldraw/tldraw/blob/main/LICENSE.md) for private local development and internal QA. Keep the prototype out of public builds. No reason to start a trial during development.
- The owner confirmed hobby licence approval on 17 December 2026. Keep the key out of Git and the development lab. Before release verify the intended host, project eligibility, term and branding requirements for both the editor and exported previews. Retain the SDK branding.
- For a time-limited production evaluation, [a free 100-day trial](https://tldraw.dev/get-a-license/trial) starts on issuance. [The terms](https://tldraw.dev/community/license) allow one per commercial unit. Keep it for when deployment is ready. Check [commercial pricing](https://tldraw.dev/pricing) before commercial use. SDK licensing does not cover model calls.
- Keep a lossless versioned scene and a safe static preview made while licensed. Test viewing and downloading saved work when the SDK is absent. Before a deployment decide how to handle expiry and migration. A static preview preserves viewing only. Never promise editable conversion without demonstrating it.

No need to reverse engineer a proprietary tool. Recheck licences for exact packages, fonts, assets and dependencies before adoption. Pin eligible versions under the project rule. Self-host fonts and keep licence notices. Google Fonts lists [Kalam](https://github.com/google/fonts/tree/main/ofl/kalam), [Patrick Hand](https://github.com/google/fonts/tree/main/ofl/patrickhand) and [Caveat](https://github.com/google/fonts/tree/main/ofl/caveat) under the OFL. Compare them on full notes before choosing.

**Decision test.** Start from a blank page and draw a backpack, a folded strap, items, a loose circle and a note. Ask an agent to add an item without disturbing the strap. Compare tldraw with Excalidraw on this task if a second option is needed. Judge stroke feel, selection, mixed edits, export, latency and the visual transition from prose to drawing. Avoid a box-and-arrow demo. Commit to one engine for new drawings only after the interaction and production licensing decisions.

## 4. Drawing interactions

1. Type `/draw`, choose Draw on an existing editable canvas or select a paragraph and ask Kaaga to illustrate it below. Start drawing immediately on a blank area. New drawings can use an independent sketch block and scene ID. Keep `/canvas` and Mermaid working.
2. A compact tool strip appears while drawing. First tools are select, pen, brush, highlighter, eraser, text, curved arrow, shape, Undo and Redo. Expose colour and width for the selected tool. Drag freely, with optional straightening or snapping. Hold Space to pan. Escape returns to the document.
3. Support mouse, stylus pressure where available and a predictable mouse fallback. While a pen is active ignore incidental touch. Two fingers navigate. Finger drawing is explicit. Cancelled pointers and lost focus end the gesture safely. Test on actual hardware before claiming palm rejection.
4. Lasso mixed objects, move, resize, rotate supported objects, group, duplicate, reorder and lock. Keep labels upright by default. Start with whole-stroke erasing, then split strokes for partial erasing. Default to free placement. A circle can be attached to an object by choice. An attached mark follows a move. Unattached marks stay on the paper.
5. Fit the sheet around authored content on exit. Preserve deliberate whitespace and manual size. Reading, selection, drawing and page scrolling must have distinct pointer ownership. Viewers and locked boards allow navigation only. Read mode requires an explicit return to editing before writing.

## 5. How agents draw

Give agents both **meaning** and **geometry**. The current graph shorthand remains the fast path. Add shapes beyond nodes, pressure strokes, smooth paths, outlines, braces, labels, fills, icons drawn from editable paths and explicit coordinates. An agent can draw a custom backpack, a pipeline or a curved organ outline. It can also ask for a bracket around two cells without listing every point.

- **Common instructions** use named objects and relationships such as “circle worker”, “draw a curved arrow from this cell to that one” or “put three video strips next to the encoder”. Kaaga computes geometry and positions. Provide small reusable drawing recipes for arrays, tables, queues, stacks, trees and service flows. Expand them into editable primitives with stable IDs.
- **Custom art** accepts a bounded list of move, line, quadratic and cubic curve commands, closed shapes and optional sampled pen points. No arbitrary SVG markup, scripts, HTML, remote assets or executable expressions. Keep precision available without asking a model to mimic thousands of hand motions.
- **Review** returns a preview at the actual reading width and a larger inspection view, plus object IDs, clipping, overlaps and unresolved targets. Agents with image input can review and repair the result. Text-only agents get a geometry report. Limit retries and return a draft on failure. An agent should never report a visual check it cannot perform.
- **Edits** preserve human strokes, locked objects and manual positions by default. Explicitly distinguish moving a group, adding a nearby element and re-laying out a whole region. Preview destructive changes and require confirmation. Keep an agent's accepted patch independently undoable.

### Proposed contract for the native option

Keep `add_canvas`, `update_canvas` and `preview_diagram` compatible. Add a versioned drawing payload to the underlying service. Expose it through a discoverable MCP tool if the existing tool descriptions exceed the catalogue budget. Reuse the same service in Ask Kaaga. Example patch against two existing objects follows.

```json
{
  "version": 1,
  "canvasId": "cv_example",
  "requestId": "retry-01",
  "baseRevision": "r42",
  "operations": [
    {"op":"place","id":"retry","kind":"queue","label":"Retry","below":"worker"},
    {"op":"arrow","id":"failed","from":"worker","to":"retry","curve":"right","label":"failed"},
    {"op":"brace","id":"outputs","targets":["low","high"],"side":"right","note":"same video"}
  ]
}
```

Resolve symbolic references against the current board and prior operations. Validate bounds, ownership, IDs and object versions. Return an explicit conflict with current IDs if a referenced object changed. Repeated request IDs with the same payload replay the result. Reusing an ID with different input fails. Recheck permissions, locks and affected versions at commit. Use a single live-doc transaction plus durable request bookkeeping. If the server crashes between the two, reconcile from the recorded operation ID before retrying. Never partially apply a bad batch.

**What code can guarantee** includes valid references, no accidental duplicate retries, stable geometry, preservation of protected edits, preservation of authored font sizes and deterministic export. **What needs judgement** includes whether a drawing teaches the idea, whether the arrows mean the right thing and whether an illustration is accurate. For example, check the DP recurrence against a known result. Have a person review an anatomy drawing before relying on it. A neat drawing can still be wrong.

## 6. Integration map and data safety

**Primary tldraw design.** Keep BlockNote for prose. Use a new sketch block with a stable ID, caption, display height and preview reference. Save the versioned drawing separately from personal viewport and tool state. Mount the SDK on demand in Draw or fullscreen. Keep the page lightweight at rest. Test a single authoritative scene store with version-checked patches under doc permissions. Prove multi-user sync and Undo before deciding whether the store uses Yjs or a separate backend. Avoid two competing live stores. For agents, validate the same drawing operations against a saved scene on the server and return a preview even without a live browser. If the chosen SDK needs a browser for export, test an isolated renderer with bounded resources on QA. Keep this decision open until measured.

**Fallback integration map.** The React Flow changes and Yjs map details below apply only if we choose to extend the existing editor. The safety and recovery tests apply to every engine.

The current baseline is app `4f0ba88`, backend `cab3ed9`, root `8e8fd08`. Read [Canvas block spec](CANVAS_BLOCK_SPEC.md), [agent diagrams](AGENT_DIAGRAMS_PLAN.md) and [Docs editor](DOCS_EDITOR_V2_PLAN.md) with this proposal. The earlier plans explicitly deferred freehand work.

| Current code | Proposed change |
| --- | --- |
| `recollect/components/docs/page/DocReader.tsx`, `doc-reader.css`, `DocPage.tsx`, `components/docs/v2/LabEditor.tsx` | Add notebook preferences, paper and font tokens, Draw command and selection action. Keep the active editor mounted. Recheck Read → Edit → Undo. |
| `recollect/lib/blocks/canvas/View.tsx`, `components/docs/editor/canvas/CanvasBoard.tsx`, `CanvasBars.tsx`, `useCanvasBoard.ts` | Reuse inline and full-screen paths. Extend fit, selection, pointer handling, drag previews and Undo. Render quiet previews for inactive drawings. |
| `recollect/lib/editor/canvasBoard.ts` and `backend/src/services/docs/canvas.ts` | Keep node and edge records. Add versioned `canvas:<id>:marks` and `canvas:<id>:views` maps. Include both in root discovery, validation, cloning, snapshots, diffs, deletion, restore, paste, read, backups and export. |
| `backend/src/services/docs/diagram/`, `canvasTools.service.ts`, `services/agent/agentCanvas.service.ts`, `services/agent/yjsChanges.ts` | Preserve ELK for graph layout. Extend bounds, lint, previews, merge protection and Undo. The current lint already warns below 60% zoom. Keep zoom informational. Do not reject a fitted overview. |
| `recollect/lib/editor/mermaidRender.ts` and diagram views | Include notebook style, font revision and deterministic seed in render and cache keys. Test supported syntax with the installed Mermaid version. Preserve ordinary rendering on failure. |
| `mcp/src/tools/docs.ts`, `mcp/src/cards.ts`, note-writing guidance and the embedded agent | Add the drawing contract, examples, discoverability tests and a recipe for deciding when a small diagram beats a full map. |

### Proposed storage rules

- One immutable stroke record per completed gesture, with ID, brush, colour role, width, optional pressure samples, transform, stacking order and optional target. Paths retain control points. Keep geometry separate from captions. Compute bounds from geometry. Store author and change provenance on the trusted write path. Use stable per-object seeds so redraws stay still.
- Views contain IDs, title, summary, included objects and viewport hints. Use a dedicated reference block only once clone, delete, public rendering and cross-doc copying have defined behaviour. A copied lesson gets new IDs with references remapped. Removing a view must preserve the board. Missing targets produce a recoverable detached note or explicit warning.
- Draw live into a local overlay. Simplify on pen-up with a measured error tolerance and commit once. Include new maps in the local Yjs Undo manager and agent Undo scope. Separate gestures with capture boundaries. Coalesce transforms and avoid resending an entire board. Handle concurrent moves and erases explicitly. Never resurrect a deleted object on a late transform.
- The existing board can assume nodes exist. Test an ink-only board through fit, empty states, paste, revision cards, agent reads and PNG generation. The default agent read should include captions, labels and IDs with detailed geometry available on demand. Provide a lossless versioned export alongside a human-readable Markdown fallback. Report omitted data before lossy export.
- Reuse the same geometry, fonts and seeds for browser and backend SVG/PNG previews. No remote font requests. Pin a diagram label font for the shared layout, then fit reader preferences within measured bounds or fall back to that font. Use per-view text alternatives with editing access. Restrict image references to authorised assets if image support is added later.
- Test byte, point, dimension and operation limits against the real API, websocket, database and export paths. Start with stress fixtures of 500 strokes, 50,000 points and 20 drawings in a lesson. Target p95 pointer-to-paint under 32 ms on the test laptop. Record device and traces. Avoid mounting a heavy editor for every illustration. No new background AI spend.
- Roll out readers and validation before writers. The new Yjs maps alone need no SQL schema change. Confirm whether durable deduplication needs a small additive table after checking the existing agent log. Gate writes from old clients for upgraded boards, including legacy replacement, copy and cleanup paths, until lossless round trips pass. Keep an export and snapshot before upgrades. Disable new writes first on rollback, keep the compatible reader and never clear unknown maps.

## 7. Build order and review gates

Effort ranges are planning estimates for one experienced engineer. Re-estimate after the first demo. They assume a desktop-first web implementation and reuse of current storage, auth, layout and agent services.

| Stage | Depends on | Deliverable and data impact | Acceptance and review | Estimate |
| --- | --- | --- | --- | --- |
| 0 · Test the idea | Current app | Local throwaway QA comparison using one short lesson. tldraw first, Excalidraw if needed, one paper style, an agent-shaped fixture, real pen input, test persistence and a simulated patch. No production migrations. | Draw and move a mixed selection, add the retry queue, undo, reload and compare preview with page. Try the reading view for ten minutes. Verify closed-browser agent edits and an SDK-free preview. Decide on licensing before release. | 2–4 days |
| 1 · Notebook and paper | 0 | Browser preferences, font comparison, shared page surface, drawing bounds and compact previews with fullscreen inspection. No content rewrite. | Compare the same long note in normal and notebook modes at 390, 1366, 1536 and 1920 px, light and dark. Check code, technical notation, typing, selection and inline zoom. | 2–4 days |
| 2 · Save and draw | 0–1 | Reader support, versioned scene storage, transaction validation, preview rendering, pen, brush, marker, eraser, lasso, text, paths, groups and locking. Behind a flag. | Draw from blank and on a graph. Switch views, reload, duplicate, undo and restore. Two QA editors draw concurrently. Viewer and locked writes fail. Test on hardware before enabling stylus claims. | 6–10 days |
| 3 · Agent co-editing | 2 | Structured operations, preview and patch service, MCP and Ask, deterministic recipes and retry handling. | Run YouTube, knapsack and a third unseen subject. Agent adds details after a manual edit without moving it. Test stale updates, double send, lost connection, partial failure and agent Undo after another user's edit. | 5–9 days |
| 4 · Release | 2–3 | Responsive reading, sharing, export and licence checks. Roll out to local QA, then opt-in use. | Verify the fitted overview and fullscreen, no lost annotations, idle flicker or scroll traps. Verify export, restore, old clients and a rollback without the SDK. | Re-estimate after stage 0 |

**Budget** — 2–4 days for the initial local evaluation. The earlier native implementation estimate is superseded. Re-estimate once we know the work needed for server-side editing, preview, collaboration and licensing. Personal font generation remains parked. Use fixtures before any paid model evaluation.

**Release tests** — add board codec and geometry unit tests, integration tests for live document, agent and permission paths, MCP catalogue and contract tests, and browser tests alongside `recollect/tests/shots/docs-reader.mjs`. Include page refresh during a stroke, disconnect and reconnect, tab switching, locked deletion, undo after Read, clipboard, public view and printing. Use QA data only. Record screenshots, actual timings and any omissions. Keep each stage independently reversible. Deployment remains a separate decision.

## 8. Personal handwriting is parked

Reserve a font identifier with a bundled fallback. Build no upload endpoint, sample retention or training workflow in this project phase.

The later goal is recognisable, cleaner handwriting. A photographed page may lack digits, punctuation, uppercase letters or entire scripts. Start with an optional sample, identify missing characters and request only the ones needed. Preview a real paragraph, a heading, code-adjacent text and diagram labels. Let the writer adjust slope, spacing and neatness before saving. Test alternate glyphs for repeated letters without sacrificing stable layout. Make samples private and deletable. Keep shared pages on a bundled fallback unless the owner explicitly decides to share a font. Evaluate local processing before sending personal handwriting anywhere.

## 9. Decisions for discussion

1. Put the first pen in a drawing region between paragraphs, with selected-text annotations next. If drawing across sentences is essential on day one, prototype reflow-safe anchoring in stage 0 and revise the estimate.
2. Start with a neat handwritten technical notebook on muted paper. Compare a more expressive sketchbook on the very same content before settling on typography.
3. Keep compact auto-fit and fullscreen for large diagrams. The owner accepted tldraw branding. Keep custom handwriting uploads parked.

### Committed and reviewed, 18 December (Claude Code)

- Committed after quick checks: app `a5f73fa`, backend `c46bc87`, root `29bf022`.
- A fresh reviewer read the work against this project's earlier fixes: the five 12-05 fixes are all present (one `getItems`, the "/" menu's scroll, `NewBody`'s memo, the `aria-live` fences, `announce`); the block wrappers lose nothing CSS or tests need and cost nothing per keystroke; the lab and its assets are development- and loopback-only; no key in any commit.
- Fixed from the review: a drawing went blank after a copy, cut or drag (BlockNote renders the selection into a temporary div; `SketchLayer` now keeps every mounted slot), app `4f9f2c3`; Read mode could change the doc through Ask (Read sends `readOnly`; the server withholds the doc-writing tools), backend `0399249` `7ec8196` `f53cef8`, app `d6c88bd`; handwriting fonts drawn heavier than the default font (Shantell now loads as its variable font, about 300 KB of OFL files in `notebook-lab/fonts`; Patrick Hand's headings without a faked bold), app `9ff5874`: body text is a true 400, lighter than the 12-17 look (screens 1002 before, 1003 after). **His word 12-18: keep it.**
- Left for him: boards and Mermaid diagrams keep the system font under a handwriting font (only drawings are re-lettered); in dark mode a board's annotated copy sits in a near-black box (screen 987, as on 12-17); drawing labels keep tldraw's own lettering weight.
- `scripts/notebook-mcp-qa.ts` revoked its token with an undefined id: fixed (`c46bc87`), and 11 leftover local tokens revoked on the dev database.

