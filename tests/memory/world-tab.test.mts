// Unit, host, ROM, and Playwright DOM checks for the World Map & Door Graph tab (src/games/evermore/world-tab).
// Run: node tests/memory/world-tab.test.mts
// WORLD_TAB_SHOT=<dir> saves a screenshot of the rendered World tab.
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';
import type { WorldGraph } from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');
const { buildWorldTabHtml, handlesWorldMessage, handleWorldMessage } = require('../../dist/games/evermore/world-tab');
const { encodePngDataUri } = require('../../dist/games/evermore/maps');
const { ScriptRom } = require('../../dist/games/evermore/script-vm');
const { buildWorldGraph } = require('../../dist/games/evermore/script-model');
const ROM = require('../../dist/games').romPath('evermore');

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    try {
        await fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (e) {
        console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`);
        failed++;
    }
}

/** ROMs the World tab's Play handed to the emulator (name, size). */
const played: Array<{ name: string; size: number }> = [];
const deps = (rom: Buffer | null, posted: object[]) => ({
    post: (m: object) => posted.push(m),
    loadRom: () => rom,
    saveJson: () => true,
    deliver: (image: Uint8Array, name: string) => { played.push({ name, size: image.length }); return `/staged/${name}.sfc`; },
});

function syntheticGraph(): WorldGraph {
    return {
        rooms: [
            { mapId: 0x33, hex: '0x33', name: 'Prehistoria › Strong Heart › outside', shortName: 'outside', act: 'Prehistoria', area: 'Strong Heart', role: 'normal', hasEnter: true, originX: 0, originY: 0, widthTiles: 20, heightTiles: 16, selectorsRead: [], invariants: null, checksInAnimation: true, checksChangeMusic: true, outEdgeIds: [0], inEdgeIds: [1], entranceIds: [0], coupledCount: 1 },
            { mapId: 0x34, hex: '0x34', name: 'Prehistoria › Strong Heart › inside', shortName: 'inside', act: 'Prehistoria', area: 'Strong Heart', role: 'normal', hasEnter: true, originX: 0, originY: 0, widthTiles: 18, heightTiles: 18, selectorsRead: [], invariants: null, checksInAnimation: true, checksChangeMusic: true, outEdgeIds: [1], inEdgeIds: [0], entranceIds: [1], coupledCount: 1 },
            { mapId: 0x31, hex: '0x31', name: 'Podunk › Podunk › town 1965', shortName: 'town 1965', act: 'Podunk', area: 'Podunk', role: 'cutscene_only', hasEnter: true, originX: 0, originY: 0, widthTiles: 98, heightTiles: 20, selectorsRead: [], invariants: null, checksInAnimation: false, checksChangeMusic: false, outEdgeIds: [2], inEdgeIds: [], entranceIds: [], coupledCount: 0 },
        ],
        edges: [
            { id: 0, sourceMap: 0x33, targetMap: 0x34, kind: 'static_door', sourceKind: 'step-on', triggerIndices: [0], scriptEntry: 0x940000, changeMapAt: 0x940010, rectSvg: { x1: 16, y1: 18, x2: 20, y2: 20 }, tileX: 18, tileY: 35, enterDirection: 1, selectors: [], guards: [], splitClean: true, unknownPreOps: [], sourcePreamble: [], departure: ['fade_out'], destinationPrep: ['IN_ANIMATION = 1', 'LOAD_MAP(0x34)'], bidirectional: true, pairedEdgeId: 1, pairMethod: 'geometry', shufflePool: 'coupled_door', reason: 'exit_door' },
            { id: 1, sourceMap: 0x34, targetMap: 0x33, kind: 'cutscene_door', sourceKind: 'step-on', triggerIndices: [0], scriptEntry: 0x940100, changeMapAt: 0x940110, rectSvg: { x1: 16, y1: 36, x2: 20, y2: 38 }, tileX: 19, tileY: 21, enterDirection: 3, selectors: [], guards: [], splitClean: true, unknownPreOps: [], sourcePreamble: ['boy_walk'], departure: ['fade_out'], destinationPrep: ['LOAD_MAP(0x33)'], bidirectional: true, pairedEdgeId: 0, pairMethod: 'geometry', shufflePool: 'coupled_door', reason: 'cutscene_transition' },
            { id: 2, sourceMap: 0x31, targetMap: 0x33, kind: 'cutscene_chain', sourceKind: 'enter', triggerIndices: [], scriptEntry: 0x920000, changeMapAt: 0x920020, tileX: 4, tileY: 4, enterDirection: null, selectors: ['Hut/house to enter=1'], guards: ['!IntroSeen'], splitClean: false, unknownPreOps: ['fade_in'], sourcePreamble: [], departure: [], destinationPrep: ['Hut/house to enter = 1'], bidirectional: false, pairedEdgeId: null, pairMethod: null, shufflePool: 'cutscene_excluded', reason: 'enter_redirect' },
        ],
        entrances: [
            { id: 0, mapId: 0x34, tileX: 18, tileY: 35, enterDirection: 1, selectors: [], coordCollision: false, incomingEdgeIds: [0] },
            { id: 1, mapId: 0x33, tileX: 19, tileY: 21, enterDirection: 3, selectors: [], coordCollision: false, incomingEdgeIds: [1] },
        ],
        doorPairs: [{ id: 0, edgeA: 0, edgeB: 1, mapA: 0x33, mapB: 0x34, method: 'geometry', clean: true }],
        cutsceneChains: [{ id: 0, label: '0x31 town 1965 → 0x33 outside', rooms: [0x31, 0x33], edgeIds: [2], kinds: ['cutscene_chain'], handoffs: ['if !IntroSeen → sets Hut/house to enter=1'] }],
        stats: {
            totalRooms: 3, totalEdges: 3, totalEntrances: 2, coupledPairs: 1, cutsceneChains: 1, cleanEdges: 2, dirtyEdges: 1,
            byKind: { static_door: 1, conditional_door: 0, interactive_door: 0, selector_portal: 0, cutscene_door: 1, cutscene_chain: 1, windwalker_flight: 0, one_way_drop: 0, boss_death_exit: 0, escape_hook: 0, character_switch: 0, self_loop: 0 },
            byAct: { Podunk: 1, Prehistoria: 2, Antiqua: 0, Gothica: 0, Omnitopia: 0, Other: 0 },
            byShufflePool: { coupled_door: 2, selector_hub: 0, shared_interior: 0, one_way: 0, windwalker: 0, cutscene_excluded: 1, special_hook: 0, self_loop: 0 },
        },
    };
}

async function unit() {
    console.log('\nWorld tab — unit');
    await test('scaffold and radar page carry World tab and its bundle', () => {
        assert.ok(buildWorldTabHtml().includes('id="wld-svg"'));
        const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
        assert.ok(html.includes('data-tab="world"'));
        assert.ok(html.includes('WorldTab.setupWorldTab('));
        assert.ok(!html.includes('__WORLD_JS__'));
    });

    await test('handlesWorldMessage claims worldInit, worldExport, worldRenderMap, and worldEdgeScript', () => {
        assert.ok(handlesWorldMessage('worldInit'));
        assert.ok(handlesWorldMessage('worldExport'));
        assert.ok(handlesWorldMessage('worldRenderMap'));
        assert.ok(handlesWorldMessage('worldEdgeScript'));
        assert.ok(!handlesWorldMessage('routesInit'));
        assert.ok(!handlesWorldMessage('constructor'));
    });

    await test('host handles missing ROM and invalid mapId/edgeId gracefully', () => {
        const posted: Array<{ command: string; rom?: boolean; imageUri?: string | null; script?: unknown; error?: string }> = [];
        handleWorldMessage({ command: 'worldInit' }, deps(null, posted));
        assert.strictEqual(posted[0].command, 'worldGraph');
        assert.strictEqual(posted[0].rom, false);
        handleWorldMessage({ command: 'worldRenderMap', mapId: 0x33 }, deps(null, posted));
        assert.strictEqual(posted[1].command, 'worldMapRender');
        assert.strictEqual(posted[1].imageUri, null);
        handleWorldMessage({ command: 'worldRenderMap', mapId: -1 }, deps(null, posted));
        assert.strictEqual(posted[2].command, 'worldMapRender');
        assert.ok(posted[2].error);
        handleWorldMessage({ command: 'worldEdgeScript', edgeId: 0 }, deps(null, posted));
        assert.strictEqual(posted[3].command, 'worldEdgeScript');
        assert.strictEqual(posted[3].script, null);
        handleWorldMessage({ command: 'worldEdgeScript', edgeId: -1 }, deps(null, posted));
        assert.strictEqual(posted[4].command, 'worldEdgeScript');
        assert.ok(posted[4].error);
    });

    await test('layoutWorldAtlas sizes maps from header dimensions without overlap and culls off-screen maps', () => {
        const ctx: { WorldTab?: { layoutWorldAtlas: (g: WorldGraph) => { width: number; height: number; zones: Array<{ act: string }>; pos: Record<number, { x: number; y: number; w: number; h: number }> }; visibleAtlasRooms: (lay: unknown, view: { tx: number; ty: number; scale: number; vw: number; vh: number }, opts?: { actFilter?: string }) => number[] } } = {};
        vm.runInNewContext(readFileSync('dist/webview/world-tab.js', 'utf8'), ctx);
        const lay = ctx.WorldTab!.layoutWorldAtlas(syntheticGraph());
        assert.ok(lay.zones.some((z) => z.act === 'Podunk') && lay.zones.some((z) => z.act === 'Prehistoria'));
        assert.ok(lay.pos[0x33].w > lay.pos[0x34].w && lay.pos[0x31].w > lay.pos[0x33].w);
        const a = lay.pos[0x33], b = lay.pos[0x34];
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.strictEqual(overlap, false, 'connected rooms must not overlap');
        // View centered tightly around Podunk room 0x31 should exclude Prehistoria rooms 0x33 and 0x34.
        const p31 = lay.pos[0x31];
        const vis = ctx.WorldTab!.visibleAtlasRooms(lay, { tx: -p31.x + 100, ty: -p31.y + 100, scale: 1, vw: p31.w + 200, vh: p31.h + 200 });
        assert.ok(vis.includes(0x31));
        assert.ok(!vis.includes(0x33) && !vis.includes(0x34), 'off-screen rooms must be culled');
    });

    await test('edge requirements on ROM: Dog-only Ivor holes, Boy-led ducts, boss lock, pipe room selectors', () => {
        const romBuf = ROM && existsSync(ROM) ? readFileSync(ROM) : null;
        if (!romBuf) { console.log('    (skipped: no ROM)'); return; }
        const g: WorldGraph = buildWorldGraph(new ScriptRom(romBuf.length % 0x8000 === 0x200 ? romBuf.subarray(0x200) : romBuf));
        const holes = g.edges.filter((e) => e.sourceMap === 0x71 && e.targetMap === 0x73 && e.sourceKind === 'step-on' && e.triggerIndices.includes(3));
        assert.ok(holes.length && holes.every((e) => e.character === 'dog'), 'Ivor hole 0x71 #3 refuses the Boy ($98:819B): Dog only');
        const ducts = g.edges.filter((e) => e.sourceMap === 0x48 && e.sourceKind === 'b-trigger' && e.targetMap !== 0x48);
        assert.ok(ducts.length >= 5 && ducts.every((e) => e.character === 'boy'), 'Metroplex duct exits ignore the Dog: Boy active');
        const thraxx = g.edges.find((e) => e.sourceMap === 0x18 && e.targetMap === 0x67);
        assert.ok(thraxx?.preconditions?.some((p) => p.text === 'THRAXX_DEAD'), 'Thraxx chamber exit needs THRAXX_DEAD');
        const pipe = g.edges.find((e) => e.sourceMap === 0x3D && e.targetMap === 0x3E && e.triggerIndices.includes(0));
        assert.deepStrictEqual(pipe?.roomSelectors, [['PIPE_DESTINATION_ID = 1']], 'volcano pipe #0 selects pipe room 1');
        assert.strictEqual(pipe?.character, null);
    });

    await test('branching exits: one trigger, several destinations, the node names what decides', () => {
        type Decision = { subject: string; labels: string[] };
        type Groups = { groups: Array<{ subject: string; arms: Array<{ label: string; edges: Array<{ targetMap: number }> }> }>; rest: unknown[] };
        const ctx: { WorldTab?: { branchDecision: (arms: string[][]) => Decision; atlasBranchGroups: (edges: unknown[]) => Groups } } = {};
        vm.runInNewContext(readFileSync('dist/webview/world-tab.js', 'utf8'), ctx);
        const wt = ctx.WorldTab!;
        const plain = (d: Decision) => ({ subject: d.subject, labels: [...d.labels] });
        assert.deepStrictEqual(plain(wt.branchDecision([['!ACT1_RAPTORS_FOUGHT'], ['ACT1_RAPTORS_FOUGHT']])), { subject: 'ACT1_RAPTORS_FOUGHT', labels: ['no', 'yes'] });
        assert.deepStrictEqual(plain(wt.branchDecision([['!(X && Y)'], ['X && Y']])), { subject: 'X && Y', labels: ['no', 'yes'] });
        assert.deepStrictEqual(plain(wt.branchDecision([['(Byte)CAVE_ENTRANCE_ID == 3'], ['(Byte)CAVE_ENTRANCE_ID == 5']])), { subject: 'CAVE_ENTRANCE_ID', labels: ['= 3', '= 5'] });
        assert.deepStrictEqual(plain(wt.branchDecision([['A', 'LOAD_EAST_CASTLE'], ['A', '!LOAD_EAST_CASTLE']])), { subject: 'LOAD_EAST_CASTLE', labels: ['yes', 'no'] }, 'conditions every arm holds are not the subject');
        assert.deepStrictEqual(plain(wt.branchDecision([[], [], []])), { subject: '3 ways', labels: ['', '', ''] });
        // One edge per trigger stays a plain arrow.
        assert.strictEqual(wt.atlasBranchGroups(syntheticGraph().edges).groups.length, 0);
        const romBuf = ROM && existsSync(ROM) ? readFileSync(ROM) : null;
        if (!romBuf) return;
        const g: WorldGraph = buildWorldGraph(new ScriptRom(romBuf.length % 0x8000 === 0x200 ? romBuf.subarray(0x200) : romBuf));
        const out = wt.atlasBranchGroups(g.edges.filter((e) => e.sourceMap === 0x38));
        const fork = out.groups.find((grp) => grp.subject === 'ACT1_RAPTORS_FOUGHT');
        assert.ok(fork, '0x38 step-on #0 forks on ACT1_RAPTORS_FOUGHT');
        assert.deepStrictEqual(JSON.parse(JSON.stringify(fork!.arms.map((a) => [a.label, a.edges[0].targetMap]))), [['no', 0x5C], ['yes', 0x25]]);
    });

    await test('layoutWorldAtlas has zero overlaps and minimal crossings on ROM', () => {
        const ctx: { WorldTab?: { layoutWorldAtlas: (g: WorldGraph) => { pos: Record<number, { x: number; y: number; w: number; h: number; imgY: number; cx: number; cy: number; act: string }> } } } = {};
        vm.runInNewContext(readFileSync('dist/webview/world-tab.js', 'utf8'), ctx);
        const romBuf = ROM && existsSync(ROM) ? readFileSync(ROM) : null;
        const g: WorldGraph = romBuf ? buildWorldGraph(new ScriptRom(romBuf.length % 0x8000 === 0x200 ? romBuf.subarray(0x200) : romBuf)) : syntheticGraph();
        const lay = ctx.WorldTab!.layoutWorldAtlas(g);
        const ids = Object.keys(lay.pos).map(Number);
        for (let i = 0; i < ids.length; i++) {
            const a = lay.pos[ids[i]];
            for (let j = i + 1; j < ids.length; j++) {
                const b = lay.pos[ids[j]];
                assert.strictEqual(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y, false, `rooms ${ids[i]} and ${ids[j]} overlap`);
            }
        }
        if (romBuf) {
            const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
            const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) =>
                ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) && ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
            const seen = new Set<number>();
            const segs: Array<{ s: number; t: number; x1: number; y1: number; x2: number; y2: number; act: string }> = [];
            for (const e of g.edges) {
                if (seen.has(e.id) || e.sourceMap === e.targetMap) continue;
                if (!['static_door', 'conditional_door', 'interactive_door', 'selector_portal'].includes(e.kind)) continue;
                seen.add(e.id);
                if (e.pairedEdgeId !== null) seen.add(e.pairedEdgeId);
                const a = lay.pos[e.sourceMap], b = lay.pos[e.targetMap];
                if (!a || !b || a.act !== b.act) continue;
                const x1 = e.rectSvg ? a.x + ((e.rectSvg.x1 + e.rectSvg.x2) / 2) * 4 : a.cx;
                const y1 = e.rectSvg ? a.imgY + ((e.rectSvg.y1 + e.rectSvg.y2) / 2) * 4 : a.cy;
                segs.push({ s: e.sourceMap, t: e.targetMap, x1, y1, x2: b.x + e.tileX * 4, y2: b.imgY + e.tileY * 4, act: a.act });
            }
            let crossings = 0;
            for (let i = 0; i < segs.length; i++) {
                for (let j = i + 1; j < segs.length; j++) {
                    if (segs[i].act !== segs[j].act) continue;
                    if (segs[i].s === segs[j].s || segs[i].s === segs[j].t || segs[i].t === segs[j].s || segs[i].t === segs[j].t) continue;
                    if (cross(segs[i].x1, segs[i].y1, segs[i].x2, segs[i].y2, segs[j].x1, segs[j].y1, segs[j].x2, segs[j].y2)) crossings++;
                }
            }
            assert.ok(crossings <= 25, `expected <= 25 intra-Act door crossings, got ${crossings}`);
        }
    });
}

async function dom(rom: Buffer | null) {
    let chromium: typeof import('playwright').chromium;
    try { ({ chromium } = require('playwright')); } catch { console.log('\nWorld tab DOM: playwright not installed — skipped'); return; }
    let browser: import('playwright').Browser;
    try { browser = await chromium.launch(); } catch { console.log('\nWorld tab DOM: no browser — skipped'); return; }
    console.log('\nWorld tab — DOM');
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    const darkThemeCss = `<style>body.vscode-dark{--vscode-font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;--vscode-editor-font-family:"SF Mono","Cascadia Code",ui-monospace,Menlo,monospace;--vscode-font-size:13px;--vscode-editor-background:#1e1e1e;--vscode-editor-foreground:#cccccc;--vscode-sideBar-background:#252526;--vscode-editorWidget-background:#252526;--vscode-panel-border:#3c3c3c;--vscode-widget-border:#454545;--vscode-descriptionForeground:#9d9d9d;--vscode-disabledForeground:#6b6b6b;--vscode-focusBorder:#007fd4;--vscode-list-hoverBackground:#2a2d2e;--vscode-list-activeSelectionBackground:#04395e;--vscode-list-activeSelectionForeground:#ffffff;--vscode-list-inactiveSelectionBackground:#37373d;--vscode-button-background:#0e639c;--vscode-button-foreground:#ffffff;--vscode-button-secondaryBackground:#3a3d41;--vscode-button-secondaryForeground:#ffffff;--vscode-input-background:#3c3c3c;--vscode-input-border:#3c3c3c;--vscode-textLink-foreground:#3794ff;--vscode-testing-iconPassed:#73c991;--vscode-editorWarning-foreground:#cca700;--vscode-errorForeground:#f48771;--vscode-textPreformat-foreground:#d7ba7d}</style>`;
    const stub = darkThemeCss + '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';
    const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
    await page.setContent(html.replace('<head>', '<head>' + stub).replace('<body>', '<body class="vscode-dark">').replace(/<body([^>]*)class="([^"]*)"/, '<body$1class="$2 vscode-dark"'));

    const TINY_PNG = encodePngDataUri({ width: 1, height: 1, data: new Uint8Array([32, 40, 48, 255]) });
    const renderRequests: number[] = [];
    const out: object[] = [];
    const pump = async () => {
        for (let round = 0; round < 20; round++) {
            const asked = await page.evaluate(() => (window as unknown as { __posted: Array<{ command: string; mapId?: number; edgeId?: number }> }).__posted.splice(0));
            if (asked.length === 0) break;
            for (const m of asked) {
                if (handlesWorldMessage(m.command)) {
                    if (m.command === 'worldRenderMap' && typeof m.mapId === 'number') renderRequests.push(m.mapId);
                    if (rom) handleWorldMessage(m, deps(rom, out));
                    else if (m.command === 'worldRenderMap') out.push({ command: 'worldMapRender', mapId: m.mapId, imageUri: TINY_PNG });
                    else if (m.command === 'worldEdgeScript') {
                        const syn = syntheticGraph().edges[m.edgeId ?? 0];
                        out.push({
                            command: 'worldEdgeScript', edgeId: m.edgeId,
                            script: syn ? {
                                edgeId: syn.id, scriptEntry: syn.scriptEntry, changeMapAt: syn.changeMapAt,
                                audit: { quality: syn.splitClean ? 'good' : 'review', reason: syn.splitClean ? 'Clean minimal exit block' : '1 unclassified pre-op', hasBlock: true, blockIns: 3, destPrepIns: 2, departureIns: 1, excludedIns: 0, unknownPreOpCount: syn.unknownPreOps.length, scriptTotalIns: 3 },
                                exitScript: (syn.destinationPrep ?? []).map((t, i) => ({ line: i, addr: syn.changeMapAt, indent: 0, text: `${t};`, role: 'prep' })),
                                blockLines: [
                                    { line: 0, addr: syn.scriptEntry, indent: 0, text: 'call_id(PREPARE_ROOM_CHANGE);', role: 'anim' },
                                    { line: 1, addr: syn.changeMapAt, indent: 0, text: 'load_map(STRONGHEART_INSIDE, 18, 35);', role: 'prep' },
                                ],
                                contextLines: [],
                            } : null,
                        });
                    } else if (m.command === 'worldDoors') {
                        out.push({ command: 'worldDoors', measured: false, doors: syntheticGraph().edges.map((e) => ({ edgeId: e.id, compat: e.splitClean ? 'ok' : 'fixable', reasons: [e.splitClean ? 'synthetic' : 'missing: IN_ANIMATION'], missing: e.splitClean ? 0 : 1 })) });
                    } else out.push({ command: 'worldGraph', graph: syntheticGraph(), rom: true });
                }
            }
            for (const m of out.splice(0)) await page.evaluate((x) => window.postMessage(x, '*'), m);
            await page.waitForTimeout(40);
        }
    };

    await test('opens in the Map Atlas (the default); Graph mode shows the bundled Doors view without map renders', async () => {
        await page.click('.tab[data-tab="world"]');
        await pump();
        const expectedRooms = rom ? 134 : 3; // 127 maps, the Dark Forest as 2 and 6 more pseudo rooms (castle, fire pit, waterfall)
        assert.strictEqual(await page.locator('[data-wld-mode="atlas"].is-sel').count(), 1, 'Map Atlas is the default view');
        assert.ok(await page.locator('#wld-viewport .wld-atlas-node').count() > 0, 'the atlas draws its rooms');
        assert.ok(renderRequests.length > 0, 'the atlas asks for the on-screen maps');
        // Floating pill dock must sit inside the canvas viewport at bottom center in a single line, without colliding with HUD/zoom.
        const canvasBox = (await page.locator('#wld-canvas-wrap').boundingBox())!;
        const filtersBox = (await page.locator('#wld-filters').boundingBox())!;
        const hudBox = (await page.locator('#wld-hud').boundingBox())!;
        const zoomBox = (await page.locator('#wld-zoom-pill').boundingBox())!;
        assert.ok(filtersBox.y >= canvasBox.y && filtersBox.y + filtersBox.height <= canvasBox.y + canvasBox.height + 1, 'filter pill dock floats inside canvas');
        assert.ok(filtersBox.height <= 42, `filter pill dock fits on a single line (height=${filtersBox.height})`);
        assert.ok(Math.abs((filtersBox.x + filtersBox.width / 2) - (canvasBox.x + canvasBox.width / 2)) <= 8, 'filter pill dock is horizontally centered');
        assert.ok(hudBox.y + hudBox.height < filtersBox.y && zoomBox.y + zoomBox.height < filtersBox.y, 'HUD and zoom pill stay at top, clear of bottom pill dock');
        if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-default-atlas.png') });
        await page.click('[data-wld-mode="graph"]');
        renderRequests.length = 0;
        await pump();
        assert.strictEqual(await page.locator('[data-wld-mode="graph"].is-sel').count(), 1);
        assert.strictEqual(renderRequests.length, 0, 'Graph mode does not render map thumbnails');
        assert.strictEqual(await page.locator('#wld-viewport .wld-node').count(), expectedRooms);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-cat]').count(), 4);
        assert.strictEqual(await page.locator('#wld-filters .wld-kchip').count(), 12);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-debug]').count(), 0, 'Debug pill removed from bottom filter bar');
        assert.strictEqual(await page.locator('#wld-filters .wld-fpopup[hidden]').count(), 3);
        for (const menuId of ['#wld-menu-kinds', '#wld-menu-rando', '#wld-menu-more']) {
            const disp = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!).display, menuId);
            assert.strictEqual(disp, 'none', `hidden popup ${menuId} must compute to display:none`);
        }
        assert.strictEqual(await page.locator('[data-wld-preset="doors"].is-sel').count(), 1);
        assert.strictEqual(await page.locator('[data-wld-kind="boss_death_exit"].wld-kon').count(), 1, 'Doors preset includes Boss Death Exit');
        const railFirstText = await page.locator('#wld-rail .wld-rail-item').first().innerText();
        assert.ok(railFirstText.includes('›'), 'Room list shows place › part');
        const box = await page.locator('#wld-viewport .wld-node').first().boundingBox();
        assert.ok(box && box.width > 10 && box.height > 10, 'node must render with non-zero size');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-overview.png') });
        }
    });

    await test('toggling Doors, Cutscenes, Bundle parallel, and Kinds details works cleanly', async () => {
        const doorsBundled = await page.locator('#wld-viewport .wld-edge').count();
        await page.click('[data-wld-cat="cutscenes"]');
        const bothBundled = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(bothBundled > doorsBundled, 'enabling Cutscenes should add cutscene shortcuts on top of Doors');
        assert.ok(await page.locator('#wld-viewport .wld-chain-shortcut').count() >= 1, 'cutscenes render as Start -> End shortcuts');
        assert.ok(await page.locator('#wld-viewport .wld-chain-pill').count() >= 1, 'cutscene shortcuts show hop pills');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-cutscenes.png') });
        }

        await page.click('[data-wld-menu="more"]');
        await page.click('[data-wld-bundle]');
        const bothUnbundled = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(rom ? bothUnbundled > bothBundled : bothUnbundled >= bothBundled, 'unbundling should expand parallel links');
        await page.keyboard.press('Escape');
        assert.strictEqual(await page.locator('#wld-menu-more[hidden]').count(), 1, 'Escape must close open filter popup');

        await page.click('[data-wld-cat="doors"]');
        const cutscenesOnly = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(cutscenesOnly < bothUnbundled, 'toggling Doors off should leave only Cutscenes');

        await page.click('[data-wld-menu="kinds"]');
        assert.strictEqual(await page.locator('#wld-menu-kinds[hidden]').count(), 0);
        const popupBox = (await page.locator('#wld-menu-kinds').boundingBox())!;
        const fBarBox = (await page.locator('#wld-filters').boundingBox())!;
        assert.ok(popupBox.y + popupBox.height <= fBarBox.y + 4, 'Kinds popup must open upward above bottom pill dock');
        await page.click('[data-wld-preset="doors"]');
        // Clicking empty canvas outside the filter dock closes the open popup.
        await page.mouse.click(fBarBox.x - 20, fBarBox.y - 20);
        assert.strictEqual(await page.locator('#wld-menu-kinds[hidden]').count(), 1, 'outside click must close open filter popup');
        await page.click('[data-wld-menu="more"]');
        await page.click('[data-wld-bundle]');
        await page.click('[data-wld-menu="more"]');
        assert.strictEqual(await page.locator('#wld-viewport .wld-edge').count(), doorsBundled);
    });

    await test('selecting a room populates inspector, shows script on edge click in default mode, fixes nested link & hidden Esc', async () => {
        await page.click('#wld-rail [data-wld-room="51"]');
        const sideText = await page.textContent('#wld-side');
        assert.ok(sideText && sideText.includes('0x33'));
        assert.ok(sideText.includes('Outgoing Exits'));
        assert.ok(sideText.includes('Matching') && sideText.includes('Extraction'));
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-room-selected.png') });
        }
        // Clicking the nested room link inside an outgoing exit row must navigate to that room (not the edge).
        await page.locator('#wld-side .wld-erow [data-wld-room]').first().click();
        const nestedSide = await page.textContent('#wld-side');
        assert.ok(nestedSide && nestedSide.includes('Outgoing Exits') && nestedSide.includes('0x34'), 'nested room link in edge row must open target room');

        await page.click('#wld-rail [data-wld-room="51"]');
        await page.click('#wld-side [data-wld-edge]');
        await pump();
        const edgeText = await page.textContent('#wld-side');
        assert.ok(edgeText && edgeText.includes('Edge #'));
        assert.ok(edgeText.includes('Departure') && edgeText.includes('Arrival'), 'default edge view shows transition script');
        assert.ok(edgeText.includes('Door Randomizer Split'), 'edge metadata details remain available');
        assert.ok(await page.locator('#wld-side .wld-dbg-code').count() >= 1, 'script viewer renders in default mode');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-edge-script-default.png') });
        }

        // Escape while World tab is hidden must NOT clear selection.
        await page.click('.tab[data-tab="rooms"]');
        await page.keyboard.press('Escape');
        await page.click('.tab[data-tab="world"]');
        assert.ok((await page.textContent('#wld-side'))?.includes('Edge #'), 'Escape while hidden must not clear World selection');

        await page.click('#wld-side [data-wld-clear]');
        assert.strictEqual(await page.locator('#wld-viewport .wld-edges-hi .wld-edge').count(), 0);
        await page.click('#wld-rail [data-wld-room="51"]');
        await page.click('#wld-side [data-wld-open-maps]');
        assert.strictEqual(await page.locator('.tab[data-tab="rooms"].tab-active').count(), 1);
        await page.click('.tab[data-tab="world"]');
    });

    await test('Cutscenes rail tab and cutscene shortcuts expand internal steps with START/END overlays', async () => {
        await page.click('[data-wld-menu="kinds"]');
        await page.click('[data-wld-preset="doors"]');
        await page.click('[data-wld-menu="kinds"]');
        assert.strictEqual(await page.locator('#wld-filters [data-wld-cat="doors"].wld-cat-on').count(), 1);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-kind="cutscene_door"].wld-kon').count(), 1);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-kind="one_way_drop"].wld-kon').count(), 1);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-cat="cutscenes"].wld-cat-on').count(), 0);
        await page.click('[data-wld-rail-tab="cutscenes"]');
        assert.strictEqual(await page.locator('[data-wld-rail-tab="cutscenes"].is-sel').count(), 1);
        await page.click('#wld-rail [data-wld-chain="0"]');
        const sideText = await page.textContent('#wld-side');
        assert.ok(sideText && sideText.includes('Cutscene Chain #0'));
        assert.ok(sideText.includes('Persistent WRAM sequence'));
        assert.ok(sideText.includes('START') && sideText.includes('END'));
        assert.ok(await page.locator('#wld-side .wld-handoff').count() >= 1);
        assert.ok(await page.locator('#wld-viewport .wld-edges-hi .wld-edge').count() >= 1);
        assert.ok(await page.locator('#wld-viewport .wld-step-badge').count() >= 1);
        assert.strictEqual(await page.locator('#wld-viewport .wld-chain-endpoint').count(), 2, 'START and END badges drawn on chain focus');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-chain-selected.png') });
        }
        await page.click('[data-wld-rail-tab="rooms"]');
    });

    await test('Randomisable toggle filters to randomisable doorways and switches to audit colors and HUD legend', async () => {
        await page.click('#wld-side [data-wld-clear]');
        await page.click('[data-wld-menu="kinds"]');
        await page.click('[data-wld-preset="all"]');
        await page.click('[data-wld-menu="kinds"]');
        const allCount = await page.locator('#wld-viewport .wld-edge').count();
        await page.click('[data-wld-rando-only]');
        assert.strictEqual(await page.locator('[data-wld-rando-only].wld-cat-on').count(), 1);
        const randoCount = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(randoCount > 0 && randoCount < allCount, `Randomisable should filter out excluded edges (${randoCount} < ${allCount})`);
        const hud = await page.textContent('#wld-hud');
        assert.ok(hud && hud.includes('Randomisable audit'), 'HUD must show audit color legend');
        // Doors kept vanilla by choice (door-exclusions.ts): both toggles on by default inside Randomisable ▾.
        assert.strictEqual(await page.locator('[data-wld-exclude].wld-cat-on').count(), 2, 'Dog-only and boss-room exclusions on by default');
        if (rom) {
            await page.click('[data-wld-menu="rando"]');
            await page.click('[data-wld-exclude="dogOnly"]');
            await page.click('[data-wld-exclude="bossRooms"]');
            await page.click('[data-wld-menu="more"]');
            await page.click('[data-wld-bundle]');
            const openCount = await page.locator('#wld-viewport .wld-edge').count();
            await page.click('[data-wld-menu="rando"]');
            await page.click('[data-wld-exclude="dogOnly"]');
            await page.click('[data-wld-exclude="bossRooms"]');
            const keptCount = await page.locator('#wld-viewport .wld-edge').count();
            assert.ok(openCount > keptCount, `turning the exclusions off shows more doors (${openCount} > ${keptCount})`);
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-rando-exclusions.png') });
            await page.click('[data-wld-menu="more"]');
            await page.click('[data-wld-bundle]');
            await page.click('[data-wld-menu="more"]');
        }
        await page.click('[data-wld-rando-only]');
        assert.strictEqual(await page.locator('[data-wld-rando-only].wld-cat-on').count(), 0);
        assert.strictEqual(await page.locator('#wld-menu-rando[hidden]').count(), 1, 'exclusions stay tucked inside Randomisable menu');
    });

    await test('optional Map Atlas mode sizes maps by header, shows Act zones, triggers, entrances, and lazy-renders only on-screen maps', async () => {
        await page.click('[data-wld-menu="kinds"]');
        await page.click('[data-wld-preset="doors"]');
        await page.click('[data-wld-menu="kinds"]');
        await page.selectOption('#wld-act', 'Prehistoria');
        await page.click('[data-wld-mode="atlas"]');
        await pump();
        assert.strictEqual(await page.locator('[data-wld-mode="atlas"].is-sel').count(), 1);
        assert.strictEqual(await page.locator('#wld-viewport .wld-atlas-zone').count(), 1);
        assert.ok(await page.locator('#wld-viewport .wld-trig-step').count() >= 2, 'step-on triggers should render on maps');
        assert.ok(await page.locator('#wld-viewport .wld-ent-pin').count() >= 2, 'entrance pins should render on maps');
        assert.ok(await page.locator('#wld-viewport .wld-atlas-edge').count() >= 1, 'trigger->entrance connections should render');

        // Verify proportional header dimensions: 0x33 (48x32) is wider/taller than 0x34 (24x20).
        const atlasStats = await page.evaluate(() => {
            const n33 = document.querySelector('[data-wld-node="51"] .wld-atlas-card');
            const n34 = document.querySelector('[data-wld-node="52"] .wld-atlas-card');
            const mountedImgs = document.querySelectorAll('#wld-viewport .wld-atlas-img').length;
            return {
                w33: Number(n33?.getAttribute('width') || 0),
                h33: Number(n33?.getAttribute('height') || 0),
                w34: Number(n34?.getAttribute('width') || 0),
                h34: Number(n34?.getAttribute('height') || 0),
                mountedImgs,
            };
        });
        assert.ok(atlasStats.w33 > atlasStats.w34 && atlasStats.h33 !== atlasStats.h34, 'room dimensions must follow ROM header');
        assert.ok(atlasStats.mountedImgs >= 1, 'visible maps should mount rendered images');

        // Filter back to Podunk so Prehistoria maps leave screen, and check Podunk room (0x31) renders/mounts while off-screen rooms unmount.
        renderRequests.length = 0;
        await page.selectOption('#wld-act', 'Podunk');
        await pump();
        if (rom) assert.ok(renderRequests.includes(0x31), 'on-screen Podunk room 0x31 should request render');
        assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="49"] .wld-atlas-img').count(), 1, 'on-screen Podunk room 0x31 should mount rendered image');
        assert.ok(!renderRequests.includes(0x34), 'off-screen Prehistoria room 0x34 must not be re-requested');
        assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="51"] .wld-atlas-img').count(), 0);

        // Zoom into room 0x33 in Prehistoria, then test hover -> click selection and drag-release click handling.
        await page.selectOption('#wld-act', 'Prehistoria');
        await page.click('#wld-rail [data-wld-room="51"]');
        await pump();

        await page.click('#wld-side [data-wld-clear]');
        await page.locator('#wld-viewport [data-wld-node="51"] .wld-atlas-card').hover();
        assert.strictEqual(await page.locator('#wld-viewport.wld-hovering').count(), 1, 'hovering should set .wld-hovering');
        await page.locator('#wld-viewport [data-wld-node="51"] .wld-atlas-card').click();
        assert.strictEqual(await page.locator('#wld-viewport.wld-hovering').count(), 0, 'click must clear .wld-hovering');
        assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="51"].wld-nsel').count(), 1, 'clicked room must gain .wld-nsel');
        const selOpacity = await page.evaluate(() => getComputedStyle(document.querySelector('#wld-viewport [data-wld-node="51"]')!).opacity);
        assert.strictEqual(selOpacity, '1', 'selected map must stay at full opacity');

        const wrapBox = (await page.locator('#wld-canvas-wrap').boundingBox())!;
        await page.mouse.move(wrapBox.x + 120, wrapBox.y + 120);
        await page.mouse.down();
        await page.mouse.move(wrapBox.x + 160, wrapBox.y + 160);
        await page.mouse.move(wrapBox.x - 40, wrapBox.y + 160);
        await page.mouse.up();
        await page.click('#wld-rail [data-wld-room="52"]');
        assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="52"].wld-nsel').count(), 1, 'click after drag-release outside canvas must select room');

        await page.click('#wld-rail [data-wld-room="51"]');
        await pump();

        // Trackpad pinch-to-zoom (ctrlKey wheel) must zoom proportionally anchored at cursor, and plain 2D wheel must pan.
        const parseTx = (t: string | null) => {
            const m = t?.match(/translate\(([-0-9.]+),([-0-9.]+)\)\s*scale\(([-0-9.]+)\)/);
            return m ? { tx: Number(m[1]), ty: Number(m[2]), scale: Number(m[3]) } : null;
        };
        const beforePinch = parseTx(await page.locator('#wld-viewport').getAttribute('transform'))!;
        const cx = wrapBox.x + wrapBox.width / 2, cy = wrapBox.y + wrapBox.height / 2;
        await page.evaluate(({ x, y }) => {
            document.getElementById('wld-canvas-wrap')!.dispatchEvent(new WheelEvent('wheel', {
                deltaY: -20, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true,
            }));
        }, { x: cx, y: cy });
        const afterPinch = parseTx(await page.locator('#wld-viewport').getAttribute('transform'))!;
        assert.ok(afterPinch.scale > beforePinch.scale && afterPinch.scale < beforePinch.scale * 1.4, 'pinch-zoom should zoom smoothly');
        const wx0 = (wrapBox.width / 2 - beforePinch.tx) / beforePinch.scale;
        const wx1 = (wrapBox.width / 2 - afterPinch.tx) / afterPinch.scale;
        assert.ok(Math.abs(wx0 - wx1) < 1, 'pinch-zoom must stay anchored under cursor');

        await page.evaluate(() => {
            document.getElementById('wld-canvas-wrap')!.dispatchEvent(new WheelEvent('wheel', {
                deltaX: 40, deltaY: 30, ctrlKey: false, bubbles: true, cancelable: true,
            }));
        });
        const afterPan = parseTx(await page.locator('#wld-viewport').getAttribute('transform'))!;
        assert.strictEqual(afterPan.scale, afterPinch.scale, 'two-finger wheel pan must not change zoom');
        assert.ok(Math.abs((afterPinch.tx - 40) - afterPan.tx) < 0.3 && Math.abs((afterPinch.ty - 30) - afterPan.ty) < 0.3, 'two-finger wheel must pan 2D');

        // Leaving the World tab and returning must preserve the exact zoom and pan position.
        await page.click('[data-wld-zoom="in"]');
        const zoomedTx = await page.locator('#wld-viewport').getAttribute('transform');
        const zoomedLbl = await page.textContent('#wld-zoom-lvl');
        await page.click('.tab[data-tab="rooms"]');
        await page.waitForTimeout(40);
        await page.click('.tab[data-tab="world"]');
        await page.waitForTimeout(60);
        assert.strictEqual(await page.locator('#wld-viewport').getAttribute('transform'), zoomedTx, 'leaving and returning to World tab must keep zoom/pan');
        assert.strictEqual(await page.textContent('#wld-zoom-lvl'), zoomedLbl, 'zoom pill readout must stay unchanged on return');

        if (rom) {
            // 0x38's first step-on forks: one trunk, a node naming the flag, an arm per destination.
            await page.click('#wld-rail [data-wld-room="56"]');
            await pump();
            const fork = await page.evaluate(() => [...document.querySelectorAll('#wld-viewport .wld-edges-hi .wld-branch-node text')].map((t) => t.textContent));
            assert.ok(fork.some((t) => t?.includes('ACT1_RAPTORS_FOUGHT')), `0x38 should show a branch node on ACT1_RAPTORS_FOUGHT, got ${JSON.stringify(fork)}`);
            assert.ok(await page.locator('#wld-viewport .wld-edges-hi .wld-branch-arm').count() >= 2);
            assert.ok(await page.locator('#wld-viewport .wld-edges-hi .wld-branch-trunk').count() >= 1);
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-branch-38.png') });
            await page.click('#wld-side [data-wld-clear]');
        }

        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-prehistoria.png') });
            if (rom) {
                await page.click('#wld-rail [data-wld-room="59"]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-volcano-3b-3c.png') });

                await page.click('#wld-rail [data-wld-room="92"]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-raptors-5c.png') });

                await page.click('#wld-rail [data-wld-room="24"]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-thraxx-18.png') });

                await page.click('#wld-rail [data-wld-room="89"]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-sandpits-59.png') });

                await page.click('#wld-side [data-wld-clear]');
                await page.click('[data-wld-rando-only]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-rando-audit.png') });
                await page.click('[data-wld-rando-only]');

                await page.selectOption('#wld-act', 'Gothica');
                await page.click('#wld-rail [data-wld-room="8705"]');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-forest-22.png') });

                await page.click('[data-wld-rail-tab="cutscenes"]');
                const queenIdx = await page.evaluate(() => {
                    const els = [...document.querySelectorAll('#wld-rail [data-wld-chain]')];
                    const hit = els.find((el) => el.textContent?.includes('0x1A') && el.textContent?.includes('0x21'));
                    return hit?.getAttribute('data-wld-chain') ?? null;
                });
                if (queenIdx !== null) {
                    await page.click(`#wld-rail [data-wld-chain="${queenIdx}"]`);
                    await pump();
                    await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-queen-chain.png') });
                }
                await page.click('[data-wld-rail-tab="rooms"]');

                await page.click('#wld-side [data-wld-clear]');
                await page.selectOption('#wld-act', 'Antiqua');
                await pump();
                await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-atlas-antiqua.png') });
            }
        }

        // Switch back to Graph mode cleanly.
        await page.selectOption('#wld-act', '');
        await page.click('[data-wld-mode="graph"]');
        assert.strictEqual(await page.locator('[data-wld-mode="graph"].is-sel').count(), 1);
        assert.strictEqual(await page.locator('#wld-viewport .wld-atlas-node').count(), 0);
    });

    if (rom) {
        await test('Requirements mode marks Dog-only holes, Boy-led ducts and the room selector a pipe writes', async () => {
            await page.click('[data-wld-menu="kinds"]');
            await page.click('[data-wld-preset="doors"]');
            await page.click('[data-wld-menu="kinds"]');
            await page.click('[data-wld-mode="atlas"]');
            await page.click('[data-wld-req]');
            assert.strictEqual(await page.locator('[data-wld-req].wld-cat-on').count(), 1);
            await page.selectOption('#wld-act', 'Gothica');
            await page.click('#wld-rail [data-wld-room="113"]');
            await pump();
            assert.ok(await page.locator('#wld-viewport [data-wld-node="113"] .wld-trig-gate-dog').count() >= 1, 'Ivor holes carry the Dog marker');
            assert.ok((await page.locator('#wld-side').innerText()).includes('Dog only'), 'exit rows name Dog only');
            await page.locator('#wld-side .wld-erow', { hasText: 'Dog only' }).first().click();
            assert.ok((await page.locator('#wld-side').innerText()).includes('REQUIREMENTS'), 'edge inspector has a Requirements section');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-req-ivor-71.png') });

            await page.selectOption('#wld-act', 'Prehistoria');
            await page.click('#wld-rail [data-wld-room="61"]');
            await pump();
            const pills = await page.locator('#wld-viewport .wld-gate-pill text').allTextContents();
            assert.ok(pills.some((t) => t.includes('PIPE_DESTINATION_ID = 1')), 'lit pipe edges name the pipe room they select');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-req-pipes-3d.png') });

            await page.selectOption('#wld-act', 'Omnitopia');
            await page.click('#wld-rail [data-wld-room="72"]');
            await pump();
            assert.ok(await page.locator('#wld-viewport [data-wld-node="72"] .wld-trig-gate-boy').count() >= 1, 'duct exits carry the Boy marker');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-req-ducts-48.png') });

            await page.click('#wld-side [data-wld-clear]');
            await page.click('[data-wld-req]');
            await page.selectOption('#wld-act', '');
            await page.click('[data-wld-mode="graph"]');
        });
    }

    await test('Exit Debug mode colors edges by block quality and inspects next-room-prep exit scripts', async () => {
        if (await page.locator('#wld-side [data-wld-clear]').count()) await page.click('#wld-side [data-wld-clear]');
        await page.click('[data-wld-menu="kinds"]');
        await page.click('[data-wld-preset="doors"]');
        await page.click('[data-wld-menu="kinds"]');
        await page.click('#wld-side [data-wld-insp-tab="quality"]');
        assert.strictEqual(await page.locator('#wld-side [data-wld-insp-tab="quality"].is-sel').count(), 1);
        const hud = await page.textContent('#wld-hud');
        assert.ok(hud && hud.includes('Exit Debug'), 'HUD must display Exit Debug legend');
        const overviewText = await page.locator('#wld-side').innerText();
        assert.ok(overviewText.includes('EXIT DEBUG OVERVIEW'), 'overview must show Exit Debug summary');
        if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-debug-overview.png') });

        // Click a connection (0x33 -> 0x34 in ROM, or edge #0 in synthetic graph) and inspect extracted exit script.
        if (rom) {
            await page.click('#wld-rail [data-wld-room="51"]');
            await page.locator('#wld-side .wld-erow', { hasText: '0x34' }).first().click();
        } else {
            await page.locator('#wld-viewport .wld-edge').first().click({ force: true });
        }
        await pump();
        const goodSide = await page.locator('#wld-side').innerText();
        assert.ok(goodSide.includes('IDENTIFIED EXIT SCRIPT'), 'inspector must show Identified Exit Script');
        assert.ok(goodSide.includes('DETECTED EXIT_ROOM BLOCK'), 'inspector must show Detected exit_room Block');
        assert.ok(goodSide.includes('load_map(') || goodSide.includes('LOAD_MAP('), 'identified exit script must show load_map');
        assert.ok(await page.locator('#wld-side .wld-dbg-banner.wld-dbg-good').count() === 1, 'clean door must show green banner');
        if (rom) {
            const prepCode = await page.locator('#wld-side .wld-dbg-code').first().innerText();
            assert.ok(prepCode.includes('IN_ANIMATION') && !prepCode.includes('fade_out'), 'prep script includes IN_ANIMATION and omits fade_out');
        }
        if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-debug-edge-good.png') });

        if (rom) {
            // Inspect a Red oversized block (Windwalker 0x04 -> 0x36) via overview/rail.
            await page.click('#wld-side [data-wld-clear]');
            await page.click('#wld-rail [data-wld-room="4"]');
            await page.locator('#wld-side .wld-erow', { hasText: '0x36' }).first().click();
            await pump();
            assert.strictEqual(await page.locator('#wld-side .wld-dbg-banner.wld-dbg-poor').count(), 1, 'Windwalker exit must show red banner');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-debug-edge-poor.png') });

            // Check Map Atlas in Exit Debug mode.
            await page.selectOption('#wld-act', 'Prehistoria');
            await page.click('[data-wld-mode="atlas"]');
            await pump();
            assert.ok(await page.locator('#wld-viewport .wld-trig-dbg-good, #wld-viewport .wld-trig-dbg-review, #wld-viewport .wld-trig-dbg-poor').count() >= 1, 'Atlas triggers must carry debug quality outlines');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-debug-atlas.png') });
            await page.selectOption('#wld-act', '');
            await page.click('[data-wld-mode="graph"]');
        }

        await page.click('#wld-side [data-wld-clear]');
        await page.click('#wld-side [data-wld-insp-tab="summary"]');
        assert.strictEqual(await page.locator('#wld-side [data-wld-insp-tab="summary"].is-sel').count(), 1);
    });

    await test('Debug door lens: every connection coloured by its door contract and chaos fix; exit part, entrance part, fix lines', async () => {
        if (await page.locator('#wld-side [data-wld-clear]').count()) await page.click('#wld-side [data-wld-clear]');
        await page.click('[data-wld-menu="kinds"]');
        await page.click('[data-wld-preset="doors"]');
        await page.click('[data-wld-menu="kinds"]');
        await page.click('#wld-side [data-wld-insp-tab="doors"]');
        await pump();
        assert.strictEqual(await page.locator('#wld-side [data-wld-insp-tab="doors"].is-sel').count(), 1, 'Door Contracts tab is active');
        assert.ok((await page.textContent('#wld-hud'))?.includes('Door lens'), 'HUD names the door lens');
        const overview = await page.locator('#wld-side').innerText();
        assert.ok(overview.includes('DOOR CONTRACTS') && overview.includes('FIXES TO TEST, AND WHAT STILL FAILS'), 'overview lists the fixes and what still fails');
        if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-overview.png') });
        if (rom) {
            assert.ok(await page.locator('.wld-door-erow.wld-door-fixable').count() >= 1, 'fixes waiting for their test are listed');
            assert.ok((await page.locator('.wld-door-summary').innerText()).includes('Vanilla'), 'kept-vanilla connections are counted');
            // A connection with a fix waiting for its test (v0.525: the castle's stale cells; ids differ in the split-forest graph).
            await page.locator('#wld-side .wld-door-erow.wld-door-fixable').first().locator('.wld-link').first().click();
            await pump();
            const side = await page.locator('#wld-side').innerText();
            assert.ok(side.includes('DEPARTURE') && side.includes('ARRIVAL') && side.includes('WHAT THE ROOM NEEDS'), 'contract sections');
            assert.ok(side.includes('stale'), 'the reason and its fix are shown');
            assert.ok(await page.locator('#wld-side .wld-dbg-banner.wld-door-fixable, #wld-side .wld-dbg-banner.wld-door-ok').count() === 1);
            const entrance = await page.locator('#wld-side .wld-door-entrance').innerText();
            assert.ok(entrance.includes('load_map('), 'the arrival ends in load_map');
            if (side.includes('CHAOS FIX')) assert.ok(await page.locator('#wld-side .wld-door-entrance .wld-door-g-fix').count() >= 1, 'the arrival groups the chaos fix');
            const cells = (await page.locator('#wld-side .wld-door-entrance .wld-door-code').allTextContents())
                .map((t) => /^(?:\(Byte\))?\s*([^=();]+?)\s*=(?!=)/.exec(t)?.[1].trim().toLowerCase()).filter(Boolean);
            assert.strictEqual(new Set(cells).size, cells.length, 'the arrival shows each cell once: an overwritten write is left out');
            assert.ok(await page.locator('#wld-side [data-wld-open-script]').count() === 1, 'Open in Scripts button');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-edge-155.png') });
            await page.click('#wld-side [data-wld-open-script]');
            await page.waitForTimeout(100);
            assert.strictEqual(await page.locator('.tab[data-tab="scripts"].tab-active').count(), 1, 'the Scripts tab opens');
            await page.click('.tab[data-tab="world"]');
            await page.click('#wld-side [data-wld-clear]');
            await page.selectOption('#wld-act', 'Gothica');
            await page.click('[data-wld-mode="atlas"]');
            await pump();
            assert.ok(await page.locator('#wld-viewport .wld-trig-door-fixable, #wld-viewport .wld-trig-door-ok').count() >= 1, 'Atlas triggers carry the door verdict');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-atlas.png') });
            // The bug's way out (0x17 → Bugmuck 0x67): ON_BUG_LEGS belongs to landing on the legs, so its pill is in 0x67;
            // the trigger still writes it, and the departure says so.
            await page.selectOption('#wld-act', 'Prehistoria');
            await page.click('#wld-rail [data-wld-room="23"]');
            await pump();
            await page.locator('#wld-viewport [data-wld-node="23"] rect.wld-trig', { has: page.locator('title', { hasText: '0x67' }) }).first().dispatchEvent('click');
            await pump();
            const bug = await page.locator('#wld-side').innerText();
            assert.ok(/ON_BUG_LEGS|on bug legs/i.test(await page.locator('#wld-side .wld-door-departure').innerText()), 'the departure lists the flag the trigger still writes');
            assert.ok(bug.includes('the arrival writes it too'), 'and that the arrival carries it');
            const pill = await page.locator('#wld-viewport .wld-sel-pill', { hasText: 'ON_BUG_LEGS' }).first().boundingBox();
            const legs = await page.locator('#wld-viewport [data-wld-node="103"] .wld-atlas-card').boundingBox();
            assert.ok(pill && legs && pill.x >= legs.x && pill.x <= legs.x + legs.width && pill.y >= legs.y && pill.y <= legs.y + legs.height, 'the selector pill sits at the landing in Bugmuck');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-bug-legs.png') });
            await page.click('#wld-side [data-wld-clear]').catch(() => undefined);
            await page.selectOption('#wld-act', '');
            await page.click('[data-wld-mode="graph"]');
        } else {
            await page.locator('#wld-viewport .wld-edge').first().click({ force: true });
            await pump();
            assert.ok((await page.locator('#wld-side').innerText()).includes('DEPARTURE'), 'contract panel renders');
        }
        if (await page.locator('#wld-side [data-wld-clear]').count()) await page.click('#wld-side [data-wld-clear]');
        await page.click('#wld-side [data-wld-insp-tab="summary"]');
    });

    if (rom) {
        await test('Pseudo rooms checkbox splits the Dark Forest (maze maps), the castle sides and the waterfall halves', async () => {
            await page.click('[data-wld-menu="more"]');
            const cb = page.locator('#wld-split-forest');
            assert.strictEqual(await cb.count(), 1);
            assert.strictEqual(await cb.isChecked(), true);
            await page.click('[data-wld-menu="more"]');
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="8705"]').count(), 1, 'Part 1 pseudo room 0x2201 present');
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="8706"]').count(), 1, 'Part 2 pseudo room 0x2202 present');
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="34"]').count(), 0, 'Raw room 0x22 hidden when split');

            await page.selectOption('#wld-act', 'Gothica');
            await page.click('[data-wld-mode="atlas"]');
            await pump();
            await page.click('#wld-rail [data-wld-room="8705"]');
            await pump();
            await page.waitForSelector('#wld-viewport [data-wld-img-slot="8705"] image', { timeout: 5000 });
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-dark-forest-part1.png') });
            await page.click('#wld-rail [data-wld-room="8706"]');
            await pump();
            await page.waitForSelector('#wld-viewport [data-wld-img-slot="8706"] image', { timeout: 5000 });
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-dark-forest-part2.png') });

            // Castle 0x7C: Ebon Keep side 0x7C01, Ivor Tower side 0x7C02 (palette set 7 vs the map's own colours).
            for (const id of [0x7c01, 0x7c02]) {
                await page.click(`#wld-rail [data-wld-room="${id}"]`);
                await pump();
                await page.waitForSelector(`#wld-viewport [data-wld-img-slot="${id}"] image`, { timeout: 5000 });
            }
            assert.ok((await page.locator(`#wld-viewport [data-wld-node="${0x7c01}"] .wld-atlas-prop`).textContent())?.includes('LOAD_EAST_CASTLE = 1'), 'the header names what makes the place');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-castle-sides.png') });
            await page.selectOption('#wld-act', 'Antiqua');
            await pump();
            for (const id of [0x6b02, 0x6b01]) {
                await page.click(`#wld-rail [data-wld-room="${id}"]`);
                await pump();
                await page.waitForSelector(`#wld-viewport [data-wld-img-slot="${id}"] image`, { timeout: 5000 });
            }
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-waterfall-halves.png') });
            await page.selectOption('#wld-act', 'Gothica');
            await pump();

            await page.click('[data-wld-menu="more"]');
            await cb.uncheck();
            await pump();
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="34"]').count(), 1, 'Raw room 0x22 restored when unchecked');
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="8705"]').count(), 0);
            assert.strictEqual(await page.locator('#wld-viewport [data-wld-node="124"]').count(), 1, 'Raw castle map 0x7C restored when unchecked');
            assert.strictEqual(await page.locator(`#wld-viewport [data-wld-node="${0x7c01}"]`).count(), 0);

            await cb.check();
            await pump();
            await page.click('[data-wld-menu="more"]');
            await page.selectOption('#wld-act', '');
            await page.click('[data-wld-mode="graph"]');
        });
    }

    if (rom) {
        await test('Door Randomizer bar: Generate draws a chaos seed with proof colours and workarounds; Play builds it; Vanilla restores', async () => {
            await page.click('[data-wld-mode="atlas"]');
            await page.click('[data-wld-menu="kinds"]');
            await page.click('[data-wld-preset="doors"]');
            await page.click('[data-wld-menu="kinds"]');
            await page.fill('#wld-seed', '42');
            await page.click('[data-wld-rando="chaos"]');
            await pump();
            assert.strictEqual(await page.locator('[data-wld-rando="chaos"].is-sel').count(), 1);
            const note = await page.textContent('#wld-seed-note');
            assert.ok(note && /Seed 42: \d+ proven/.test(note), `the bar names the seed and its proof (${note})`);
            assert.ok((await page.textContent('#wld-hud'))?.includes('Seed 42'), 'HUD legend is the seed\'s');
            const side = (await page.locator('#wld-side').textContent()) ?? '';
            assert.ok(side.includes('Seed 42') && side.includes('2-way pairs'), 'the overview summarizes the seed');
            assert.ok(await page.locator('#wld-viewport [stroke="#3fb950"]').count() > 0, 'proven connections are drawn green');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-seed-42.png') });

            // The raptors fight 0x5c is kept, the door around it is shuffled: its way out (#406) follows the village branch #219.
            await page.locator('#wld-side .wld-erow[data-wld-edge="406"]').first().dispatchEvent('click');
            await pump();
            const detour = (await page.locator('#wld-side').textContent()) ?? '';
            assert.ok(detour.includes("detour on #219's door"), `the raptors exit names the door it follows (${detour.slice(0, 200)})`);
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-seed-detour.png') });
            await page.click('#wld-side [data-wld-clear]').catch(() => undefined);
            await pump();

            // A connection: its panel says where it leads now and what was added (since v0.525 seed 42 may have no
            // failed or untested group, which open by themselves).
            if (!(await page.locator('#wld-side details[open] .wld-erow').count())) await page.locator('#wld-side details.wld-seed-group summary').first().click();
            await page.locator('#wld-side details[open] .wld-erow').first().click();
            await pump();
            const panel = (await page.locator('#wld-side').textContent()) ?? '';
            assert.ok(/connection #\d+/.test(panel) && panel.includes('Workarounds') && panel.includes('Now'), 'connection panel shows the seed wiring');
            if (process.env.WORLD_TAB_SHOT) await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-seed-connection.png') });

            await page.click('#wld-play');
            assert.ok(await page.locator('[data-ui-export="wld-play"] [data-ui-export-start="vanilla"]').isChecked(), 'the seed starts as a new game');
            await page.locator('[data-ui-export="wld-play"] [data-ui-export-target="play"]').check();
            await page.locator('[data-ui-export="wld-play"] .ui-export-go').click();
            await pump();
            assert.deepStrictEqual(played.at(-1), { name: 'evermore-doors-chaos-42', size: 0x400000 }, 'Play stages the 4 MB seed ROM');
            assert.ok((await page.textContent('#wld-seed-note'))?.includes('Playing: seed 42'));

            await page.click('[data-wld-rando="vanilla"]');
            await pump();
            assert.ok(!(await page.textContent('#wld-hud'))?.includes('Seed 42'), 'Vanilla restores the vanilla colouring');
            await page.click('#wld-side [data-wld-clear]').catch(() => undefined);
            await page.click('[data-wld-mode="graph"]');
        });
    }

    await test('no page errors', () => assert.deepStrictEqual(errors, []));
    await browser.close();
}

(async () => {
    await unit();
    const rom = ROM && existsSync(ROM) ? readFileSync(ROM) : null;
    await dom(rom);
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
})();
