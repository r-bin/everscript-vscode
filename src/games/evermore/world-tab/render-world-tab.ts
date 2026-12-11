// Ownership: pure HTML scaffold for the World tab (src/games/evermore/world-tab).
// Single-row top bar + resizable 3-column body (tabbed Rooms/Cutscenes rail, center Map Atlas /
// Graph stage with floating bottom Map-Editor-style pill dock, script-first right inspector).
// Built on shared --ui-* tokens; populated and driven by webview/world-tab.dom.ts.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';
import { uiIconSvg } from '../../../core/webview/ui/icons';
import { PLAY_MENU } from '../play-start/menu';

function buildWorldTabHtml(): string {
    return (
        '<div class="tab-pane wld-pane" data-tab="world" style="display:none">' +
        '<header class="wld-top">' +
        '<div class="wld-seg" role="group" aria-label="World view mode">' +
        '<button type="button" class="wld-seg-btn is-sel" data-wld-mode="atlas" title="Actual map renders sized by ROM header, connected via triggers and entrances (default)">Map Atlas</button>' +
        '<button type="button" class="wld-seg-btn" data-wld-mode="graph" title="Compact room-card graph">Graph</button>' +
        '</div>' +
        '<span class="wld-top-sep" aria-hidden="true"></span>' +
        '<div class="wld-rando-group">' +
        '<div class="wld-seg" role="group" aria-label="Door Randomizer mode">' +
        '<button type="button" class="wld-seg-btn is-sel" data-wld-rando="vanilla" title="Every door leads where it did">Vanilla</button>' +
        '<button type="button" class="wld-seg-btn" data-wld-rando="chaos" title="Chaos: every extracted door shuffled by the pre-defined rules (paired doors 2-way, drops among drops; scenes, fights, Dog-only doors and boss rooms kept vanilla)">Chaos</button>' +
        '</div>' +
        '<label class="wld-seed-lbl" title="Same seed, same wiring">' +
        '<span>Seed</span>' +
        '<input class="wld-input wld-seed" id="wld-seed" type="number" min="0" step="1">' +
        '</label>' +
        `<button type="button" class="wld-btn" id="wld-generate" title="Generate a new random chaos wiring and draw it on the map">${uiIconSvg('shuffle')}<span>Generate</span></button>` +
        '<span class="wld-seed-note" id="wld-seed-note" hidden></span>' +
        '</div>' +
        '<div class="wld-top-actions">' +
        `<button type="button" class="wld-icon-btn" id="wld-info-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="World map summary, legend, and shortcuts" title="World map summary, legend, and shortcuts">${uiIconSvg('info')}</button>` +
        '<button type="button" class="wld-btn" id="wld-export" data-wld-export="1" title="Export evermore-door-graph.json">Export JSON</button>' +
        exportButtonHtml('wld-play', { tip: 'The 4 MB ROM with this wiring (Vanilla: every door through the 4th MB, as in vanilla). Vanilla starts a new game', ...PLAY_MENU, pick: { start: 'vanilla' } }) +
        '</div>' +
        '</header>' +
        '<div class="wld-body" id="wld-body">' +
        '<aside class="wld-rail-pane" aria-label="Rooms and cutscenes">' +
        '<div class="wld-rail-tabs" role="tablist" aria-label="Browse world items">' +
        `<button type="button" role="tab" class="wld-side-tab is-sel" data-wld-rail-tab="rooms" aria-selected="true">${uiIconSvg('map')}<span>Rooms</span><span class="wld-tab-cnt" id="wld-cnt-rooms"></span></button>` +
        `<button type="button" role="tab" class="wld-side-tab" data-wld-rail-tab="cutscenes" aria-selected="false">${uiIconSvg('routes')}<span>Cutscenes</span><span class="wld-tab-cnt" id="wld-cnt-chains"></span></button>` +
        '</div>' +
        '<div class="wld-rail-controls">' +
        '<input class="wld-input wld-search" id="wld-search" type="text" placeholder="Filter rooms, 0xid…" autocomplete="off" spellcheck="false">' +
        '<select class="wld-select" id="wld-act" aria-label="Filter by Act">' +
        '<option value="">All Acts</option>' +
        '<option value="Prehistoria">Prehistoria</option>' +
        '<option value="Antiqua">Antiqua</option>' +
        '<option value="Gothica">Gothica</option>' +
        '<option value="Omnitopia">Omnitopia</option>' +
        '<option value="Podunk">Podunk</option>' +
        '</select>' +
        '</div>' +
        '<div class="wld-rail" id="wld-rail"><div class="wld-empty">Open World tab to load ROM graph…</div></div>' +
        '</aside>' +
        '<div class="wld-split" data-wld-split="left" role="separator" aria-orientation="vertical" aria-label="Resize left sidebar" tabindex="0" title="Drag to resize · double-click to reset"></div>' +
        '<main class="wld-stage">' +
        '<div class="wld-canvas-wrap" id="wld-canvas-wrap">' +
        '<svg id="wld-svg" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
        '<marker id="wld-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L7,4 L0,7 z" fill="context-stroke"/>' +
        '</marker>' +
        '</defs>' +
        '<g id="wld-viewport"></g>' +
        '</svg>' +
        '<div class="wld-hud" id="wld-hud"></div>' +
        '<div class="wld-zoom-pill" id="wld-zoom-pill">' +
        '<button type="button" class="wld-zoom-btn" data-wld-zoom="out" title="Zoom out">−</button>' +
        '<span class="wld-zoom-lvl" id="wld-zoom-lvl">100%</span>' +
        '<button type="button" class="wld-zoom-btn" data-wld-zoom="in" title="Zoom in">+</button>' +
        '<button type="button" class="wld-zoom-btn wld-zoom-fit" data-wld-zoom="fit" title="Fit map to viewport">Fit</button>' +
        '</div>' +
        '<div class="wld-view-filters" id="wld-filters" role="toolbar" aria-label="Map overlays and filters"></div>' +
        '</div>' +
        '</main>' +
        '<div class="wld-split" data-wld-split="right" role="separator" aria-orientation="vertical" aria-label="Resize inspector panel" tabindex="0" title="Drag to resize · double-click to reset"></div>' +
        '<aside class="wld-side" id="wld-side" aria-label="Transition and room inspector">' +
        '<div class="wld-empty">Select a room, transition arrow, or cutscene shortcut.</div>' +
        '</aside>' +
        '</div>' +
        '</div>'
    );
}

export { buildWorldTabHtml };
