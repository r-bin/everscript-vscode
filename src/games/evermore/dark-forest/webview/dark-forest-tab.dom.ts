// Ownership: the Dark Forest tab's browser controller — algorithm sidebar, settings/solver/stats/
// templates inspector, pan & pinch-to-zoom viewport, interactive map projections & Boy drag/drop,
// Test Maze blind navigation, OOB Solver over room 0x22's 17 triggers, and ⓘ popover.
// Bundled by tools/bundle-pages.mts as dist/webview/dark-forest-tab.js (global DarkForestTab).

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import type { ExportTarget } from '../../../../core/webview/ui/export-button.dom';
import type { Maze, Side } from '../model/maze';
import {
    DEFAULT_ROOM22_TRIGGERS,
    evaluateTriggers,
    initialOobState,
    interForestSummary,
    solveFastestOob,
    stepOob,
} from '../model/oob';
import type { OobRoute, OobState, OobTarget, StepTrigger, TriggerOutcome } from '../model/oob';
import type { BoySpritePicture, MazeProjection, ProjectionMode, RoomPictures } from '../model/projection';
import { mapNodeEquals, mapNodeLabel, solveMazeRoute } from '../model/route-solver';
import type { MapNode, SolvedMazeRoute, SpecialRoomId } from '../model/route-solver';
import { renderBoyMarkerContent, renderMapSolverPanel, renderMapSvg } from './dark-forest-map.dom';
import type { MapMazeView, MapPicture, RouteOverlayMode, SolverUiState } from './dark-forest-map.dom';
import { OOB_H, OOB_W, pathPointsAttr, renderOobSolverPanel, renderOobStageHtml } from './dark-forest-oob.dom';
import type { OobMapPicture, OobViewMode } from './dark-forest-oob.dom';

