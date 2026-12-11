// Ownership: the Dark Forest tab's browser controller — algorithm sidebar, floating center-left
// Things-to-Do / Reverse-mode / Wings overlay, bottom UI toggle bar, Settings / Room / Stats
// inspector, pan & pinch-to-zoom viewport, in-game Room 0x22 step-through, Test Maze, and ⓘ popover.
// Bundled by tools/bundle-pages.mts as dist/webview/dark-forest-tab.js (global DarkForestTab).

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import type { ExportTarget } from '../../../../core/webview/ui/export-button.dom';
import type { Maze, Side } from '../model/maze';
import {
    DEFAULT_ROOM22_TRIGGERS,
    evaluateTriggers,
    initialOobState,
    interForestSummary,
} from '../model/oob';
import type { OobState, StepTrigger } from '../model/oob';
import type { BoySpritePicture, MazeProjection, ProjectionMode, RoomPictures } from '../model/projection';
import { mapNodeEquals, mapNodeLabel, solveMazeRoute } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute, SpecialRoomId } from '../model/route-solver';
import type { TemplateCollisionGrid } from '../model/trigger-nav';
import { renderMapSvg, renderStageOverlay } from './dark-forest-map.dom';
import type { MapMazeView, MapOverlayToggles, MapPicture, RouteDisplayMode, SolverUiState, TodoStopId } from './dark-forest-map.dom';
import { renderRoomInspectorPanel, routeSteps } from './dark-forest-oob.dom';
import type { FullRoomPicture, MiniZoomMode, OobMapPicture, RouteStepEntry, StepTrack } from './dark-forest-oob.dom';

interface Picture extends MapPicture {
    roomUri?: string;
    width: number;
    height: number;
}
interface MazeMetrics {
    cover: number;
    reach: number;
    stretch: number;
    avgRun: number;
    turns: number;
    longestRoute: number[];
    altRouteCount: number;
}
interface MazeView extends MapMazeView {
    label: string;
    seed: number | null;
    routes: number[][];
    metrics?: MazeMetrics;
    owlMode?: ResolvedOwlMode;
    totalRouteCells?: number;
    extrasLost: number[];
    stats: { cells: number; links: number; loops: number; deadEnds: number; junctions: number; route: number[]; reachable: boolean };
}

type StageMode = 'map' | 'test';
type Level = 'easy' | 'medium' | 'hard' | 'insane';
type Algo = 'vanilla' | 'baked' | 'baked-same' | 'binary' | 'growing' | 'wandering';
type ShiftMode = 'off' | 'enter' | 'transition' | 'timer';
type OwlMode = 'auto' | 'all' | 'junctions' | '75' | '50' | '25' | 'off';
type ResolvedOwlMode = Exclude<OwlMode, 'auto'>;
type InspectorTab = 'settings' | 'room' | 'stats' | 'play';
type StartExitKey = 'entrance' | 'doubles' | 'bridge' | 'boss';

const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'insane'];
const MODE: Record<Exclude<Algo, 'vanilla'>, 'rom' | 'game' | 'wander'> = {
    baked: 'rom',
    'baked-same': 'rom',
    binary: 'game',
    growing: 'game',
    wandering: 'wander',
};

const ALGO_META: Record<Algo, { title: string; sub: string; blurb: string }> = {
    vanilla: {
        title: 'Vanilla',
        sub: 'Original ROM · Square USA, 1995',
        blurb: 'The original 140-cell forest layout read straight from room 0x22\'s scripts.',
    },
    baked: {
        title: 'Growing Tree',
        sub: 'Pre-baked · Custom shape',
        blurb: 'Jamis Buck\'s Growing Tree: searches 40–80 candidates offline with a new footprint and exit spots, then bakes the best chain into the extended ROM.',
    },
    'baked-same': {
        title: 'Growing Tree',
        sub: 'Pre-baked · Vanilla shape',
        blurb: 'Jamis Buck\'s Growing Tree: keeps the original 140 cells and 4 exit positions while re-carving every interior wall.',
    },
    growing: {
        title: 'Growing Tree',
        sub: 'In-Game · Way-first',
        blurb: 'Jamis Buck\'s Growing Tree compiled to Everscript: carves a winding path to the exit first, then grows side branches in the background on every visit.',
    },
    binary: {
        title: 'Binary Tree',
        sub: 'In-Game · Fast',
        blurb: 'Classic Binary Tree in Everscript: a single fast pass pointing every cell south or toward one corner, forming L-shaped border corridors.',
    },
    wandering: {
        title: 'Wandering',
        sub: 'In-Game · Blocks',
        blurb: 'Splits each part into 3×3 room blocks along a pre-planned serpentine coarse route, then grows a hunt-and-kill tree inside each block.',
    },
};

const AUTO_OWL_LABEL: Record<Level, string> = {
    easy: 'All route cells (100%)',
    medium: 'Most route cells (75%)',
    hard: 'Sparse (50%)',
    insane: 'Rare (25%)',
};

const SHIFT_HINT: Record<ShiftMode, string> = {
    off: 'Maze stays fixed until you leave room 0x22.',
    enter: 'Runs extra Origin Shift moves right after generation.',
    transition: 'Shifts passages on every step between cells.',
    timer: 'Shifts passages automatically every ~2 seconds.',
};

const esc = (s: unknown): string =>
    String(s == null ? '' : s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c],
    );
const pct = (v: number): string => `${Math.round(v * 100)}%`;

const EXIT_NAMES: Record<string, string> = {
    entrance: 'Waterfall · 0x21',
    doubles: 'Doubles · 0x1F',
    bridge: 'Bridge · 0x1F',
    boss: 'Timberdrake · 0x20',
};
const SIDE_NAMES: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
const DIR_ARROWS: Record<Side, string> = { N: '↑ North', E: '→ East', S: '↓ South', W: '← West' };

function toMaze(m: MazeView): Maze {
    return { cells: new Map(m.cells), exits: m.exits as Maze['exits'] };
}

