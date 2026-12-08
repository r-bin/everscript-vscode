// Ownership: pure HTML scaffold for the World tab (src/games/evermore/world-tab).
// Shares .scr-pane / .scr-top / .scr-body / .scr-rail / .scr-mid / .scr-side from scripts-tab.css;
// populated and driven by webview/world-tab.dom.ts; the door randomizer bar by webview/world-seed.dom.ts.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';

/** The door randomizer bar (webview/world-seed.dom.ts): Vanilla / Chaos, seed, Generate, the Export button (Play, IPS, ROM). */
function seedBarHtml(): string {
    return '<div class="scr-top wld-seedbar">' +
        '<span class="scr-title wld-seed-title">Door Randomizer</span>' +
        '<div class="scr-seg" role="group" title="How the doors are wired">' +
        '<button class="scr-seg-btn scr-on" data-wld-rando="vanilla" title="Every door leads where it did">Vanilla</button>' +
        '<button class="scr-seg-btn" data-wld-rando="chaos" title="Chaos: every extracted door shuffled by the pre-defined rules (paired doors 2-way, drops among drops; scenes, fights, Dog-only doors and boss rooms kept vanilla). No logic yet: a seed may need an item it cannot give first">Chaos</button>' +
        '</div>' +
        '<label class="scr-check" title="Same seed, same wiring">Seed <input class="scr-search wld-seed" id="wld-seed" type="number" min="0" step="1"></label>' +
        '<button class="scr-btn" id="wld-generate" title="A new seed: another chaos wiring, drawn on the map">Generate</button>' +
        '<span class="wld-seed-note" id="wld-seed-note"></span>' +
        '<span class="scr-tools">' + exportButtonHtml('wld-play', { tip: 'Build the 4 MB ROM with this wiring (Vanilla: every door through the 4th MB, as in vanilla)' }) + '</span>' +
        '</div>';
}

function buildWorldTabHtml(): string {
    return '<div class="tab-pane scr-pane wld-pane" data-tab="world" style="display:none">' +
        '<div class="scr-top wld-top">' +
        '<span class="scr-title">World Map</span>' +
        '<span class="wld-stats" id="wld-stats">Loading…</span>' +
        '<div class="scr-seg wld-presets" role="group">' +
        '<button class="scr-seg-btn scr-on" data-wld-preset="doors">Doors</button>' +
        '<button class="scr-seg-btn" data-wld-preset="cutscenes">Cutscenes</button>' +
        '<button class="scr-seg-btn" data-wld-preset="rando">Door Rando</button>' +
        '<button class="scr-seg-btn" data-wld-preset="all">All</button>' +
        '</div>' +
        '<div class="scr-seg wld-modes" role="group" title="World view mode">' +
        '<button class="scr-seg-btn" data-wld-mode="graph" title="Compact room-card graph">Graph</button>' +
        '<button class="scr-seg-btn scr-on" data-wld-mode="atlas" title="Actual map renders sized by ROM header, connected via triggers and entrances (default)">Map Atlas</button>' +
        '</div>' +
        '<select class="wld-sel" id="wld-act" title="Filter by Act">' +
        '<option value="">All Acts</option>' +
        '<option value="Podunk">Podunk</option>' +
        '<option value="Prehistoria">Prehistoria</option>' +
        '<option value="Antiqua">Antiqua</option>' +
        '<option value="Gothica">Gothica</option>' +
        '<option value="Omnitopia">Omnitopia</option>' +
        '</select>' +
        '<input class="scr-search wld-search" id="wld-search" type="text" placeholder="Search room, area, 0xid…" autocomplete="off" spellcheck="false">' +
        '<div class="wld-actions">' +
        '<button class="scr-btn" data-wld-zoom="out" title="Zoom out">−</button>' +
        '<button class="scr-btn" data-wld-zoom="fit" title="Fit graph to view">Fit</button>' +
        '<button class="scr-btn" data-wld-zoom="in" title="Zoom in">+</button>' +
        '<button class="scr-btn" id="wld-export" data-wld-export="1" title="Export door-graph.json">Export JSON</button>' +
        '</div>' +
        '</div>' +
        seedBarHtml() +
        '<div class="wld-filters" id="wld-filters"></div>' +
        '<div class="scr-body wld-body">' +
        '<div class="scr-rail wld-rail" id="wld-rail"><div class="scr-empty">Open World tab to load ROM graph…</div></div>' +
        '<div class="scr-mid wld-canvas-wrap" id="wld-canvas-wrap">' +
        '<svg id="wld-svg" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
        '<marker id="wld-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L7,4 L0,7 z" fill="context-stroke"/>' +
        '</marker>' +
        '</defs>' +
        '<g id="wld-viewport"></g>' +
        '</svg>' +
        '<div class="wld-hud" id="wld-hud">Hover room to trace · Drag to pan · Scroll to zoom · Esc clears focus</div>' +
        '</div>' +
        '<div class="scr-side wld-side" id="wld-side"><div class="scr-empty">Select a room, edge, or cutscene chain.</div></div>' +
        '</div>' +
        '</div>';
}

export { buildWorldTabHtml };
