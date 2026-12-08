// Ownership: the Dark Forest tab's pane scaffold. Pure; the maze arrives from the host
// (`forestIndex`, `forestMaze`, `forestVariationsData`) and is drawn by webview/dark-forest-tab.dom.ts.
// 3-column layout: left algorithm sidebar, center pan/zoom maze stage, right 4-tab inspector
// (Settings with Map Projection on top, Solver with checklist & integrated Room 0x22 step-through,
// Stats, Templates). Uses --ui-* tokens.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';
import { uiIconSvg } from '../../../core/webview/ui/icons';

function glyphSvg(paths: string): string {
    return (
        '<svg class="dfo-algo-glyph" width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
        'stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" ' +
        `aria-hidden="true" focusable="false">${paths}</svg>`
    );
}

interface AlgoVariantSpec {
    id: string;
    label: string;
    desc: string;
    tip: string;
    glyph: string;
}

interface AlgoGroupSpec {
    title: string;
    credit: string;
    summary: string;
    variants: AlgoVariantSpec[];
}

const ALGO_GROUPS: readonly AlgoGroupSpec[] = [
    {
        title: 'Vanilla',
        credit: 'Square USA, 1995',
        summary: 'Original ROM layout',
        variants: [
            {
                id: 'vanilla',
                label: 'Original ROM',
                desc: 'Hand-built 140-cell maze',
                tip: 'The original two-part forest layout stored in room 0x22.',
                glyph: glyphSvg('<path d="M2 3h12v10H2z"/><path d="M5 3v6h4v4M9 7h5"/>'),
            },
        ],
    },
    {
        title: 'Growing Tree',
        credit: 'Jamis Buck',
        summary: 'Winding corridors & branches',
        variants: [
            {
                id: 'baked',
                label: 'Pre-baked · Custom shape',
                desc: 'New footprint & exits',
                tip: 'Jamis Buck\'s Growing Tree: searches many candidates here and bakes the best into the ROM with new footprint and exit positions.',
                glyph: glyphSvg('<path d="M3 2v4h4v3H4v5M7 6h5v4H9v4"/>'),
            },
            {
                id: 'baked-same',
                label: 'Pre-baked · Vanilla shape',
                desc: 'Original 140 cells, new walls',
                tip: 'Jamis Buck\'s Growing Tree: re-carves walls while keeping the original 140-cell footprint and exit locations.',
                glyph: glyphSvg('<path d="M2 3h12v10H2z"/><path d="M5 3v4h5v3H6v3"/>'),
            },
            {
                id: 'growing',
                label: 'In-Game · Way-first',
                desc: 'Live SNES, path carved first',
                tip: 'Jamis Buck\'s Growing Tree in Everscript: carves a winding path from arrival to exit first, then grows side branches in the background.',
                glyph: glyphSvg('<path d="M3 2v3h3v3h3v3h4v3M6 8v5M9 5h4"/>'),
            },
        ],
    },
    {
        title: 'Binary Tree',
        credit: 'Classic',
        summary: 'Fast 1-pass L-corridors',
        variants: [
            {
                id: 'binary',
                label: 'In-Game · Fast',
                desc: 'Instant single pass',
                tip: 'Classic Binary Tree in Everscript: every cell points south or toward one corner in one pass, forming long border corridors.',
                glyph: glyphSvg('<path d="M3 3h10M3 6h7M3 9h4M3 3v10h10"/>'),
            },
        ],
    },
    {
        title: 'Wandering',
        credit: 'Block Hunt-and-Kill',
        summary: '3×3 blocks, serpentine path',
        variants: [
            {
                id: 'wandering',
                label: 'In-Game · Blocks',
                desc: 'High reach & U-turns',
                tip: 'Divides each part into 3×3 blocks with a pre-planned serpentine coarse route; each block grows a random hunt-and-kill tree.',
                glyph: glyphSvg('<rect x="2" y="2" width="5" height="5" rx="0.5"/><rect x="9" y="2" width="5" height="5" rx="0.5"/><rect x="2" y="9" width="5" height="5" rx="0.5"/><rect x="9" y="9" width="5" height="5" rx="0.5"/><path d="M4.5 4.5h7v7h-7"/>'),
            },
        ],
    },
];