function setupDarkForestTab(post: (msg: object) => void, activeTab: string): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const found = document.querySelector<HTMLElement>('.dfo-pane');
    if (!found || !found.dataset || found.dataset.dfoBound) return;
    const pane: HTMLElement = found;
    pane.dataset.dfoBound = '1';

    const st = {
        requested: false,
        oobMapRequested: false,
        error: '',
        noRom: false,
        pictures: new Map<number, Picture>(),
        roomPictures: null as RoomPictures | null,
        fullRooms: null as Record<SpecialRoomId, FullRoomPicture> | null,
        areaVariants: null as Record<string, string> | null,
        templateCollisions: null as Record<number, TemplateCollisionGrid> | null,
        boySprite: null as BoySpritePicture | null,
        stepTriggers: [...DEFAULT_ROOM22_TRIGGERS] as StepTrigger[],
        oobMap: null as OobMapPicture | null,
        keep: [] as number[],
        vanilla: undefined as MazeView | undefined,
        mazes: {} as Partial<Record<Level, MazeView>>,
        stageMode: 'map' as StageMode,
        algo: 'vanilla' as Algo,
        level: 'medium' as Level,
        projection: 'ingame' as ProjectionMode,
        routeDisplay: 'both' as RouteDisplayMode,
        toggles: {
            altRoutes: false,
            roomNums: true,
            sniffSpots: true,
            owls: true,
            oobLayouts: true,
            grid: true,
        } as MapOverlayToggles,
        reverseMode: false,
        inspectorTab: 'settings' as InspectorTab,
        lastNonTestTab: 'settings' as InspectorTab,
        selectedNode: null as MapNode | null,
        selectedVoidTemplate: null as number | null,
        stepTrack: 'oob' as StepTrack,
        hover: -1,
        hoverVoid: -1,
        hoverVoidTpl: 0,
        hoverRoom: '' as '' | SpecialRoomId,
        pending: false,
        play: '',
        playWarn: false,
        infoOpen: false,
        currentProjection: null as MazeProjection | null,
        solver: {
            start: { kind: 'room', room: 'waterfall' },
            goal: { kind: 'room', room: 'timberdrake' },
            visitWaterfall: false,
            visitAlchemist: false,
            visitDoubles: false,
            visitOglin: false,
            visitTimberdrake: false,
            wings: 0,
            stepIndex: 0,
            miniZoom: 'step',
        } as SolverUiState,
        test: {
            startExit: 'entrance' as StartExitKey,
            state: null as OobState | null,
            history: [] as { fromCell: number; side: Side; sec: number; state: OobState }[],
            elapsedSec: 0,
            visited: new Set<number>(),
            revealRoom: false,
            notice: '',
        },
        view: {
            scale: 1,
            panX: 0,
            panY: 0,
            isFit: true,
            contentW: 700,
            contentH: 900,
        },
    };

    const $ = (id: string) => document.getElementById(id)!;
    const seedInput = () => $('dfo-seed') as HTMLInputElement;
    const shiftSelect = () => $('dfo-shift') as HTMLSelectElement;
    const owlSelect = () => $('dfo-owls') as HTMLSelectElement;
    const loopsCheck = () => $('dfo-loops') as HTMLInputElement;
    const invincibleCheck = () => $('dfo-invincible') as HTMLInputElement;
    const viewportEl = () => $('dfo-viewport');
    const canvasEl = () => $('dfo-canvas');

    const current = (): MazeView | undefined => (st.algo === 'vanilla' ? st.vanilla : st.mazes[st.level]);
    const inGame = (): boolean => st.algo === 'binary' || st.algo === 'growing' || st.algo === 'wandering';
    const twisty = (): boolean => st.algo === 'growing';
    const shiftMode = (): ShiftMode => (inGame() ? (shiftSelect().value as ShiftMode) : 'off');
    const owlMode = (): OwlMode => (st.algo === 'vanilla' ? 'all' : (owlSelect().value as OwlMode));
    const isTabVisible = (): boolean => pane.style.display !== 'none' && !pane.hidden;

    const syncEndpoints = (): void => {
        st.solver.start = { kind: 'room', room: st.reverseMode ? 'timberdrake' : 'waterfall' };
        st.solver.goal = { kind: 'room', room: st.reverseMode ? 'waterfall' : 'timberdrake' };
    };

    // ── Pan & Pinch-to-Zoom ────────────────────────────────────────────────────────────────────
    function clampPan(px: number, py: number, scale: number): [number, number] {
        const vp = viewportEl();
        if (!vp) return [px, py];
        const wW = vp.clientWidth || 720;
        const wH = vp.clientHeight || 560;
        const cW = st.view.contentW * scale;
        const cH = st.view.contentH * scale;
        const sx = Math.round(wW * 0.5);
        const sy = Math.round(wH * 0.5);
        const minX = cW <= wW ? Math.round((wW - cW) / 2) - sx : wW - cW - sx;
        const maxX = cW <= wW ? Math.round((wW - cW) / 2) + sx : sx;
        const minY = cH <= wH ? Math.round((wH - cH) / 2) - sy : wH - cH - sy;
        const maxY = cH <= wH ? Math.round((wH - cH) / 2) + sy : sy;
        return [Math.max(minX, Math.min(maxX, px)), Math.max(minY, Math.min(maxY, py))];
    }

    function applyTransform(): void {
        const vp = viewportEl();
        const cv = canvasEl();
        const pill = $('dfo-zoom-pill');
        if (!vp || !cv || !pill) return;
        const staticView = st.stageMode === 'test' || st.noRom || Boolean(st.error) || !current();
        vp.classList.toggle('is-static', staticView);
        pill.hidden = staticView;
        if (staticView) {
            cv.style.transform = '';
            return;
        }
        const [cx, cy] = clampPan(st.view.panX, st.view.panY, st.view.scale);
        st.view.panX = cx;
        st.view.panY = cy;
        cv.style.transform = `translate(${Math.round(cx)}px, ${Math.round(cy)}px) scale(${st.view.scale})`;
        $('dfo-zoom-lvl').textContent = `${Math.round(st.view.scale * 100)}%`;
    }

    function fitViewport(): void {
        const vp = viewportEl();
        if (!vp || st.stageMode === 'test' || st.noRom || st.error || !current()) {
            applyTransform();
            return;
        }
        const wW = vp.clientWidth || 720;
        const wH = vp.clientHeight || 560;
        const pad = 8;
        const maxScale = 2.0;
        const fullScale = Math.max(0.25, Math.min((wW - pad * 2) / st.view.contentW, (wH - pad * 2) / st.view.contentH, maxScale));
        const ov = document.getElementById('dfo-stage-overlay');
        const ovRight = ov && !ov.hidden && ov.offsetWidth > 0 ? ov.offsetLeft + ov.offsetWidth + 8 : 0;
        let scale = fullScale;
        let leftShift = 0;
        if (ovRight > 0 && (wW - st.view.contentW * fullScale) / 2 < ovRight) {
            if (st.view.contentW * fullScale <= wW - ovRight - pad) {
                leftShift = ovRight;
            } else if (wW > ovRight + 240) {
                scale = Math.max(0.25, Math.min((wW - ovRight - pad) / st.view.contentW, (wH - pad * 2) / st.view.contentH, maxScale));
                leftShift = ovRight;
            }
        }
        st.view.scale = scale;
        st.view.isFit = true;
        st.view.panX = Math.round(leftShift + (wW - leftShift - pad - st.view.contentW * scale) / 2);
        st.view.panY = Math.round((wH - st.view.contentH * scale) / 2);
        applyTransform();
    }

    function zoomAt(nextScale: number, cx: number, cy: number): void {
        const clamped = Math.max(0.25, Math.min(5, nextScale));
        const prev = st.view.scale || 1;
        if (Math.abs(clamped - prev) < 1e-4) return;
        st.view.isFit = false;
        st.view.panX = cx - (cx - st.view.panX) * (clamped / prev);
        st.view.panY = cy - (cy - st.view.panY) * (clamped / prev);
        st.view.scale = clamped;
        applyTransform();
    }

    // ── Host requests ──────────────────────────────────────────────────────────────────────────
    function request(): void {
        if (st.requested) return;
        st.requested = true;
        if (!seedInput().value) seedInput().value = String(Math.floor(Math.random() * 100000));
        post({ command: 'forestInit' });
    }

    function requestOobMap(): void {
        if (st.oobMapRequested || st.noRom) return;
        st.oobMapRequested = true;
        post({ command: 'forestOobMap' });
    }

    // ── Route solver cache & selection helpers ─────────────────────────────────────────────────
    let mapRouteCache: { mazeView: MazeView; key: string; footRoute: SolvedMazeRoute; oobRoute: SolvedMazeRoute } | null = null;
    function mapSolverContext(m: MazeView): { maze: Maze; footRoute: SolvedMazeRoute; oobRoute: SolvedMazeRoute } {
        syncEndpoints();
        const maze = toMaze(m);
        const key = [
            m.label,
            m.seed,
            m.cells.length,
            st.reverseMode ? 'REV1' : 'REV0',
            st.solver.visitWaterfall ? 'F1' : 'F0',
            st.solver.visitAlchemist ? 'A1' : 'A0',
            st.solver.visitDoubles ? 'D1' : 'D0',
            st.solver.visitOglin ? 'O1' : 'O0',
            st.solver.visitTimberdrake ? 'T1' : 'T0',
            `W${st.solver.wings}`,
            st.stepTriggers.length,
        ].join('|');
        if (mapRouteCache && mapRouteCache.mazeView === m && mapRouteCache.key === key) {
            return { maze, footRoute: mapRouteCache.footRoute, oobRoute: mapRouteCache.oobRoute };
        }
        const common = {
            start: st.solver.start,
            goal: st.solver.goal,
            visitWaterfall: st.solver.visitWaterfall,
            visitAlchemist: st.solver.visitAlchemist,
            visitDoubles: st.solver.visitDoubles,
            visitOglin: st.solver.visitOglin,
            visitTimberdrake: st.solver.visitTimberdrake,
            wings: st.solver.wings,
            triggers: st.stepTriggers,
        };
        const solveRoute = (oob: boolean): SolvedMazeRoute => {
            const preferred = solveMazeRoute(maze, { ...common, oob, avoidDoubles: !st.solver.visitDoubles });
            if (preferred.reachable || st.solver.visitDoubles) return preferred;
            return solveMazeRoute(maze, { ...common, oob, avoidDoubles: false });
        };
        const footRoute = solveRoute(false);
        const oobRoute = solveRoute(true);
        mapRouteCache = { mazeView: m, key, footRoute, oobRoute };
        return { maze, footRoute, oobRoute };
    }

    function effectiveTrack(): StepTrack {
        if (st.routeDisplay === 'foot') return 'foot';
        if (st.routeDisplay === 'oob') return 'oob';
        return st.stepTrack;
    }

    function activeRouteSteps(m: MazeView): RouteStepEntry[] {
        const { footRoute, oobRoute } = mapSolverContext(m);
        const r = effectiveTrack() === 'foot' ? footRoute : oobRoute;
        return routeSteps(r);
    }

    function ensureSelectedNode(m: MazeView | undefined, forceFirst = false): void {
        if (!m) { st.selectedNode = null; st.selectedVoidTemplate = null; return; }
        const steps = activeRouteSteps(m);
        const cellSet = new Set(m.cells.map(([c]) => c));
        if (!forceFirst && st.selectedNode) {
            if (st.selectedNode.kind === 'room') return;
            const selCell = st.selectedNode.cell;
            if (cellSet.has(selCell)) return;
            if (selCell >= 0 && selCell < 256) return; // OOB void tiles stay selectable
            if (steps.some((s) => s.node.kind === 'cell' && s.node.cell === selCell)) return;
        }
        const firstStep = steps[0];
        if (firstStep) {
            st.selectedNode = firstStep.node;
            st.selectedVoidTemplate = firstStep.outHop?.oobStep?.from.template ?? null;
            st.solver.stepIndex = 0;
        } else {
            const firstCell = m.cells[0]?.[0];
            st.selectedNode = firstCell !== undefined ? { kind: 'cell', cell: firstCell } : { kind: 'room', room: 'waterfall' };
            st.selectedVoidTemplate = null;
            st.solver.stepIndex = 0;
        }
    }

    function resetTestState(startExit: StartExitKey = st.test.startExit): void {
        const m = current();
        st.test.startExit = startExit;
        st.test.history = [];
        st.test.elapsedSec = 0;
        st.test.notice = '';
        if (!m) { st.test.state = null; st.test.visited = new Set(); return; }
        const init = initialOobState(toMaze(m), startExit);
        st.test.state = init;
        st.test.visited = new Set([init.cell]);
    }

    // ── Stage modes ────────────────────────────────────────────────────────────────────────────
    function mapStageHtml(m: MazeView): string {
        const { maze, footRoute, oobRoute } = mapSolverContext(m);
        const steps = activeRouteSteps(m);
        let activeStep: RouteHop | null = null;
        let activeStepPortalFrom: RouteHop['roomPortal'] = undefined;
        if (st.inspectorTab === 'room' && st.routeDisplay !== 'off' && steps.length > 0) {
            let idx = Math.max(0, Math.min(steps.length - 1, st.solver.stepIndex));
            if (st.selectedNode && !mapNodeEquals(steps[idx].node, st.selectedNode)) {
                const sel = st.selectedNode;
                const match = steps.findIndex((s) => mapNodeEquals(s.node, sel));
                if (match >= 0) idx = match;
            }
            const entry = steps[idx];
            if (entry && st.selectedNode && mapNodeEquals(entry.node, st.selectedNode)) {
                activeStep = entry.outHop;
                activeStepPortalFrom = entry.inHop?.roomPortal;
            }
        }
        const { html, projection } = renderMapSvg({
            maze,
            mazeView: m,
            isVanilla: st.algo === 'vanilla',
            pictures: st.pictures,
            roomPictures: st.roomPictures,
            boySprite: st.boySprite,
            projectionMode: st.projection,
            routeDisplay: st.routeDisplay,
            toggles: st.toggles,
            solver: st.solver,
            selectedNode: st.selectedNode,
            footRoute,
            oobRoute,
            activeStep,
            activeStepPortalFrom,
        });
        st.currentProjection = projection;
        st.view.contentW = projection.width;
        st.view.contentH = projection.height;
        return html;
    }

    function renderFloatingOverlay(m: MazeView | undefined): void {
        const ov = $('dfo-stage-overlay');
        if (!m || st.stageMode !== 'map' || st.noRom || st.error) {
            ov.hidden = true;
            ov.innerHTML = '';
            return;
        }
        syncEndpoints();
        ov.hidden = false;
        ov.innerHTML = renderStageOverlay({
            maze: toMaze(m),
            solver: st.solver,
            reverseMode: st.reverseMode,
            routeDisplay: st.routeDisplay,
        });
    }

    function testStageHtml(m: MazeView): string {
        if (!st.test.state) resetTestState();
        const s = st.test.state!;
        if (s.exited) {
            const toLabel = EXIT_NAMES[s.exited.label] ?? s.exited.label;
            return (
                '<div class="dfo-test-wrap">' +
                '<div class="dfo-test-banner">' +
                '<div class="dfo-stat-h">Maze Complete!</div>' +
                `<div>Reached <strong>${esc(toLabel)}</strong> from cell <span class="dfo-mono">${s.exited.cell}</span> in <span class="dfo-mono">${st.test.history.length}</span> steps (<span class="dfo-mono">${st.test.elapsedSec.toFixed(1)} s</span>, ${st.test.visited.size} unique cells visited).</div>` +
                '<div class="dfo-seed-row">' +
                '<button type="button" class="dfo-btn dfo-btn-primary" id="dfo-test-again">Play Again</button>' +
                (st.test.startExit === 'entrance' ? '<button type="button" class="dfo-btn" id="dfo-test-part2">Test Part 2 (Bridge)</button>' : '') +
                '</div></div></div>'
            );
        }

        const p = st.pictures.get(s.template);
        const imgSrc = p?.roomUri || p?.uri || '';
        const openSides = (p?.sides ?? '').split('') as Side[];
        const doorsHtml = openSides.map((side) => (
            `<button type="button" class="dfo-test-door dfo-test-door-${side}" data-dfo-test-dir="${side}" title="Walk ${SIDE_NAMES[side]} (Arrow key)">${DIR_ARROWS[side]}</button>`
        )).join('');

        return (
            '<div class="dfo-test-wrap">' +
            '<div class="dfo-test-room">' +
            (imgSrc ? `<img class="dfo-test-img" src="${imgSrc}" alt="Area ${s.area}">` : `<div class="dfo-empty">Area ${s.area} (Template ${s.template})</div>`) +
            doorsHtml +
            '</div>' +
            `<div class="dfo-dim">Use Arrow keys (<span class="dfo-mono">↑ → ↓ ←</span>) or click an exit trigger above.${st.test.revealRoom ? ` Room <span class="dfo-mono">#${s.cell}</span> · Template <span class="dfo-mono">${s.template}</span>.` : ' Navigation is blind — enable "Reveal cell #" in the bar to check coordinates.'}</div>` +
            '</div>'
        );
    }

    function renderStageBar(m: MazeView | undefined): void {
        const bar = $('dfo-stage-bar');
        if (!m || st.noRom || st.error || st.stageMode === 'map') {
            bar.hidden = true;
            bar.innerHTML = '';
            return;
        }
        bar.hidden = false;
        if (!st.test.state) resetTestState();
        bar.innerHTML =
            '<label>Start <select class="dfo-select" id="dfo-test-start">' +
            `<option value="entrance"${st.test.startExit === 'entrance' ? ' selected' : ''}>Waterfall (0x21)</option>` +
            `<option value="bridge"${st.test.startExit === 'bridge' ? ' selected' : ''}>Bridge (0x1F)</option>` +
            '</select></label>' +
            '<button type="button" class="dfo-btn" id="dfo-test-reset">Reset</button>' +
            `<label class="dfo-check"><input type="checkbox" id="dfo-test-reveal"${st.test.revealRoom ? ' checked' : ''}><span>Reveal cell #</span></label>` +
            `<span class="dfo-dim">Steps: <span class="dfo-mono">${st.test.history.length}</span> · Est: <span class="dfo-mono">${st.test.elapsedSec.toFixed(1)} s</span> · Seen: <span class="dfo-mono">${st.test.visited.size}</span></span>`;
    }

    function hoverHtml(m: MazeView): string {
        if (st.stageMode === 'test') {
            if (st.test.notice) return esc(st.test.notice);
            const s = st.test.state;
            if (!s) return '';
            if (s.exited) return `Exited to ${esc(EXIT_NAMES[s.exited.label] ?? s.exited.label)} in ${st.test.history.length} steps (${st.test.elapsedSec.toFixed(1)} s).`;
            const sides = (st.pictures.get(s.template)?.sides ?? '').split('').map((x) => SIDE_NAMES[x]).join(', ');
            return (st.test.revealRoom ? `Cell <span class="dfo-mono">${s.cell}</span> · Template <span class="dfo-mono">${s.template}</span> · ` : 'Blind run · ') + `open ${esc(sides)} · use ↑ → ↓ ← or click an exit`;
        }

        if (st.hoverRoom) {
            const rLabel = mapNodeLabel({ kind: 'room', room: st.hoverRoom });
            return `${esc(rLabel)} — click to inspect room in-game.`;
        }
        if (st.hoverVoid >= 0) {
            return `OOB void room <span class="dfo-mono">#${st.hoverVoid}</span> (row ${Math.floor(st.hoverVoid / 10)}, col ${st.hoverVoid % 10}) · template <span class="dfo-mono">${st.hoverVoidTpl}</span> · click to inspect`;
        }
        if (st.hover < 0) {
            const selTxt = st.selectedNode ? `Selected: ${esc(mapNodeLabel(st.selectedNode))}` : 'Click any room or tile to view it in-game';
            return `<span class="dfo-dim">Click any room or tile to render it in-game · ${selTxt}</span>`;
        }
        const t = new Map(m.cells).get(st.hover);
        const p = t ? st.pictures.get(t) : undefined;
        const sides = p ? p.sides.split('').map((s) => SIDE_NAMES[s]).join(', ') : '';
        const extra = m.extrasKept.includes(st.hover)
            ? ' · keeps sniff spot / sign / NPC'
            : m.extrasLost.includes(st.hover)
                ? ' · extra disabled (template changed)'
                : '';
        return `Room <span class="dfo-mono">#${st.hover}</span> (row ${Math.floor(st.hover / 10)}, col ${st.hover % 10}) · template <span class="dfo-mono">${t}</span> (area ${p?.area}) · open ${esc(sides)}${extra} · click to inspect`;
    }

    function canvasHtml(): string {
        if (st.noRom) {
            return (
                '<div class="dfo-empty">' +
                '<div>No Secret of Evermore ROM is loaded. Load a ROM to view room 0x22 and generate forests.</div>' +
                '<button type="button" class="dfo-btn dfo-btn-primary" id="dfo-switch-rom">Switch ROM…</button>' +
                '</div>'
            );
        }
        if (st.error) return `<div class="dfo-empty is-warn">${esc(st.error)}</div>`;
        const m = current();
        if (!m) return `<div class="dfo-empty">${st.pending ? 'Generating forest…' : 'Reading the forest from the ROM…'}</div>`;
        if (st.stageMode === 'test') return testStageHtml(m);
        return mapStageHtml(m);
    }

    // ── Inspector panels ───────────────────────────────────────────────────────────────────────
    function renderRoomPanel(): void {
        const panel = $('dfo-panel-room');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM to inspect rooms.' : 'Waiting for maze…'}</div>`;
            return;
        }
        ensureSelectedNode(m);
        const { maze, footRoute, oobRoute } = mapSolverContext(m);
        panel.innerHTML = renderRoomInspectorPanel({
            maze,
            mazeView: m,
            isVanilla: st.algo === 'vanilla',
            selectedNode: st.selectedNode ?? { kind: 'room', room: 'waterfall' },
            selectedVoidTemplate: st.selectedVoidTemplate,
            routeDisplay: st.routeDisplay,
            stepTrack: effectiveTrack(),
            stepIndex: st.solver.stepIndex,
            miniZoom: st.solver.miniZoom,
            footRoute,
            oobRoute,
            pictures: st.pictures,
            areaVariants: st.areaVariants,
            templateCollisions: st.templateCollisions,
            oobMap: st.oobMap,
            roomPictures: st.roomPictures,
            fullRooms: st.fullRooms,
            stepTriggers: st.stepTriggers,
            boySprite: st.boySprite,
        });
    }

    function renderStats(): void {
        const panel = $('dfo-panel-stats');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM to inspect maze stats.' : 'Generating…'}</div>`;
            return;
        }
        const { maze, footRoute, oobRoute } = mapSolverContext(m);
        const saved = oobRoute.reachable && footRoute.reachable
            ? Math.max(0, footRoute.totalSec - oobRoute.totalSec)
            : 0;
        const sum = interForestSummary(maze);
        const s = m.stats;
        const v = st.vanilla;
        const generated = st.algo !== 'vanilla';
        const met = m.metrics;
        const kv = (k: string, val: string) => `<span class="dfo-kv-k">${k}</span><span class="dfo-kv-v">${val}</span>`;
        const exitCell = (label: string) => {
            const e = m.exits.find((x) => x.label === label);
            return e ? `#${e.cell} (${e.side} → ${e.to})` : '–';
        };
        const routeTxt = (i: number): string => {
            const n = s.route[i];
            if (n === undefined) return '–';
            return `${n} steps` + (v && generated && v.stats.route[i] !== undefined ? ` <span class="dfo-dim">(vanilla ${v.stats.route[i]})</span>` : '');
        };
        const longestTxt = met ? met.longestRoute.map((n, i) => `P${i + 1}: ${n}`).join(' / ') : '–';
        const owlPct = m.totalRouteCells ? Math.round((m.owls.length / m.totalRouteCells) * 100) : 0;

        panel.innerHTML =
            '<div class="dfo-stat-card">' +
            `<div class="dfo-stat-h">Fastest Routes${st.reverseMode ? ' · Reverse' : ''}</div>` +
            '<div class="dfo-kv">' +
            `<span class="dfo-kv-k"><span class="dfo-leg-item"><span class="dfo-swatch is-foot"></span><span>By foot</span></span></span>` +
            `<span class="dfo-kv-v">${footRoute.reachable ? `${footRoute.totalSec.toFixed(1)} s (${Math.round(footRoute.totalDistPx)} px · ${footRoute.totalSteps} hops)` : 'Unreachable'}</span>` +
            `<span class="dfo-kv-k"><span class="dfo-leg-item"><span class="dfo-swatch is-oob"></span><span>With OOB</span></span></span>` +
            `<span class="dfo-kv-v">${oobRoute.reachable ? `${oobRoute.totalSec.toFixed(1)} s (${Math.round(oobRoute.totalDistPx)} px · ${oobRoute.totalSteps} hops)` : 'Unreachable'}</span>` +
            (saved > 0 ? `<span class="dfo-kv-k">OOB time saved</span><span class="dfo-kv-v">−${saved.toFixed(1)} s</span>` : '') +
            `<span class="dfo-kv-k">Wings used</span><span class="dfo-kv-v">${(oobRoute.reachable ? oobRoute : footRoute).wingsUsed} / ${st.solver.wings}</span>` +
            '</div></div>' +
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Key Rooms &amp; Distance</div>' +
            '<div class="dfo-kv">' +
            kv('Part 1 rows', `${sum.part1Rows[0]}–${sum.part1Rows[1]} (${sum.part1Rows[0] * 10}–${sum.part1Rows[1] * 10 + 9})`) +
            kv('Part 2 rows', `${sum.part2Rows[0]}–${sum.part2Rows[1]} (${sum.part2Rows[0] * 10}–${sum.part2Rows[1] * 10 + 9})`) +
            kv('Empty gap', `${sum.emptyRows} rows (${sum.emptyStartRow * 10}–${sum.emptyEndRow * 10 + 9})`) +
            kv('Doubles → Bridge', sum.doublesToBridgeCells !== null ? `Δ+${sum.doublesToBridgeCells} (M ${sum.doublesToBridgeManhattan})` : '–') +
            kv('Waterfall → Boss', sum.entranceToBossCells !== null ? `Δ+${sum.entranceToBossCells} (M ${sum.entranceToBossManhattan})` : '–') +
            kv('Waterfall', exitCell('entrance')) +
            kv('Doubles', exitCell('doubles')) +
            kv('Bridge', exitCell('bridge')) +
            kv('Timberdrake', exitCell('boss')) +
            kv('Alchemy (95)', sum.alchemistPresent ? (generated && !m.extrasKept.includes(95) ? 'Off (changed)' : 'Active (#95)') : 'Not in maze') +
            kv('Oglin (155)', sum.oglinPresent ? (generated && !m.extrasKept.includes(155) ? 'Off (changed)' : 'Active (#155)') : 'Not in maze') +
            '</div></div>' +
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Grid</div>' +
            '<div class="dfo-kv">' +
            kv('Cells', String(s.cells)) +
            kv('Loops', String(s.loops)) +
            kv('Dead ends', String(s.deadEnds)) +
            kv('Junctions', String(s.junctions)) +
            (st.algo === 'baked' || st.algo === 'baked-same' ? kv('Changed', `${m.changed.length} / ${s.cells}`) : '') +
            '</div></div>' +
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Routes &amp; Owls</div>' +
            '<div class="dfo-kv">' +
            kv('Part 1 shortest', routeTxt(0)) +
            kv('Part 2 shortest', routeTxt(1)) +
            kv('Longest simple', longestTxt) +
            kv('Alternate routes', String(met?.altRouteCount ?? m.altRoutes?.length ?? 0)) +
            kv('Guide owls', `${m.owls.length}${m.totalRouteCells ? ` (${owlPct}%)` : ''}`) +
            '</div></div>' +
            (met
                ? '<div class="dfo-stat-card">' +
                  '<div class="dfo-stat-h">Path Shape</div>' +
                  '<div class="dfo-kv">' +
                  kv('Route coverage', pct(met.cover)) +
                  kv('1-step reach', pct(met.reach)) +
                  kv('Stretch factor', `${met.stretch.toFixed(2)}×`) +
                  kv('Avg straight run', `${met.avgRun.toFixed(1)} cells`) +
                  kv('Route turns', String(met.turns)) +
                  '</div></div>'
                : '');
    }

    function renderPlayInspector(): void {
        const panel = $('dfo-panel-play');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM first.' : 'Waiting for maze…'}</div>`;
            return;
        }
        if (!st.test.state) resetTestState();
        const s = st.test.state!;
        const trail = st.test.history.slice(-14).reverse().map((h, i) => {
            const idx = st.test.history.length - i;
            const toTxt = h.state.exited ? `EXIT (${EXIT_NAMES[h.state.exited.label] ?? h.state.exited.label})` : (st.test.revealRoom ? `#${h.state.cell}` : 'room');
            return `<tr><td class="dfo-mono">#${idx}</td><td>${esc(SIDE_NAMES[h.side])}</td><td class="dfo-mono">${esc(toTxt)}</td><td class="dfo-mono">${h.sec.toFixed(1)}s</td></tr>`;
        }).join('');
        panel.innerHTML =
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Blind Run</div>' +
            '<div class="dfo-kv">' +
            `<span class="dfo-kv-k">Steps</span><span class="dfo-kv-v">${st.test.history.length}</span>` +
            `<span class="dfo-kv-k">Est. time</span><span class="dfo-kv-v">${st.test.elapsedSec.toFixed(1)} s</span>` +
            `<span class="dfo-kv-k">Visited</span><span class="dfo-kv-v">${st.test.visited.size} cells</span>` +
            (st.test.revealRoom ? `<span class="dfo-kv-k">Current cell</span><span class="dfo-kv-v">#${s.cell} (Tpl ${s.template})</span>` : '') +
            '</div></div>' +
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Recent Moves</div>' +
            (trail
                ? `<table class="dfo-oob-table"><thead><tr><th>Step</th><th>Dir</th><th>Landed</th><th>Time</th></tr></thead><tbody>${trail}</tbody></table>`
                : '<div class="dfo-dim">Press Arrow keys or click an open doorway to start walking.</div>') +
            '</div>';
    }

    function syncControls(): void {
        const isVanilla = st.algo === 'vanilla';
        const isGame = inGame();
        const isTest = st.stageMode === 'test';
        const m = current();
        const showMapBar = !isTest && !st.noRom && !st.error && (Boolean(m) || st.vanilla !== null);

        $('dfo-view-filters').hidden = !showMapBar;

        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-mode]').forEach((b) => {
            const on = b.dataset.dfoMode === st.stageMode;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-algo]').forEach((b) => {
            const on = b.dataset.dfoAlgo === st.algo;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-level]').forEach((b) => {
            b.classList.toggle('is-sel', !isVanilla && b.dataset.dfoLevel === st.level);
            b.disabled = isVanilla;
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-proj]').forEach((b) => {
            const on = b.dataset.dfoProj === st.projection;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-route]').forEach((b) => {
            const on = b.dataset.dfoRoute === st.routeDisplay;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-toggle]').forEach((b) => {
            const key = b.dataset.dfoToggle as keyof MapOverlayToggles;
            const on = Boolean(st.toggles[key]);
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (key === 'altRoutes') b.disabled = st.routeDisplay === 'off' || st.routeDisplay === 'oob';
        });

        $('dfo-level-hint').textContent = isVanilla ? 'Select a generated algorithm on the left to unlock difficulty.' : '';

        const roomTab = $('dfo-tab-room');
        roomTab.hidden = isTest;
        const playTab = $('dfo-tab-play');
        playTab.hidden = !isTest;

        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-tab]').forEach((b) => {
            const on = b.dataset.dfoTab === st.inspectorTab;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });

        $('dfo-panel-settings').hidden = st.inspectorTab !== 'settings';
        $('dfo-panel-room').hidden = st.inspectorTab !== 'room';
        $('dfo-panel-stats').hidden = st.inspectorTab !== 'stats';
        $('dfo-panel-play').hidden = st.inspectorTab !== 'play';

        seedInput().disabled = isVanilla;
        ($('dfo-random') as HTMLButtonElement).disabled = isVanilla;
        loopsCheck().disabled = isVanilla;
        loopsCheck().closest('.dfo-switch-row')?.classList.toggle('is-disabled', isVanilla);

        shiftSelect().disabled = !isGame;
        $('dfo-shift-hint').textContent = isGame ? SHIFT_HINT[shiftMode()] : 'Available for In-Game algorithms only.';

        owlSelect().disabled = isVanilla;
        $('dfo-owls-hint').textContent = isVanilla
            ? 'Vanilla places the owl on all 47 original route cells.'
            : owlSelect().value === 'auto'
                ? `Effective on ${st.level}: ${AUTO_OWL_LABEL[st.level]}`
                : '';

        const note = $('dfo-play-note');
        if (st.play) {
            note.innerHTML = st.play;
            note.classList.toggle('is-warn', st.playWarn);
            note.hidden = false;
        } else {
            note.hidden = true;
            note.textContent = '';
        }

        setExportButtonBusy('dfo-play', st.noRom || !m || st.pending || building !== null);
    }

    function render(opts: { preserveView?: boolean } = {}): void {
        const m = current();
        if (m) ensureSelectedNode(m);
        renderStageBar(m);
        renderFloatingOverlay(m);
        canvasEl().innerHTML = canvasHtml();
        $('dfo-hover').innerHTML = m ? hoverHtml(m) : '';
        syncControls();
        if (opts.preserveView) applyTransform(); else fitViewport();
        if (st.inspectorTab === 'room') {
            requestOobMap();
            renderRoomPanel();
        } else if (st.inspectorTab === 'stats') {
            renderStats();
        } else if (st.inspectorTab === 'play') {
            renderPlayInspector();
        }
    }

    function stepTestDirection(dir: Side): void {
        const m = current();
        if (!m || !st.test.state || st.test.state.exited) return;
        const maze = toMaze(m);
        const valid = evaluateTriggers(maze, st.stepTriggers, st.test.state)
            .find((o) => o.validDoor && o.trigger.side === dir);
        if (!valid) {
            st.test.notice = `Blocked: no opening on ${SIDE_NAMES[dir]} side.`;
            const box = document.getElementById('dfo-hover');
            if (box) box.innerHTML = hoverHtml(m);
            return;
        }
        st.test.notice = '';
        st.test.history.push({ fromCell: st.test.state.cell, side: dir, sec: valid.totalSec, state: valid.next });
        st.test.elapsedSec += valid.totalSec;
        st.test.state = valid.next;
        if (!valid.next.exited) st.test.visited.add(valid.next.cell);
        render();
    }

    // ── Portal ⓘ popover on document.body ───────────────────────────────────────────────────────
    let popoverEl: HTMLDivElement | null = null;
    function closePopover(): void {
        st.infoOpen = false;
        if (popoverEl) popoverEl.hidden = true;
        const btn = document.getElementById('dfo-info-btn');
        if (btn) { btn.classList.remove('is-sel'); btn.setAttribute('aria-expanded', 'false'); }
    }
    function openPopover(): void {
        if (!popoverEl) {
            popoverEl = document.createElement('div');
            popoverEl.className = 'dfo-popover';
            popoverEl.setAttribute('role', 'dialog');
            popoverEl.setAttribute('aria-label', 'Dark Forest details');
            popoverEl.hidden = true;
            document.body.appendChild(popoverEl);
        }
        const meta = ALGO_META[st.algo];
        popoverEl.innerHTML =
            `<div class="dfo-popover-h">${esc(meta.title)} · ${esc(meta.sub)}</div>` +
            `<p>${esc(meta.blurb)}</p>` +
            '<div class="dfo-popover-h">How room 0x22, Wings, and OOB work</div>' +
            '<p>Room 0x22 holds five forest areas in one map. Touching any of the 17 step-on triggers adds ±1 or ±10 to the cell index and leaves the room immediately — obstacle avoidance routes around triggers.</p>' +
            '<p>Entering Part 1 (&lt;140) sets Wings → Waterfall (0x21); entering Part 2 sets Wings → Doubles W (0x1F). Entering Waterfall, Doubles, or Timberdrake clears Wings ($FFFF). OOB jumps inside room 0x22 preserve the last entry\'s Wings anchor.</p>';
        const btn = $('dfo-info-btn');
        const r = btn.getBoundingClientRect();
        popoverEl.hidden = false;
        const w = Math.min(380, window.innerWidth - 24);
        const left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12));
        const top = Math.min(r.bottom + 6, window.innerHeight - 220);
        popoverEl.style.left = `${left}px`;
        popoverEl.style.top = `${top}px`;
        st.infoOpen = true;
        btn.classList.add('is-sel');
        btn.setAttribute('aria-expanded', 'true');
    }

    let building: { since: number; timer: ReturnType<typeof setInterval> } | null = null;
    const compilingText = (): string => `Compiling Everscript generator… ${building ? Math.round((Date.now() - building.since) / 1000) : 0} s ` +
        '(Growing Tree ~15 s, others ~5–7 s; previously built configs start immediately).';
    function startBuilding(): void {
        stopBuilding();
        st.playWarn = false;
        building = {
            since: Date.now(),
            timer: setInterval(() => {
                st.play = compilingText();
                const note = document.getElementById('dfo-play-note');
                if (note) { note.textContent = st.play; note.hidden = false; }
            }, 1000),
        };
        st.play = compilingText();
    }
    function stopBuilding(): void { if (building) clearInterval(building.timer); building = null; }

    function generate(): void {
        st.solver.stepIndex = 0;
        st.selectedNode = null;
        st.selectedVoidTemplate = null;
        if (st.algo === 'vanilla') {
            ensureSelectedNode(st.vanilla, true);
            resetTestState();
            render();
            return;
        }
        st.pending = true;
        st.mazes[st.level] = undefined;
        st.test.state = null;
        render();
        post({
            command: 'forestGenerate',
            difficulty: st.level,
            seed: Number(seedInput().value) || 0,
            loops: loopsCheck().checked,
            twisty: twisty(),
            shiftMode: shiftMode(),
            shifting: shiftMode() === 'transition',
            owlMode: owlMode(),
            owls: owlMode() !== 'off',
            invincible: invincibleCheck().checked,
            footprint: st.algo === 'baked-same' ? 'same' : 'random',
            mode: MODE[st.algo],
            algo: st.algo,
        });
    }
    const forget = (): void => { mapRouteCache = null; for (const k of LEVELS) delete st.mazes[k]; };

    // ── Resizable side panel splitters ─────────────────────────────────────────────────────────
    let dragSplit: { side: 'left' | 'right'; startX: number; startW: number } | null = null;
    const applyWidth = (side: 'left' | 'right', px: number): void => {
        const body = $('dfo-body');
        const total = body.clientWidth || 1200;
        if (side === 'left') {
            const curRight = parseInt(getComputedStyle(pane).getPropertyValue('--dfo-insp-w') || '340', 10) || 340;
            const maxL = Math.max(160, Math.min(380, total - curRight - 290));
            pane.style.setProperty('--dfo-rail-w', `${Math.max(160, Math.min(maxL, Math.round(px)))}px`);
        } else {
            const curLeft = parseInt(getComputedStyle(pane).getPropertyValue('--dfo-rail-w') || '224', 10) || 224;
            const maxR = Math.max(240, Math.min(580, total - curLeft - 290));
            pane.style.setProperty('--dfo-insp-w', `${Math.max(240, Math.min(maxR, Math.round(px)))}px`);
        }
        if (st.view.isFit) fitViewport(); else applyTransform();
    };

    pane.querySelectorAll<HTMLElement>('[data-dfo-split]').forEach((sp) => {
        sp.addEventListener('pointerdown', (ev) => {
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            const sibling = side === 'left' ? pane.querySelector<HTMLElement>('.dfo-rail') : pane.querySelector<HTMLElement>('.dfo-inspector');
            const startW = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 224 : 340);
            dragSplit = { side, startX: ev.clientX, startW };
            sp.classList.add('is-dragging');
            ev.preventDefault();
        });
        sp.addEventListener('dblclick', () => {
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            pane.style.setProperty(side === 'left' ? '--dfo-rail-w' : '--dfo-insp-w', side === 'left' ? '224px' : '340px');
            if (st.view.isFit) fitViewport(); else applyTransform();
        });
        sp.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault();
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            const sibling = side === 'left' ? pane.querySelector<HTMLElement>('.dfo-rail') : pane.querySelector<HTMLElement>('.dfo-inspector');
            const cur = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 224 : 340);
            const delta = (ev.key === 'ArrowRight' ? 16 : -16) * (side === 'right' ? -1 : 1);
            applyWidth(side, cur + delta);
        });
    });

    // ── Panning drag & wheel/pinch-to-zoom ─────────────────────────────────────────────────────
    let panDrag: { startX: number; startY: number; baseX: number; baseY: number; moved: boolean } | null = null;
    let suppressClick = false;
    const vpNode = viewportEl();
    if (vpNode) {
        vpNode.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0 || st.stageMode === 'test' || st.noRom || st.error || !current()) return;
            const tgt = ev.target as Element;
            if (tgt.closest('#dfo-stage-overlay, #dfo-zoom-pill, button, select, input, label, a')) return;
            panDrag = { startX: ev.clientX, startY: ev.clientY, baseX: st.view.panX, baseY: st.view.panY, moved: false };
            suppressClick = false;
        });
        vpNode.addEventListener('wheel', (ev) => {
            if (st.stageMode === 'test' || st.noRom || st.error || !current()) return;
            const tgt = ev.target as Element;
            if (tgt.closest('#dfo-stage-overlay')) return;
            ev.preventDefault();
            if (ev.ctrlKey || ev.metaKey) {
                const r = vpNode.getBoundingClientRect();
                zoomAt(st.view.scale * Math.exp(-ev.deltaY * 0.01), ev.clientX - r.left, ev.clientY - r.top);
                return;
            }
            st.view.isFit = false;
            const k = ev.deltaMode === 1 ? 16 : 1;
            const [nx, ny] = clampPan(st.view.panX - ev.deltaX * k, st.view.panY - ev.deltaY * k, st.view.scale);
            st.view.panX = nx;
            st.view.panY = ny;
            applyTransform();
        }, { passive: false });

        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => {
                if (!isTabVisible()) return;
                if (st.view.isFit) fitViewport(); else applyTransform();
            });
            ro.observe(vpNode);
        }
    }

    window.addEventListener('pointermove', (ev) => {
        if (dragSplit) {
            const dx = ev.clientX - dragSplit.startX;
            applyWidth(dragSplit.side, dragSplit.side === 'left' ? dragSplit.startW + dx : dragSplit.startW - dx);
        }
        if (panDrag) {
            const dx = ev.clientX - panDrag.startX;
            const dy = ev.clientY - panDrag.startY;
            if (!panDrag.moved && Math.hypot(dx, dy) > 4) {
                panDrag.moved = true;
                suppressClick = true;
                viewportEl()?.classList.add('is-panning');
            }
            if (panDrag.moved) {
                st.view.isFit = false;
                st.view.panX = panDrag.baseX + dx;
                st.view.panY = panDrag.baseY + dy;
                applyTransform();
            }
        }
    });
    window.addEventListener('pointerup', () => {
        if (dragSplit) {
            dragSplit = null;
            pane.querySelectorAll('.dfo-split.is-dragging').forEach((s) => s.classList.remove('is-dragging'));
        }
        if (panDrag) {
            panDrag = null;
            viewportEl()?.classList.remove('is-panning');
            if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
        }
    });

    // ── Click, change, hover, and keyboard handlers ────────────────────────────────────────────
    function selectMapCellOrRoom(node: MapNode, voidTpl: number | null): void {
        const m = current();
        const sameNode = st.selectedNode !== null && mapNodeEquals(st.selectedNode, node);
        st.selectedNode = node;
        st.selectedVoidTemplate = voidTpl;
        if (m) {
            const { footRoute, oobRoute } = mapSolverContext(m);
            const fSteps = routeSteps(footRoute);
            const oSteps = routeSteps(oobRoute);
            const pickIdx = (steps: RouteStepEntry[]): number => {
                const all = steps.filter((s) => mapNodeEquals(s.node, node)).map((s) => s.index);
                if (!all.length) return -1;
                if (sameNode && all.length > 1) {
                    const pos = all.indexOf(st.solver.stepIndex);
                    return all[(pos + 1) % all.length];
                }
                return all[0];
            };
            const oIdx = pickIdx(oSteps);
            const fIdx = pickIdx(fSteps);
            if (st.routeDisplay === 'foot' && fIdx >= 0) {
                st.solver.stepIndex = fIdx;
            } else if (st.routeDisplay === 'oob' && oIdx >= 0) {
                st.solver.stepIndex = oIdx;
            } else if (st.routeDisplay === 'both') {
                if (st.stepTrack === 'foot' && fIdx >= 0) st.solver.stepIndex = fIdx;
                else if (st.stepTrack === 'oob' && oIdx >= 0) st.solver.stepIndex = oIdx;
                else if (oIdx >= 0) { st.stepTrack = 'oob'; st.solver.stepIndex = oIdx; }
                else if (fIdx >= 0) { st.stepTrack = 'foot'; st.solver.stepIndex = fIdx; }
            }
        }
        st.inspectorTab = 'room';
        requestOobMap();
        render({ preserveView: true });
    }

    function stepRouteTo(nextIndex: number): void {
        const m = current();
        if (!m) return;
        const steps = activeRouteSteps(m);
        if (!steps.length) return;
        const idx = Math.max(0, Math.min(steps.length - 1, nextIndex));
        st.solver.stepIndex = idx;
        const entry = steps[idx];
        st.selectedNode = entry.node;
        st.selectedVoidTemplate = entry.outHop?.oobStep?.from.template ?? entry.inHop?.oobStep?.outcome.next.template ?? null;
        render({ preserveView: true });
    }

    pane.addEventListener('click', (ev) => {
        if (suppressClick) { suppressClick = false; return; }
        const rawTarget = ev.target as Element;
        const el = rawTarget.closest<HTMLElement>(
            '[data-dfo-mode],[data-dfo-algo],[data-dfo-level],[data-dfo-proj],[data-dfo-route],[data-dfo-toggle],' +
            '[data-dfo-tab],[data-dfo-cell],[data-dfo-void-cell],[data-dfo-room],[data-dfo-wings-delta],' +
            '[data-dfo-step-track],[data-dfo-mini-zoom],[data-dfo-test-dir],' +
            '#dfo-random,#dfo-info-btn,#dfo-switch-rom,#dfo-zin,#dfo-zout,#dfo-zfit,' +
            '#dfo-step-prev,#dfo-step-next,#dfo-step-reset,' +
            '#dfo-test-reset,#dfo-test-again,#dfo-test-part2',
        );
        if (!el || (el as HTMLButtonElement).disabled) return;
        if (el.id === 'dfo-switch-rom') { post({ command: 'switchRom' }); return; }
        if (el.id === 'dfo-info-btn') { if (st.infoOpen) closePopover(); else openPopover(); return; }
        if (el.id === 'dfo-zin') {
            const r = viewportEl().getBoundingClientRect();
            zoomAt(st.view.scale * 1.3, (r.width || 600) / 2, (r.height || 500) / 2);
            return;
        }
        if (el.id === 'dfo-zout') {
            const r = viewportEl().getBoundingClientRect();
            zoomAt(st.view.scale / 1.3, (r.width || 600) / 2, (r.height || 500) / 2);
            return;
        }
        if (el.id === 'dfo-zfit') { fitViewport(); return; }

        if (el.dataset.dfoMode) {
            const next = el.dataset.dfoMode as StageMode;
            if (next === st.stageMode) return;
            if (st.stageMode !== 'test' && st.inspectorTab !== 'play') st.lastNonTestTab = st.inspectorTab;
            st.stageMode = next;
            if (next === 'map') {
                if (st.inspectorTab === 'play') st.inspectorTab = st.lastNonTestTab;
            } else {
                st.inspectorTab = 'play';
                resetTestState();
            }
            render();
        } else if (el.dataset.dfoAlgo) {
            const next = el.dataset.dfoAlgo as Algo;
            if (next === st.algo) return;
            st.algo = next;
            st.play = ''; st.playWarn = false;
            if (st.infoOpen) openPopover();
            forget();
            generate();
        } else if (el.dataset.dfoLevel) {
            st.level = el.dataset.dfoLevel as Level;
            st.solver.stepIndex = 0;
            st.selectedNode = null;
            st.selectedVoidTemplate = null;
            if (st.mazes[st.level]) {
                ensureSelectedNode(st.mazes[st.level], true);
                resetTestState();
                render();
            } else {
                generate();
            }
        } else if (el.dataset.dfoProj) {
            const next = el.dataset.dfoProj as ProjectionMode;
            if (next === st.projection) return;
            st.projection = next;
            render();
        } else if (el.dataset.dfoRoute) {
            const next = el.dataset.dfoRoute as RouteDisplayMode;
            st.routeDisplay = next;
            if (next === 'foot') st.stepTrack = 'foot';
            else if (next === 'oob') st.stepTrack = 'oob';
            st.solver.stepIndex = 0;
            const m = current();
            if (m && st.selectedNode) {
                const sel = st.selectedNode;
                const steps = activeRouteSteps(m);
                const match = steps.findIndex((s) => mapNodeEquals(s.node, sel));
                if (match >= 0) st.solver.stepIndex = match;
            }
            render({ preserveView: true });
        } else if (el.dataset.dfoToggle) {
            const key = el.dataset.dfoToggle as keyof MapOverlayToggles;
            st.toggles[key] = !st.toggles[key];
            render({ preserveView: true });
        } else if (el.dataset.dfoTab) {
            st.inspectorTab = el.dataset.dfoTab as InspectorTab;
            if (st.inspectorTab === 'room') requestOobMap();
            render({ preserveView: true });
        } else if (el.dataset.dfoCell && st.stageMode === 'map') {
            const c = Number(el.dataset.dfoCell);
            if (!Number.isNaN(c)) selectMapCellOrRoom({ kind: 'cell', cell: c }, null);
        } else if (el.dataset.dfoVoidCell && st.stageMode === 'map') {
            const c = Number(el.dataset.dfoVoidCell);
            const tpl = Number(el.dataset.dfoVoidTpl);
            if (!Number.isNaN(c)) selectMapCellOrRoom({ kind: 'cell', cell: c }, Number.isNaN(tpl) ? null : tpl);
        } else if (el.dataset.dfoRoom && st.stageMode === 'map') {
            selectMapCellOrRoom({ kind: 'room', room: el.dataset.dfoRoom as SpecialRoomId }, null);
        } else if (el.dataset.dfoWingsDelta !== undefined) {
            const delta = Number(el.dataset.dfoWingsDelta);
            const nextWings = Math.max(0, Math.min(6, st.solver.wings + (Number.isNaN(delta) ? 0 : delta)));
            if (nextWings !== st.solver.wings) {
                st.solver.wings = nextWings;
                st.solver.stepIndex = 0;
                ensureSelectedNode(current(), true);
                render({ preserveView: true });
            }
        } else if (el.dataset.dfoStepTrack) {
            st.stepTrack = el.dataset.dfoStepTrack as StepTrack;
            const m = current();
            if (m) {
                const steps = activeRouteSteps(m);
                const sel = st.selectedNode;
                const match = sel ? steps.findIndex((s) => mapNodeEquals(s.node, sel)) : -1;
                if (match >= 0) {
                    st.solver.stepIndex = match;
                } else {
                    st.solver.stepIndex = 0;
                    if (steps[0]) {
                        st.selectedNode = steps[0].node;
                        st.selectedVoidTemplate = steps[0].outHop?.oobStep?.from.template ?? null;
                    }
                }
            }
            render({ preserveView: true });
        } else if (el.dataset.dfoMiniZoom) {
            st.solver.miniZoom = el.dataset.dfoMiniZoom as MiniZoomMode;
            renderRoomPanel();
        } else if (el.id === 'dfo-step-prev') {
            stepRouteTo(st.solver.stepIndex - 1);
        } else if (el.id === 'dfo-step-next') {
            const m = current();
            if (m) {
                const steps = activeRouteSteps(m);
                const sel = st.selectedNode;
                const onRoute = sel !== null && steps.some((s) => mapNodeEquals(s.node, sel));
                stepRouteTo(onRoute ? st.solver.stepIndex + 1 : st.solver.stepIndex);
            }
        } else if (el.id === 'dfo-step-reset') {
            stepRouteTo(0);
        } else if (el.id === 'dfo-random') {
            if (st.algo === 'vanilla') st.algo = 'baked';
            seedInput().value = String(Math.floor(Math.random() * 100000));
            forget();
            generate();
        } else if (el.dataset.dfoTestDir) {
            stepTestDirection(el.dataset.dfoTestDir as Side);
        } else if (el.id === 'dfo-test-reset' || el.id === 'dfo-test-again') {
            resetTestState();
            render();
        } else if (el.id === 'dfo-test-part2') {
            resetTestState('bridge');
            render();
        }
    });

    bindExportButton('dfo-play', (target: ExportTarget, pick) => {
        const m = current();
        if (!m || st.pending || building !== null) return;
        const invincible = invincibleCheck().checked;
        const owls = owlMode();
        if (inGame()) {
            startBuilding(); render({ preserveView: true });
            const sm = shiftMode();
            post({
                command: 'forestPlay',
                start: pick.start, ...pick.extras,
                target,
                mode: MODE[st.algo as Exclude<Algo, 'vanilla'>],
                difficulty: st.level,
                loops: loopsCheck().checked,
                twisty: twisty(),
                shiftMode: sm,
                shifting: sm === 'transition',
                owlMode: owls,
                owls: owls !== 'off',
                enemies: true,
                invincible,
                name: `dark-forest-${st.algo}${sm !== 'off' ? '-' + sm : ''}-${st.level}`,
            });
            return;
        }
        st.play = 'Building the ROM…'; st.playWarn = false; render({ preserveView: true });
        const name = st.algo === 'vanilla' ? 'dark-forest-vanilla' : `dark-forest-${st.algo}-${st.level}` + (m.seed !== null ? '-' + m.seed : '');
        post({
            command: 'forestPlay',
            start: pick.start, ...pick.extras,
            target,
            cells: m.cells,
            exits: m.exits,
            seed: m.seed ?? 0,
            difficulty: st.level,
            enemies: true,
            invincible,
            owlMode: owls,
            owls: owls !== 'off',
            name,
        });
    });

    pane.addEventListener('change', (ev) => {
        const tgt = ev.target as HTMLInputElement | HTMLSelectElement;
        const id = tgt.id;
        if (id === 'dfo-invincible') { syncControls(); return; }
        if (id === 'dfo-seed' || id === 'dfo-loops' || id === 'dfo-shift' || id === 'dfo-owls') {
            forget();
            if (st.algo !== 'vanilla') generate(); else syncControls();
            return;
        }
        if (id === 'dfo-reverse') {
            st.reverseMode = (tgt as HTMLInputElement).checked;
            syncEndpoints();
            st.solver.stepIndex = 0;
            ensureSelectedNode(current(), true);
            render({ preserveView: true });
            return;
        }
        const todo = tgt.dataset.dfoTodo as TodoStopId | undefined;
        if (todo) {
            const on = (tgt as HTMLInputElement).checked;
            if (todo === 'waterfall') st.solver.visitWaterfall = on;
            else if (todo === 'alchemist') st.solver.visitAlchemist = on;
            else if (todo === 'doubles') st.solver.visitDoubles = on;
            else if (todo === 'oglin') st.solver.visitOglin = on;
            else if (todo === 'timberdrake') st.solver.visitTimberdrake = on;
            st.solver.stepIndex = 0;
            ensureSelectedNode(current(), true);
            render({ preserveView: true });
            return;
        }
        if (id === 'dfo-test-start') { resetTestState(tgt.value as StartExitKey); render(); return; }
        if (id === 'dfo-test-reveal') { st.test.revealRoom = (tgt as HTMLInputElement).checked; render(); }
    });

    pane.addEventListener('keydown', (ev) => {
        const tgt = ev.target as HTMLElement;
        if (tgt.id === 'dfo-seed' && ev.key === 'Enter') {
            ev.preventDefault();
            forget();
            if (st.algo !== 'vanilla') generate();
        }
    });

    pane.addEventListener('mouseover', (ev) => {
        const m = current();
        if (!m || st.stageMode !== 'map') return;
        const roomEl = (ev.target as Element).closest<SVGGElement>('[data-dfo-room]');
        const rId = (roomEl ? roomEl.getAttribute('data-dfo-room') || '' : '') as '' | SpecialRoomId;
        const g = (ev.target as Element).closest<SVGGElement>('[data-dfo-cell]');
        const c = g ? Number(g.getAttribute('data-dfo-cell')) : -1;
        const vg = (ev.target as Element).closest<SVGGElement>('[data-dfo-void-cell]');
        const vc = vg ? Number(vg.getAttribute('data-dfo-void-cell')) : -1;
        const vtpl = vg ? Number(vg.getAttribute('data-dfo-void-tpl')) || 0 : 0;
        if (c === st.hover && vc === st.hoverVoid && vtpl === st.hoverVoidTpl && rId === st.hoverRoom) return;
        st.hover = c;
        st.hoverVoid = vc;
        st.hoverVoidTpl = vtpl;
        st.hoverRoom = rId;
        const box = document.getElementById('dfo-hover');
        if (box) box.innerHTML = hoverHtml(m);
    });

    document.addEventListener('click', (ev) => {
        if (!st.infoOpen) return;
        const t = ev.target as Node;
        if (popoverEl && popoverEl.contains(t)) return;
        const btn = document.getElementById('dfo-info-btn');
        if (btn && btn.contains(t)) return;
        closePopover();
    });

    document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && st.infoOpen) { closePopover(); return; }
        if (!isTabVisible() || st.stageMode !== 'test') return;
        const t = ev.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.closest('[role="separator"]'))) return;
        const dir = ({ ArrowUp: 'N', ArrowRight: 'E', ArrowDown: 'S', ArrowLeft: 'W' } as Record<string, Side>)[ev.key];
        if (!dir) return;
        ev.preventDefault();
        stepTestDirection(dir);
    });

    window.addEventListener('message', (ev) => {
        const msg = ev.data || {};
        if (msg.command === 'forestIndex') {
            if (msg.noRom) { st.noRom = true; st.error = msg.error || ''; render(); return; }
            if (msg.error) { st.noRom = false; st.error = msg.error; render(); return; }
            mapRouteCache = null;
            st.noRom = false;
            st.error = '';
            st.pictures = new Map((msg.templates as Picture[]).map((p) => [p.id, p]));
            if (msg.roomPictures) st.roomPictures = msg.roomPictures;
            if (msg.boySprite !== undefined) st.boySprite = msg.boySprite;
            if (Array.isArray(msg.stepTriggers) && msg.stepTriggers.length) st.stepTriggers = msg.stepTriggers;
            st.keep = msg.keep;
            st.vanilla = msg.vanilla;
            ensureSelectedNode(st.vanilla, true);
            resetTestState();
            requestOobMap();
            render();
        } else if (msg.command === 'forestOobMapData') {
            if (!msg.error && msg.map) {
                st.oobMap = msg.map;
                if (msg.areaVariants) st.areaVariants = msg.areaVariants;
                if (msg.fullRooms) st.fullRooms = msg.fullRooms;
                if (msg.templateCollisions) st.templateCollisions = msg.templateCollisions;
                if (Array.isArray(msg.stepTriggers) && msg.stepTriggers.length) st.stepTriggers = msg.stepTriggers;
                if (st.inspectorTab === 'room') renderRoomPanel();
            }
        } else if (msg.command === 'forestMaze') {
            if (!msg.error && (st.algo === 'vanilla' || msg.algo !== st.algo)) return;
            st.pending = false;
            if (msg.error) { st.play = esc(msg.error); st.playWarn = true; render(); return; }
            mapRouteCache = null;
            st.mazes[msg.difficulty as Level] = msg.maze;
            ensureSelectedNode(msg.maze, true);
            resetTestState();
            render();
        } else if (msg.command === 'forestPlayed') {
            stopBuilding();
            const done = exportDoneText(msg.target === 'ips' || msg.target === 'rom' ? msg.target : 'play');
            const where = msg.target === 'ips' || msg.target === 'rom' ? ` to <code>${esc(msg.staged)}</code>` : '';
            if (msg.error) {
                st.play = `${msg.target === 'ips' || msg.target === 'rom' ? 'Export' : 'Play'} failed: ${esc(msg.error)}`;
                st.playWarn = true;
            } else if (msg.dynamic) {
                const d = msg.dynamic;
                st.playWarn = false;
                st.play = `${done}${where}: ${esc(ALGO_META[st.algo].title)}, generated on every visit${d.config.shiftMode !== 'off' ? ` (Origin Shift: ${d.config.shiftMode})` : ''}; ` +
                    `${d.ips.bytes} bytes of Everscript; ${d.hosted.length} extras placed dynamically; starts in room 0x21; enemies on (${d.invincible ? 'party invincible' : 'normal'}).`;
            } else {
                const r = msg.report;
                st.playWarn = false;
                st.play = `${done}${where}: ${r.changed} cells changed, ${r.codeBytes} bytes at $${r.codeAt.toString(16).toUpperCase()}; ` +
                    `starts in room 0x21; owl in ${r.owls.length} cells; enemies on (${r.invincible ? 'party invincible' : 'normal'}).`;
            }
            render({ preserveView: true });
        }
    });

    const strip = document.getElementById('radar-tabs');
    if (strip) {
        strip.addEventListener('ui:tabchange', (ev) => {
            const detail = (ev as CustomEvent<{ id?: string }>).detail;
            if (detail?.id === 'forest') { request(); fitViewport(); }
            else closePopover();
        });
    }
    const tabButton = document.querySelector<HTMLElement>('.ui-tab[data-tab="forest"], .tab[data-tab="forest"]');
    if (tabButton) tabButton.addEventListener('click', request);
    syncControls();
    if (activeTab === 'forest') request();
}

export { setupDarkForestTab };