type VariationKind = 'sign' | 'sniff' | 'npc';
interface Picture extends MapPicture {
    roomUri?: string;
    width: number;
    height: number;
    badges?: VariationKind[];
}
interface TemplateVariation {
    kind: VariationKind | 'base';
    label: string;
    detail: string;
    cells: number[];
    uri?: string;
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

type StageMode = 'map' | 'test' | 'oob';
type Level = 'easy' | 'medium' | 'hard' | 'insane';
type Algo = 'vanilla' | 'baked' | 'baked-same' | 'binary' | 'growing' | 'wandering';
type ShiftMode = 'off' | 'enter' | 'transition' | 'timer';
type OwlMode = 'auto' | 'all' | 'junctions' | '75' | '50' | '25' | 'off';
type ResolvedOwlMode = Exclude<OwlMode, 'auto'>;
type InspectorTab = 'settings' | 'solver' | 'stats' | 'templates' | 'play';
type StartExitKey = 'entrance' | 'doubles' | 'bridge' | 'boss';
type OobTargetKey = 'doubles' | 'boss' | 'alchemist' | 'oglin' | 'entrance' | 'bridge' | 'custom';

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

const PROJ_HINT: Record<ProjectionMode, string> = {
    ingame: 'Connects Part 1 and Part 2 directly through Doubles (easiest to read).',
    compact: 'True 10-wide room-number grid with empty gap rows collapsed.',
    exact: 'Uncompressed 1:1 room-number grid showing all void rows (best for OOB).',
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
const BADGE_LABEL: Record<VariationKind, string> = { sign: 'Sign', sniff: 'Sniff', npc: 'NPC' };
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
        variationsRequested: false,
        oobMapRequested: false,
        error: '',
        noRom: false,
        pictures: new Map<number, Picture>(),
        roomPictures: null as RoomPictures | null,
        boySprite: null as BoySpritePicture | null,
        variations: {} as Record<number, TemplateVariation[]>,
        stepTriggers: [...DEFAULT_ROOM22_TRIGGERS] as StepTrigger[],
        oobMap: null as OobMapPicture | null,
        keep: [] as number[],
        vanilla: undefined as MazeView | undefined,
        mazes: {} as Partial<Record<Level, MazeView>>,
        stageMode: 'map' as StageMode,
        algo: 'vanilla' as Algo,
        level: 'medium' as Level,
        projection: 'ingame' as ProjectionMode,
        routeOverlay: 'shortest' as RouteOverlayMode,
        inspectorTab: 'settings' as InspectorTab,
        lastNonTestTab: 'settings' as InspectorTab,
        selectedTemplate: null as number | null,
        hover: -1,
        hoverRoom: '' as '' | SpecialRoomId,
        pending: false,
        play: '',
        playWarn: false,
        infoOpen: false,
        currentProjection: null as MazeProjection | null,
        solver: {
            start: { kind: 'room', room: 'waterfall' },
            goal: { kind: 'room', room: 'timberdrake' },
            visitAlchemist: false,
            visitOglin: false,
            wings: 0,
            showOob: false,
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
        oob: {
            startExit: 'entrance' as StartExitKey,
            targetKey: 'doubles' as OobTargetKey,
            customCell: 118,
            state: null as OobState | null,
            history: [] as { prev: OobState; trigger: StepTrigger; outcome: TriggerOutcome }[],
            hoverTrigger: -1,
            viewMode: 'next' as OobViewMode,
            focusStep: 0,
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
        const scale = Math.max(0.25, Math.min((wW - 24) / st.view.contentW, (wH - 24) / st.view.contentH, 1.5));
        st.view.scale = scale;
        st.view.isFit = true;
        st.view.panX = Math.round((wW - st.view.contentW * scale) / 2);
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

    function requestVariations(): void {
        if (st.variationsRequested || st.noRom) return;
        st.variationsRequested = true;
        post({ command: 'forestVariations' });
    }

    function requestOobMap(): void {
        if (st.oobMapRequested || st.noRom) return;
        st.oobMapRequested = true;
        post({ command: 'forestOobMap' });
    }

    // ── Solver / Test / OOB state lifecycle ────────────────────────────────────────────────────
    function clampSolverEndpoints(m: MazeView | undefined): void {
        if (!m) return;
        const cellSet = new Set(m.cells.map(([c]) => c));
        if (st.solver.start.kind === 'cell' && !cellSet.has(st.solver.start.cell)) {
            st.solver.start = { kind: 'room', room: 'waterfall' };
        }
        if (st.solver.goal.kind === 'cell' && !cellSet.has(st.solver.goal.cell)) {
            st.solver.goal = { kind: 'room', room: 'timberdrake' };
        }
    }

    let mapRouteCache: { key: string; normalRoute: SolvedMazeRoute; oobRoute: SolvedMazeRoute | null } | null = null;
    function mapSolverContext(m: MazeView): { maze: Maze; normalRoute: SolvedMazeRoute; oobRoute: SolvedMazeRoute | null } {
        const maze = toMaze(m);
        const key = [
            m.label,
            m.seed,
            m.cells.length,
            st.solver.start.kind === 'room' ? `r:${st.solver.start.room}` : `c:${st.solver.start.cell}`,
            st.solver.goal.kind === 'room' ? `r:${st.solver.goal.room}` : `c:${st.solver.goal.cell}`,
            st.solver.visitAlchemist ? 'A1' : 'A0',
            st.solver.visitOglin ? 'O1' : 'O0',
            `W${st.solver.wings}`,
            st.solver.showOob ? 'X1' : 'X0',
            st.stepTriggers.length,
        ].join('|');
        if (mapRouteCache && mapRouteCache.key === key) {
            return { maze, normalRoute: mapRouteCache.normalRoute, oobRoute: mapRouteCache.oobRoute };
        }
        const normalRoute = solveMazeRoute(maze, {
            start: st.solver.start,
            goal: st.solver.goal,
            visitAlchemist: st.solver.visitAlchemist,
            visitOglin: st.solver.visitOglin,
            wings: st.solver.wings,
            oob: false,
        });
        const oobRoute = st.solver.showOob
            ? solveMazeRoute(maze, {
                start: st.solver.start,
                goal: st.solver.goal,
                visitAlchemist: st.solver.visitAlchemist,
                visitOglin: st.solver.visitOglin,
                wings: st.solver.wings,
                oob: true,
                triggers: st.stepTriggers,
            })
            : null;
        mapRouteCache = { key, normalRoute, oobRoute };
        return { maze, normalRoute, oobRoute };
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

    function resetOobState(startExit: StartExitKey = st.oob.startExit): void {
        const m = current();
        st.oob.startExit = startExit;
        st.oob.history = [];
        st.oob.hoverTrigger = -1;
        st.oob.focusStep = 0;
        st.oob.state = m ? initialOobState(toMaze(m), startExit) : null;
    }

    function currentOobTarget(m: MazeView): OobTarget {
        const k = st.oob.targetKey;
        const exitOf = (label: string, fallbackTo: number): OobTarget => {
            const foundExit = m.exits.find((e) => e.label === label);
            return { kind: 'exit', label, to: foundExit ? foundExit.to : fallbackTo };
        };
        if (k === 'doubles') return exitOf('doubles', 119);
        if (k === 'boss') return exitOf('boss', 146);
        if (k === 'entrance') return exitOf('entrance', -6);
        if (k === 'bridge') return exitOf('bridge', 169);
        if (k === 'alchemist') return { kind: 'cell', cell: 95, label: 'Alchemy Vendor (95)' };
        if (k === 'oglin') return { kind: 'cell', cell: 155, label: 'Oglin (155)' };
        return { kind: 'cell', cell: Number(st.oob.customCell) || 0, label: `Cell ${Number(st.oob.customCell) || 0}` };
    }

    // ── Stage modes ────────────────────────────────────────────────────────────────────────────
    function mapStageHtml(m: MazeView): string {
        const { maze, normalRoute, oobRoute } = mapSolverContext(m);
        const { html, projection } = renderMapSvg({
            maze,
            mazeView: m,
            isVanilla: st.algo === 'vanilla',
            pictures: st.pictures,
            roomPictures: st.roomPictures,
            boySprite: st.boySprite,
            projectionMode: st.projection,
            routeOverlay: st.routeOverlay,
            selectedTemplate: st.selectedTemplate,
            solver: st.solver,
            normalRoute,
            oobRoute,
        });
        st.currentProjection = projection;
        st.view.contentW = projection.width;
        st.view.contentH = projection.height;
        return html;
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

    function oobContext(m: MazeView): { state: OobState; target: OobTarget; outcomes: TriggerOutcome[]; oobRoute: OobRoute; normalRoute: OobRoute } {
        if (!st.oob.state) resetOobState();
        const state = st.oob.state!;
        const maze = toMaze(m);
        const target = currentOobTarget(m);
        const outcomes = evaluateTriggers(maze, st.stepTriggers, state);
        const oobRoute = solveFastestOob(maze, st.stepTriggers, state, target, { oob: true });
        const normalRoute = solveFastestOob(maze, st.stepTriggers, state, target, { oob: false });
        return { state, target, outcomes, oobRoute, normalRoute };
    }

    function oobStageHtml(m: MazeView): string {
        st.view.contentW = OOB_W;
        st.view.contentH = OOB_H;
        const { state, outcomes, oobRoute } = oobContext(m);
        return renderOobStageHtml({
            state,
            outcomes,
            oobRoute,
            oobMap: st.oobMap,
            stepTriggers: st.stepTriggers,
            boySprite: st.boySprite,
            hoverTrigger: st.oob.hoverTrigger,
            viewMode: st.oob.viewMode,
            focusStep: st.oob.focusStep,
        });
    }

    // ── Stage bar, Hover status bar, Canvas wrappers ───────────────────────────────────────────
    function renderStageBar(m: MazeView | undefined): void {
        const bar = $('dfo-stage-bar');
        if (!m || st.noRom || st.error || st.stageMode === 'map') {
            bar.hidden = true;
            bar.innerHTML = '';
            return;
        }
        bar.hidden = false;
        if (st.stageMode === 'test') {
            if (!st.test.state) resetTestState();
            bar.innerHTML =
                '<label>Start <select class="dfo-select" id="dfo-test-start">' +
                `<option value="entrance"${st.test.startExit === 'entrance' ? ' selected' : ''}>Waterfall (0x21)</option>` +
                `<option value="bridge"${st.test.startExit === 'bridge' ? ' selected' : ''}>Bridge (0x1F)</option>` +
                '</select></label>' +
                '<button type="button" class="dfo-btn" id="dfo-test-reset">Reset</button>' +
                `<label class="dfo-check"><input type="checkbox" id="dfo-test-reveal"${st.test.revealRoom ? ' checked' : ''}><span>Reveal cell #</span></label>` +
                `<span class="dfo-dim">Steps: <span class="dfo-mono">${st.test.history.length}</span> · Est: <span class="dfo-mono">${st.test.elapsedSec.toFixed(1)} s</span> · Seen: <span class="dfo-mono">${st.test.visited.size}</span></span>`;
            return;
        }

        if (!st.oob.state) resetOobState();
        const { oobRoute } = oobContext(m);
        bar.innerHTML =
            '<label>From <select class="dfo-select" id="dfo-oob-start">' +
            `<option value="entrance"${st.oob.startExit === 'entrance' ? ' selected' : ''}>Waterfall (0x21)</option>` +
            `<option value="doubles"${st.oob.startExit === 'doubles' ? ' selected' : ''}>Doubles W (0x1F)</option>` +
            `<option value="bridge"${st.oob.startExit === 'bridge' ? ' selected' : ''}>Bridge E (0x1F)</option>` +
            `<option value="boss"${st.oob.startExit === 'boss' ? ' selected' : ''}>Timberdrake (0x20)</option>` +
            '</select></label>' +
            '<label>Target <select class="dfo-select" id="dfo-oob-target">' +
            `<option value="doubles"${st.oob.targetKey === 'doubles' ? ' selected' : ''}>Doubles · 0x1F</option>` +
            `<option value="boss"${st.oob.targetKey === 'boss' ? ' selected' : ''}>Timberdrake · 0x20</option>` +
            `<option value="alchemist"${st.oob.targetKey === 'alchemist' ? ' selected' : ''}>Alchemy Vendor (95)</option>` +
            `<option value="oglin"${st.oob.targetKey === 'oglin' ? ' selected' : ''}>Oglin (155)</option>` +
            `<option value="entrance"${st.oob.targetKey === 'entrance' ? ' selected' : ''}>Waterfall · 0x21</option>` +
            `<option value="bridge"${st.oob.targetKey === 'bridge' ? ' selected' : ''}>Bridge · 0x1F</option>` +
            `<option value="custom"${st.oob.targetKey === 'custom' ? ' selected' : ''}>Custom cell…</option>` +
            '</select></label>' +
            (st.oob.targetKey === 'custom' ? `<input class="dfo-input dfo-input-sm" id="dfo-oob-custom" type="number" value="${st.oob.customCell}">` : '') +
            '<div class="dfo-seg" role="group" aria-label="OOB path display">' +
            `<button type="button" class="dfo-seg-btn${st.oob.viewMode === 'next' ? ' is-sel' : ''}" data-dfo-oob-view="next" title="Show only the focused step cleanly">Next Step</button>` +
            `<button type="button" class="dfo-seg-btn${st.oob.viewMode === 'all' ? ' is-sel' : ''}" data-dfo-oob-view="all" title="Show all OOB steps numbered">All Steps</button>` +
            '</div>' +
            `<button type="button" class="dfo-btn dfo-btn-primary" id="dfo-oob-step-opt"${oobRoute.steps.length === 0 ? ' disabled' : ''}>Step Optimal</button>` +
            `<button type="button" class="dfo-btn" id="dfo-oob-undo"${st.oob.history.length === 0 ? ' disabled' : ''}>Undo</button>` +
            '<button type="button" class="dfo-btn" id="dfo-oob-reset">Reset</button>';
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
        if (st.stageMode === 'oob') {
            const s = st.oob.state;
            if (!s) return '';
            if (st.oob.hoverTrigger >= 0) {
                const trig = st.stepTriggers.find((t) => t.index === st.oob.hoverTrigger);
                if (trig) {
                    const out = stepOob(toMaze(m), s, trig, st.stepTriggers);
                    if (!out.reachable) {
                        return `Trigger #${trig.index} (${esc(trig.label)}) — blocked (standing inside another trigger)`;
                    }
                    const dest = out.next.exited ? `EXIT → ${EXIT_NAMES[out.next.exited.label] ?? out.next.exited.label}` : `cell ${out.next.cell} (Tpl ${out.next.template}, Area ${out.next.area})`;
                    const quirks = [out.keptTemplate ? 'kept template (void cell)' : '', out.keptOrigin ? 'kept origin (invalid side)' : '', out.validDoor ? 'in-bounds door' : 'OOB trigger'].filter(Boolean).join(', ');
                    return `Trigger #${trig.index} (${esc(trig.label)}) · <span class="dfo-mono">${Math.round(out.distPx)} px</span> (<span class="dfo-mono">${out.totalSec.toFixed(2)} s</span>) → ${esc(dest)} [${esc(quirks)}]`;
                }
            }
            if (s.exited) return `Exited via ${esc(EXIT_NAMES[s.exited.label] ?? s.exited.label)} (virtual cell ${s.exited.to}). Click Undo or Reset to continue.`;
            return `At cell <span class="dfo-mono">${s.cell}</span> (Template <span class="dfo-mono">${s.template}</span>, Area ${s.area}, px <span class="dfo-mono">${s.posX},${s.posY}</span>) — triggers cannot be crossed; hover or click a reachable trigger`;
        }

        if (st.hoverRoom) {
            const rLabel = mapNodeLabel({ kind: 'room', room: st.hoverRoom });
            return `${esc(rLabel)} — click to set as goal, or drag the Boy marker here to set start.`;
        }
        if (st.hover < 0) {
            return `<span class="dfo-dim">Click any cell or room to set goal · drag Boy to move start · ${esc(mapNodeLabel(st.solver.start))} → ${esc(mapNodeLabel(st.solver.goal))}</span>`;
        }
        const t = new Map(m.cells).get(st.hover);
        const p = t ? st.pictures.get(t) : undefined;
        const sides = p ? p.sides.split('').map((s) => SIDE_NAMES[s]).join(', ') : '';
        const extra = m.extrasKept.includes(st.hover)
            ? ' · keeps sniff spot / sign / NPC'
            : m.extrasLost.includes(st.hover)
                ? ' · extra disabled (template changed)'
                : '';
        return `Cell <span class="dfo-mono">${st.hover}</span> (row ${Math.floor(st.hover / 10)}, col ${st.hover % 10}) · template <span class="dfo-mono">${t}</span> (area ${p?.area}) · open ${esc(sides)}${extra} · click to set goal`;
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
        if (st.stageMode === 'oob') return oobStageHtml(m);
        return mapStageHtml(m);
    }

    // ── Inspector panels ───────────────────────────────────────────────────────────────────────
    function renderSolverPanel(): void {
        const panel = $('dfo-panel-solver');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM to use the Solver.' : 'Waiting for maze…'}</div>`;
            return;
        }
        if (st.stageMode === 'oob') {
            const { state, target, outcomes, oobRoute, normalRoute } = oobContext(m);
            panel.innerHTML = renderOobSolverPanel({
                state,
                target,
                outcomes,
                oobRoute,
                normalRoute,
                focusStep: st.oob.focusStep,
            });
            return;
        }
        const { maze, normalRoute, oobRoute } = mapSolverContext(m);
        panel.innerHTML = renderMapSolverPanel({
            maze,
            projectionMode: st.projection,
            solver: st.solver,
            normalRoute,
            oobRoute,
        });
    }

    function renderStats(): void {
        const panel = $('dfo-panel-stats');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM to inspect maze stats.' : 'Generating…'}</div>`;
            return;
        }
        const maze = toMaze(m);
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

    function renderTemplates(): void {
        const panel = $('dfo-panel-templates');
        if (st.noRom) {
            panel.innerHTML = '<div class="dfo-note">Load a ROM to inspect room 0x22 templates and variations.</div>';
            return;
        }
        const pics = [...st.pictures.values()];
        if (!pics.length) {
            panel.innerHTML = '<div class="dfo-note">Loading templates…</div>';
            return;
        }
        if (st.selectedTemplate === null && pics.length) st.selectedTemplate = pics[0].id;

        const gridHtml =
            '<div class="dfo-tpl-grid">' +
            pics.map((p) => {
                const sel = st.selectedTemplate === p.id ? ' is-sel' : '';
                const badges = (p.badges ?? []).map((b) => `<span class="dfo-badge dfo-badge-${b}">${BADGE_LABEL[b]}</span>`).join('');
                return (
                    `<button type="button" class="dfo-tpl${sel}" data-dfo-tpl="${p.id}" title="Template ${p.id} · area ${p.area} · open ${esc(p.sides)}">` +
                    `<img src="${p.uri}" alt="Template ${p.id}">` +
                    `<span>${p.id} · ${esc(p.sides)}</span>` +
                    `<span class="dfo-tpl-badges">${badges}</span>` +
                    '</button>'
                );
            }).join('') +
            '</div>';

        const selPic = st.selectedTemplate !== null ? st.pictures.get(st.selectedTemplate) : undefined;
        const vars = st.selectedTemplate !== null ? st.variations[st.selectedTemplate] : undefined;
        let varsHtml = '';
        if (selPic) {
            varsHtml = '<div class="dfo-vars">';
            varsHtml += `<div class="dfo-stat-h">Template ${selPic.id} · Area ${selPic.area} (${esc(selPic.sides)})</div>`;
            if (!vars) {
                varsHtml += `<div class="dfo-var-card"><div class="dfo-var-head"><span>Standard room crop</span></div>${selPic.roomUri ? `<img class="dfo-var-img" src="${selPic.roomUri}" alt="Area ${selPic.area}">` : ''}<div class="dfo-var-detail">Loading variations…</div></div>`;
            } else {
                varsHtml += vars.map((v) => (
                    '<div class="dfo-var-card">' +
                    `<div class="dfo-var-head"><span>${esc(v.label)}</span>${v.kind !== 'base' ? `<span class="dfo-badge dfo-badge-${v.kind}">${BADGE_LABEL[v.kind]}</span>` : ''}</div>` +
                    (v.uri ? `<img class="dfo-var-img" src="${v.uri}" alt="${esc(v.label)}">` : '') +
                    `<div class="dfo-var-detail">${esc(v.detail)}${v.cells.length ? ` · vanilla cells: <span class="dfo-mono">${v.cells.join(', ')}</span>` : ''}</div>` +
                    '</div>'
                )).join('');
            }
            varsHtml += '</div>';
        }
        panel.innerHTML = gridHtml + varsHtml;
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
            b.classList.toggle('is-sel', b.dataset.dfoProj === st.projection);
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-route]').forEach((b) => {
            b.classList.toggle('is-sel', b.dataset.dfoRoute === st.routeOverlay);
        });

        $('dfo-level-hint').textContent = isVanilla ? 'Select a generated algorithm on the left to unlock difficulty.' : '';
        $('dfo-proj-hint').textContent = PROJ_HINT[st.projection];

        const solverTab = $('dfo-tab-solver');
        solverTab.hidden = isTest;
        const playTab = $('dfo-tab-play');
        playTab.hidden = !isTest;

        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-tab]').forEach((b) => {
            const on = b.dataset.dfoTab === st.inspectorTab;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });

        $('dfo-panel-settings').hidden = st.inspectorTab !== 'settings';
        $('dfo-panel-solver').hidden = st.inspectorTab !== 'solver';
        $('dfo-panel-stats').hidden = st.inspectorTab !== 'stats';
        $('dfo-panel-templates').hidden = st.inspectorTab !== 'templates';
        $('dfo-panel-play').hidden = st.inspectorTab !== 'play';

        seedInput().disabled = isVanilla;
        ($('dfo-random') as HTMLButtonElement).disabled = isVanilla;
        loopsCheck().disabled = isVanilla;
        loopsCheck().closest('.dfo-check')?.classList.toggle('is-disabled', isVanilla);

        shiftSelect().disabled = !isGame;
        $('dfo-shift-hint').textContent = isGame ? SHIFT_HINT[shiftMode()] : 'Available for In-Game algorithms only.';

        owlSelect().disabled = isVanilla;
        $('dfo-owls-hint').textContent = isVanilla
            ? 'Vanilla places the owl on all 47 original route cells.'
            : owlSelect().value === 'auto'
                ? `Effective on ${st.level}: ${AUTO_OWL_LABEL[st.level]}`
                : '';

        const m = current();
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
        renderStageBar(m);
        canvasEl().innerHTML = canvasHtml();
        $('dfo-hover').innerHTML = m ? hoverHtml(m) : '';
        syncControls();
        if (opts.preserveView) applyTransform(); else fitViewport();
        if (st.inspectorTab === 'solver') renderSolverPanel();
        else if (st.inspectorTab === 'stats') renderStats();
        else if (st.inspectorTab === 'templates') renderTemplates();
        else if (st.inspectorTab === 'play') renderPlayInspector();
    }

    function stepTestDirection(dir: Side): void {
        const m = current();
        if (!m || !st.test.state || st.test.state.exited) return;
        const maze = toMaze(m);
        const valid = evaluateTriggers(maze, st.stepTriggers, st.test.state).find((o) => o.validDoor && o.trigger.side === dir);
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

    function stepOobTriggerIndex(trigIndex: number): void {
        const m = current();
        if (!m || !st.oob.state || st.oob.state.exited) return;
        const trig = st.stepTriggers.find((t) => t.index === trigIndex);
        if (!trig) return;
        const out = stepOob(toMaze(m), st.oob.state, trig, st.stepTriggers);
        if (!out.reachable) return;
        st.oob.history.push({ prev: st.oob.state, trigger: trig, outcome: out });
        st.oob.state = out.next;
        st.oob.hoverTrigger = -1;
        st.oob.focusStep = 0;
        render({ preserveView: true });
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
            '<div class="dfo-popover-h">How room 0x22 &amp; OOB work</div>' +
            '<p>Room 0x22 holds five forest areas in one map. Touching any of the 17 step-on triggers adds ±1 or ±10 to the cell index and leaves the room immediately — you cannot walk through one trigger to reach another behind it.</p>' +
            '<p>When walking OOB into a trigger outside your area, void cells keep the previous template and invalid arrival sides keep the previous landing coordinates. Wings return to Waterfall (0x21) if you entered Part 1 (&lt;140) or Doubles (0x1F) if you entered Part 2.</p>';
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
        if (st.algo === 'vanilla') {
            clampSolverEndpoints(st.vanilla);
            resetTestState();
            resetOobState();
            render();
            return;
        }
        st.pending = true;
        st.mazes[st.level] = undefined;
        st.test.state = null;
        st.oob.state = null;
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
    const forget = (): void => { for (const k of LEVELS) delete st.mazes[k]; };

    // ── Resizable side panel splitters ─────────────────────────────────────────────────────────
    let dragSplit: { side: 'left' | 'right'; startX: number; startW: number } | null = null;
    const applyWidth = (side: 'left' | 'right', px: number): void => {
        const body = $('dfo-body');
        const total = body.clientWidth || 1200;
        if (side === 'left') {
            const curRight = parseInt(getComputedStyle(pane).getPropertyValue('--dfo-insp-w') || '300', 10) || 300;
            const maxL = Math.max(160, Math.min(380, total - curRight - 290));
            pane.style.setProperty('--dfo-rail-w', `${Math.max(160, Math.min(maxL, Math.round(px)))}px`);
        } else {
            const curLeft = parseInt(getComputedStyle(pane).getPropertyValue('--dfo-rail-w') || '224', 10) || 224;
            const maxR = Math.max(220, Math.min(520, total - curLeft - 290));
            pane.style.setProperty('--dfo-insp-w', `${Math.max(220, Math.min(maxR, Math.round(px)))}px`);
        }
        if (st.view.isFit) fitViewport(); else applyTransform();
    };

    pane.querySelectorAll<HTMLElement>('[data-dfo-split]').forEach((sp) => {
        sp.addEventListener('pointerdown', (ev) => {
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            const sibling = side === 'left' ? pane.querySelector<HTMLElement>('.dfo-rail') : pane.querySelector<HTMLElement>('.dfo-inspector');
            const startW = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 224 : 300);
            dragSplit = { side, startX: ev.clientX, startW };
            sp.classList.add('is-dragging');
            ev.preventDefault();
        });
        sp.addEventListener('dblclick', () => {
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            pane.style.setProperty(side === 'left' ? '--dfo-rail-w' : '--dfo-insp-w', side === 'left' ? '224px' : '300px');
            if (st.view.isFit) fitViewport(); else applyTransform();
        });
        sp.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault();
            const side = sp.dataset.dfoSplit as 'left' | 'right';
            const sibling = side === 'left' ? pane.querySelector<HTMLElement>('.dfo-rail') : pane.querySelector<HTMLElement>('.dfo-inspector');
            const cur = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 224 : 300);
            const delta = (ev.key === 'ArrowRight' ? 16 : -16) * (side === 'right' ? -1 : 1);
            applyWidth(side, cur + delta);
        });
    });

    // ── Panning drag, Boy drag & drop, & wheel/pinch-to-zoom ───────────────────────────────────
    let panDrag: { startX: number; startY: number; baseX: number; baseY: number; moved: boolean } | null = null;
    let boyDrag: { startX: number; startY: number; target: MapNode; moved: boolean } | null = null;
    let suppressClick = false;
    const vpNode = viewportEl();
    if (vpNode) {
        vpNode.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0 || st.stageMode === 'test' || st.noRom || st.error || !current()) return;
            const tgt = ev.target as Element;
            const boyEl = tgt.closest('[data-dfo-boy]');
            if (boyEl && st.stageMode === 'map' && st.currentProjection) {
                boyDrag = { startX: ev.clientX, startY: ev.clientY, target: st.solver.start, moved: false };
                suppressClick = false;
                boyEl.classList.add('is-dragging');
                ev.preventDefault();
                return;
            }
            if (tgt.closest('[data-dfo-oob-trig], button, select, input, a')) return;
            panDrag = { startX: ev.clientX, startY: ev.clientY, baseX: st.view.panX, baseY: st.view.panY, moved: false };
            suppressClick = false;
        });
        vpNode.addEventListener('wheel', (ev) => {
            if (st.stageMode === 'test' || st.noRom || st.error || !current()) return;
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
        if (boyDrag && st.currentProjection && vpNode) {
            if (!boyDrag.moved && Math.hypot(ev.clientX - boyDrag.startX, ev.clientY - boyDrag.startY) > 3) {
                boyDrag.moved = true;
                suppressClick = true;
            }
            const r = vpNode.getBoundingClientRect();
            const sx = (ev.clientX - r.left - st.view.panX) / (st.view.scale || 1);
            const sy = (ev.clientY - r.top - st.view.panY) / (st.view.scale || 1);
            const marker = document.getElementById('dfo-boy-marker');
            if (marker) marker.innerHTML = renderBoyMarkerContent(sx, sy, st.boySprite);
            const hit = st.currentProjection.hitTest(sx, sy);
            const dropRing = document.getElementById('dfo-boy-drop-ring');
            if (hit) {
                boyDrag.target = hit;
                const [hx, hy] = st.currentProjection.nodeCenter(hit);
                if (dropRing) {
                    dropRing.setAttribute('cx', String(hx));
                    dropRing.setAttribute('cy', String(hy));
                    dropRing.removeAttribute('hidden');
                }
            } else if (dropRing) {
                dropRing.setAttribute('hidden', '');
            }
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
        if (boyDrag) {
            const dropped = boyDrag.target;
            const moved = boyDrag.moved;
            boyDrag = null;
            document.getElementById('dfo-boy-marker')?.classList.remove('is-dragging');
            document.getElementById('dfo-boy-drop-ring')?.setAttribute('hidden', '');
            if (moved && dropped) st.solver.start = dropped;
            if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
            render({ preserveView: true });
        }
        if (panDrag) {
            panDrag = null;
            viewportEl()?.classList.remove('is-panning');
            if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
        }
    });

    // ── Click, change, hover, and keyboard handlers ────────────────────────────────────────────
    pane.addEventListener('click', (ev) => {
        if (suppressClick) { suppressClick = false; return; }
        const rawTarget = ev.target as Element;
        if (rawTarget.closest('[data-dfo-boy]')) return;
        const el = rawTarget.closest<HTMLElement>(
            '[data-dfo-mode],[data-dfo-algo],[data-dfo-level],[data-dfo-proj],[data-dfo-route],' +
            '[data-dfo-tab],[data-dfo-tpl],[data-dfo-cell],[data-dfo-room],[data-dfo-wings],' +
            '[data-dfo-solve-quick-goal],[data-dfo-test-dir],[data-dfo-oob-trig],[data-dfo-oob-row],' +
            '[data-dfo-oob-view],[data-dfo-oob-focus],' +
            '#dfo-random,#dfo-info-btn,#dfo-switch-rom,#dfo-zin,#dfo-zout,#dfo-zfit,' +
            '#dfo-solve-reset-start,#dfo-solve-use-exact,' +
            '#dfo-test-reset,#dfo-test-again,#dfo-test-part2,' +
            '#dfo-oob-step-opt,#dfo-oob-step-opt-side,#dfo-oob-undo,#dfo-oob-reset',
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
            } else if (next === 'test') {
                st.inspectorTab = 'play';
                resetTestState();
            } else {
                st.inspectorTab = 'solver';
                resetOobState();
                requestOobMap();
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
            if (st.mazes[st.level]) {
                clampSolverEndpoints(st.mazes[st.level]);
                resetTestState();
                resetOobState();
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
            st.routeOverlay = el.dataset.dfoRoute as RouteOverlayMode;
            render({ preserveView: true });
        } else if (el.dataset.dfoTab) {
            st.inspectorTab = el.dataset.dfoTab as InspectorTab;
            if (st.inspectorTab === 'templates') requestVariations();
            render({ preserveView: true });
        } else if (el.dataset.dfoTpl) {
            st.selectedTemplate = Number(el.dataset.dfoTpl);
            render({ preserveView: true });
        } else if (el.dataset.dfoCell && st.stageMode === 'map') {
            const c = Number(el.dataset.dfoCell);
            if (!Number.isNaN(c)) {
                st.solver.goal = { kind: 'cell', cell: c };
                render({ preserveView: true });
            }
        } else if (el.dataset.dfoRoom && st.stageMode === 'map') {
            st.solver.goal = { kind: 'room', room: el.dataset.dfoRoom as SpecialRoomId };
            render({ preserveView: true });
        } else if (el.dataset.dfoWings !== undefined) {
            st.solver.wings = Number(el.dataset.dfoWings);
            render({ preserveView: true });
        } else if (el.dataset.dfoSolveQuickGoal) {
            st.solver.goal = { kind: 'room', room: el.dataset.dfoSolveQuickGoal as SpecialRoomId };
            render({ preserveView: true });
        } else if (el.id === 'dfo-solve-reset-start') {
            st.solver.start = { kind: 'room', room: 'waterfall' };
            render({ preserveView: true });
        } else if (el.id === 'dfo-solve-use-exact') {
            st.projection = 'exact';
            render();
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
        } else if (el.dataset.dfoOobView) {
            st.oob.viewMode = el.dataset.dfoOobView as OobViewMode;
            render({ preserveView: true });
        } else if (el.dataset.dfoOobFocus !== undefined) {
            st.oob.focusStep = Number(el.dataset.dfoOobFocus);
            render({ preserveView: true });
        } else if (el.dataset.dfoOobTrig) {
            stepOobTriggerIndex(Number(el.dataset.dfoOobTrig));
        } else if (el.dataset.dfoOobRow) {
            stepOobTriggerIndex(Number(el.dataset.dfoOobRow));
        } else if (el.id === 'dfo-oob-step-opt' || el.id === 'dfo-oob-step-opt-side') {
            const m = current();
            if (!m) return;
            const { oobRoute } = oobContext(m);
            if (oobRoute.steps.length) stepOobTriggerIndex(oobRoute.steps[0].trigger.index);
        } else if (el.id === 'dfo-oob-undo') {
            const last = st.oob.history.pop();
            if (last) {
                st.oob.state = last.prev;
                st.oob.focusStep = 0;
                render({ preserveView: true });
            }
        } else if (el.id === 'dfo-oob-reset') {
            resetOobState();
            render({ preserveView: true });
        }
    });

    bindExportButton('dfo-play', (target: ExportTarget) => {
        const m = current();
        if (!m || st.pending || building !== null) return;
        const invincible = invincibleCheck().checked;
        const owls = owlMode();
        if (inGame()) {
            startBuilding(); render({ preserveView: true });
            const sm = shiftMode();
            post({
                command: 'forestPlay',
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
        if (id === 'dfo-solve-alchemist') { st.solver.visitAlchemist = (tgt as HTMLInputElement).checked; render({ preserveView: true }); return; }
        if (id === 'dfo-solve-oglin') { st.solver.visitOglin = (tgt as HTMLInputElement).checked; render({ preserveView: true }); return; }
        if (id === 'dfo-solve-oob') { st.solver.showOob = (tgt as HTMLInputElement).checked; render(); return; }
        if (id === 'dfo-test-start') { resetTestState(tgt.value as StartExitKey); render(); return; }
        if (id === 'dfo-test-reveal') { st.test.revealRoom = (tgt as HTMLInputElement).checked; render(); return; }
        if (id === 'dfo-oob-start') { resetOobState(tgt.value as StartExitKey); render({ preserveView: true }); return; }
        if (id === 'dfo-oob-target') { st.oob.targetKey = tgt.value as OobTargetKey; st.oob.focusStep = 0; render({ preserveView: true }); return; }
        if (id === 'dfo-oob-custom') { st.oob.customCell = Number(tgt.value) || 0; st.oob.focusStep = 0; render({ preserveView: true }); }
    });

    pane.addEventListener('keydown', (ev) => {
        const tgt = ev.target as HTMLElement;
        if (tgt.id === 'dfo-seed' && ev.key === 'Enter') {
            ev.preventDefault();
            forget();
            if (st.algo !== 'vanilla') generate();
        } else if (tgt.id === 'dfo-oob-custom' && ev.key === 'Enter') {
            ev.preventDefault();
            st.oob.customCell = Number((tgt as HTMLInputElement).value) || 0;
            st.oob.focusStep = 0;
            render({ preserveView: true });
        }
    });

    pane.addEventListener('mouseover', (ev) => {
        const m = current();
        if (!m) return;
        if (st.stageMode === 'map') {
            const roomEl = (ev.target as Element).closest<SVGGElement>('[data-dfo-room]');
            const rId = (roomEl ? roomEl.getAttribute('data-dfo-room') || '' : '') as '' | SpecialRoomId;
            const g = (ev.target as Element).closest<SVGGElement>('[data-dfo-cell]');
            const c = g ? Number(g.getAttribute('data-dfo-cell')) : -1;
            if (c === st.hover && rId === st.hoverRoom) return;
            st.hover = c;
            st.hoverRoom = rId;
            const box = document.getElementById('dfo-hover');
            if (box) box.innerHTML = hoverHtml(m);
            return;
        }
        if (st.stageMode === 'oob') {
            const el = (ev.target as Element).closest<Element>('[data-dfo-oob-trig], [data-dfo-oob-row]');
            const idx = el ? Number(el.getAttribute('data-dfo-oob-trig') ?? el.getAttribute('data-dfo-oob-row')) : -1;
            if (idx === st.oob.hoverTrigger) return;
            st.oob.hoverTrigger = idx;
            const box = document.getElementById('dfo-hover');
            if (box) box.innerHTML = hoverHtml(m);
            const hl = document.getElementById('dfo-oob-hover-line');
            const s = st.oob.state;
            if (hl && s) {
                const trig = idx >= 0 ? st.stepTriggers.find((t) => t.index === idx) : undefined;
                if (trig) {
                    const out = stepOob(toMaze(m), s, trig, st.stepTriggers);
                    if (out.reachable && out.walkPath.length >= 2) {
                        hl.setAttribute('points', pathPointsAttr(out.walkPath));
                        hl.removeAttribute('hidden');
                    } else {
                        hl.setAttribute('hidden', '');
                    }
                } else {
                    hl.setAttribute('hidden', '');
                }
            }
        }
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
            st.noRom = false;
            st.error = '';
            st.pictures = new Map((msg.templates as Picture[]).map((p) => [p.id, p]));
            if (msg.roomPictures) st.roomPictures = msg.roomPictures;
            if (msg.boySprite !== undefined) st.boySprite = msg.boySprite;
            if (Array.isArray(msg.stepTriggers) && msg.stepTriggers.length) st.stepTriggers = msg.stepTriggers;
            st.keep = msg.keep;
            st.vanilla = msg.vanilla;
            clampSolverEndpoints(st.vanilla);
            resetTestState();
            resetOobState();
            render();
        } else if (msg.command === 'forestVariationsData') {
            if (!msg.error && msg.variations) {
                st.variations = msg.variations;
                if (st.inspectorTab === 'templates') renderTemplates();
            }
        } else if (msg.command === 'forestOobMapData') {
            if (!msg.error && msg.map) {
                st.oobMap = msg.map;
                if (Array.isArray(msg.stepTriggers) && msg.stepTriggers.length) st.stepTriggers = msg.stepTriggers;
                if (st.stageMode === 'oob') render({ preserveView: true });
            }
        } else if (msg.command === 'forestMaze') {
            if (!msg.error && (st.algo === 'vanilla' || msg.algo !== st.algo)) return;
            st.pending = false;
            if (msg.error) { st.play = esc(msg.error); st.playWarn = true; render(); return; }
            st.mazes[msg.difficulty as Level] = msg.maze;
            clampSolverEndpoints(msg.maze);
            resetTestState();
            resetOobState();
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