function renderAlgoSidebar(): string {
    return (
        '<nav class="dfo-rail" aria-label="Maze algorithms">' +
        ALGO_GROUPS.map((g) => (
            '<div class="dfo-algo-group">' +
            `<div class="dfo-algo-head"><span class="dfo-algo-title">${g.title}</span><span class="dfo-algo-credit">${g.credit}</span></div>` +
            `<div class="dfo-algo-summary">${g.summary}</div>` +
            '<div class="dfo-algo-list">' +
            g.variants.map((v) => (
                `<button type="button" class="dfo-algo-btn${v.id === 'vanilla' ? ' is-sel' : ''}" data-dfo-algo="${v.id}" title="${v.tip}">` +
                v.glyph +
                `<span class="dfo-algo-text"><span class="dfo-algo-name">${v.label}</span><span class="dfo-algo-desc">${v.desc}</span></span>` +
                '</button>'
            )).join('') +
            '</div></div>'
        )).join('') +
        '</nav>'
    );
}

function switchRow(id: string, title: string, sub: string, opts?: { checked?: boolean; tip?: string }): string {
    const chk = opts?.checked ? ' checked' : '';
    const tip = opts?.tip ? ` title="${opts.tip}"` : '';
    return (
        `<label class="dfo-switch-row"${tip}>` +
        `<span class="dfo-switch-txt"><span class="dfo-switch-title">${title}</span><span class="dfo-switch-sub">${sub}</span></span>` +
        `<input class="dfo-switch" type="checkbox" id="${id}"${chk}>` +
        '</label>'
    );
}

export function buildDarkForestTabHtml(): string {
    return (
        '<div class="tab-pane dfo-pane" data-tab="forest" style="display:none">' +
        '<header class="dfo-top">' +
        '<div class="dfo-seg" role="group" id="dfo-modes" aria-label="View mode">' +
        '<button type="button" class="dfo-seg-btn is-sel" data-dfo-mode="map" title="Overview grid with connected rooms, Boy start, and route solver">Map</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-mode="test" title="Play through the maze blind with arrow keys or trigger clicks">Test Maze</button>' +
        '</div>' +
        '<div class="dfo-top-actions">' +
        `<button type="button" class="dfo-icon-btn" id="dfo-info-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="How this algorithm and room 0x22 work" title="How this algorithm and room 0x22 work">${uiIconSvg('info')}</button>` +
        exportButtonHtml('dfo-play', { tip: 'Build an extended ROM with these settings; starts in the save-point room before the forest' }) +
        '</div>' +
        '</header>' +
        '<div class="dfo-body" id="dfo-body">' +
        renderAlgoSidebar() +
        '<div class="dfo-split" data-dfo-split="left" role="separator" aria-orientation="vertical" aria-label="Resize algorithm sidebar" tabindex="0" title="Drag to resize · double-click to reset"></div>' +
        '<main class="dfo-stage">' +
        '<div class="dfo-stage-bar" id="dfo-stage-bar" hidden></div>' +
        '<div class="dfo-viewport" id="dfo-viewport">' +
        '<div class="dfo-canvas" id="dfo-canvas"><div class="dfo-empty">Open the tab to read the forest from the ROM…</div></div>' +
        '<div class="dfo-zoom-pill" id="dfo-zoom-pill">' +
        '<button type="button" class="dfo-zoom-btn" id="dfo-zout" title="Zoom out">−</button>' +
        '<span class="dfo-zoom-lvl" id="dfo-zoom-lvl">100%</span>' +
        '<button type="button" class="dfo-zoom-btn" id="dfo-zin" title="Zoom in">+</button>' +
        '<button type="button" class="dfo-zoom-btn dfo-zoom-fit" id="dfo-zfit" title="Fit to viewport">Fit</button>' +
        '</div>' +
        '</div>' +
        '<div class="dfo-status-bar" id="dfo-hover"></div>' +
        '</main>' +
        '<div class="dfo-split" data-dfo-split="right" role="separator" aria-orientation="vertical" aria-label="Resize inspector panel" tabindex="0" title="Drag to resize · double-click to reset"></div>' +
        '<aside class="dfo-inspector" aria-label="Forest inspector">' +
        '<div class="dfo-side-tabs" role="tablist" aria-label="Inspector views">' +
        `<button type="button" role="tab" class="dfo-side-tab is-sel" data-dfo-tab="settings" aria-selected="true">${uiIconSvg('sliders')}<span>Settings</span></button>` +
        `<button type="button" role="tab" class="dfo-side-tab" id="dfo-tab-solver" data-dfo-tab="solver" aria-selected="false">${uiIconSvg('routes')}<span>Solver</span></button>` +
        `<button type="button" role="tab" class="dfo-side-tab" data-dfo-tab="stats" aria-selected="false">${uiIconSvg('stats')}<span>Stats</span></button>` +
        `<button type="button" role="tab" class="dfo-side-tab" data-dfo-tab="templates" aria-selected="false">${uiIconSvg('templates')}<span>Templates</span></button>` +
        `<button type="button" role="tab" class="dfo-side-tab" id="dfo-tab-play" data-dfo-tab="play" aria-selected="false" hidden>${uiIconSvg('routes')}<span>Run Log</span></button>` +
        '</div>' +
        '<div class="dfo-side-panels">' +
        '<section class="dfo-panel" id="dfo-panel-settings" role="tabpanel">' +
        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Map View</div>' +
        '<div class="dfo-field">' +
        '<span class="dfo-label">Projection</span>' +
        '<div class="dfo-seg dfo-seg-full" role="group" id="dfo-proj" aria-label="Map projection">' +
        '<button type="button" class="dfo-seg-btn is-sel" data-dfo-proj="ingame" title="Connects Part 1 and Part 2 directly through Doubles">In-Game</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-proj="compact" title="True 10-wide grid with empty gap rows collapsed">1:1 Compact</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-proj="exact" title="Uncompressed 1:1 grid showing every empty row before 150+">1:1 Exact</button>' +
        '</div>' +
        '<div class="dfo-hint" id="dfo-proj-hint"></div>' +
        '</div>' +
        '<div class="dfo-field">' +
        '<span class="dfo-label">Default paths</span>' +
        '<div class="dfo-seg dfo-seg-4" role="group" id="dfo-routes" aria-label="Default paths">' +
        '<button type="button" class="dfo-seg-btn" data-dfo-route="off" title="Hide route lines">Off</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-route="foot" title="Fastest route by foot">By Foot</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-route="oob" title="Fastest route using OOB jumps + dimmed void rooms">OOB</button>' +
        '<button type="button" class="dfo-seg-btn is-sel" data-dfo-route="both" title="Show By Foot and OOB paths together">Both</button>' +
        '</div>' +
        '<div class="dfo-path-legend">' +
        '<span class="dfo-leg-item"><span class="dfo-swatch is-foot"></span><span>By Foot</span></span>' +
        '<span class="dfo-leg-item"><span class="dfo-swatch is-oob"></span><span>With OOB</span></span>' +
        '<span class="dfo-leg-item"><span class="dfo-swatch is-wing"></span><span>Wings</span></span>' +
        '</div>' +
        '</div>' +
        '<div class="dfo-switch-list">' +
        switchRow('dfo-reverse', 'Reverse mode', 'Timberdrake → Waterfall', {
            tip: 'Start at Timberdrake (0x20) and route backward to Waterfall (0x21) in reverse chronological order.',
        }) +
        switchRow('dfo-alt-routes', 'Alternate loop paths', 'Highlight longer branches', {
            tip: 'Overlay longer alternate paths formed by loop passages.',
        }) +
        '</div>' +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Maze Generation</div>' +
        '<div class="dfo-field">' +
        '<span class="dfo-label">Difficulty</span>' +
        '<div class="dfo-seg dfo-seg-4" role="group" id="dfo-levels" aria-label="Difficulty">' +
        '<button type="button" class="dfo-seg-btn" data-dfo-level="easy" title="Smaller forest, shorter path">Easy</button>' +
        '<button type="button" class="dfo-seg-btn is-sel" data-dfo-level="medium" title="About the original forest\'s size">Medium</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-level="hard" title="Larger forest, longer path">Hard</button>' +
        '<button type="button" class="dfo-seg-btn" data-dfo-level="insane" title="Maximum grid size, longest path">Insane</button>' +
        '</div>' +
        '<div class="dfo-hint" id="dfo-level-hint"></div>' +
        '</div>' +
        '<div class="dfo-field">' +
        '<label class="dfo-label" for="dfo-seed">Seed</label>' +
        '<div class="dfo-seed-row">' +
        '<input class="dfo-input dfo-seed" id="dfo-seed" type="number" min="0" step="1" title="Type a seed and press Enter or leave the field">' +
        `<button type="button" class="dfo-btn" id="dfo-random" title="Roll a new random seed">${uiIconSvg('shuffle')}<span>Random</span></button>` +
        '</div>' +
        '</div>' +
        '<div class="dfo-field">' +
        '<label class="dfo-label" for="dfo-shift">Origin Shift <span class="dfo-credit-tag">CaptainLuma, 2023</span></label>' +
        '<select class="dfo-select" id="dfo-shift" title="When the maze shifts while keeping every exit reachable (in-game algorithms only)">' +
        '<option value="off">Never (static visit)</option>' +
        '<option value="enter">On enter (pre-stirred)</option>' +
        '<option value="transition">On room transition</option>' +
        '<option value="timer">After time (periodic)</option>' +
        '</select>' +
        '<div class="dfo-hint" id="dfo-shift-hint"></div>' +
        '</div>' +
        '<div class="dfo-field">' +
        '<label class="dfo-label" for="dfo-owls">Owls</label>' +
        '<select class="dfo-select" id="dfo-owls" title="How often the guide owl appears on the route">' +
        '<option value="auto">By difficulty (adaptive)</option>' +
        '<option value="all">All route cells (100%)</option>' +
        '<option value="junctions">Junctions only (3-way)</option>' +
        '<option value="75">Most route cells (75%)</option>' +
        '<option value="50">Sparse (50%)</option>' +
        '<option value="25">Rare (25%)</option>' +
        '<option value="off">Off</option>' +
        '</select>' +
        '<div class="dfo-hint" id="dfo-owls-hint"></div>' +
        '</div>' +
        '<div class="dfo-switch-list">' +
        switchRow('dfo-loops', 'Add loops', 'Create alternate paths', {
            tip: 'Add extra passages creating loops. Off: a perfect maze (one path between any two cells).',
        }) +
        switchRow('dfo-invincible', 'Boy & Dog invincible', 'Keep enemies active', {
            checked: true,
            tip: 'Enemies stay active in the forest while keeping Boy and Dog invincible on a fresh save.',
        }) +
        '</div>' +
        '</div>' +
        '<div class="dfo-note" id="dfo-play-note" hidden></div>' +
        '</section>' +
        '<section class="dfo-panel" id="dfo-panel-solver" role="tabpanel" hidden></section>' +
        '<section class="dfo-panel" id="dfo-panel-stats" role="tabpanel" hidden></section>' +
        '<section class="dfo-panel" id="dfo-panel-templates" role="tabpanel" hidden></section>' +
        '<section class="dfo-panel" id="dfo-panel-play" role="tabpanel" hidden></section>' +
        '</div>' +
        '</aside>' +
        '</div>' +
        '</div>'
    );
}
