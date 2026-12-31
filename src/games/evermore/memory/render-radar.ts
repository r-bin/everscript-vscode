// Owner: memory_radar/render-radar.js
// Orchestrates full radar webview HTML: assembles per-tab renderers,
// injects JS data blobs, and wraps in page shell.
// No VS Code dependency — all external state arrives as parameters.

import { buildMemoryTabHtml } from './render-memory-tab';
import { buildCgramTabHtml, buildOamTabHtml, buildVramTabHtml } from './render-ppu-tabs';
import { buildDocsTabHtml, buildRngTabHtml } from '../docs-tab/render-docs-tab';
import { renderRoomsTree, renderVanillaTree, buildRoomRailHtml, buildRoomsJson, VANILLA_ROOMS } from '../rooms';
import { buildSpritesTabHtml } from '../sprites';
import { buildRomTabHtml } from '../rom';
import { buildMusicTabHtml } from '../music';
import { buildScriptsTabHtml } from '../scripts-tab';
import { buildDataTabHtml } from '../data-tab';
import { buildRoutesTabHtml } from '../routes';
import { buildWorldTabHtml } from '../world-tab';
import { buildDarkForestTabHtml } from '../dark-forest';
import { buildPartyTabHtml } from '../party-tab';
import { buildCodeTabHtml } from '../code-tab';
import { buildFluidsTabHtml } from '../fluids';
import * as radarWebview from './webview';
import { shellFrameHtml } from '../../../core/map-editor/shell/frame';
import { tabStripHtml, type TabItem } from '../../../core/webview/ui/tab-strip';

export const RADAR_TABS: readonly TabItem[] = [
    { id: 'radar', label: 'Memory', icon: 'memory', tooltip: 'Memory map: CPU bus, WRAM, ROM banks, VRAM, OAM, and CGRAM' },
    { id: 'rooms', label: 'Maps', icon: 'map', tooltip: 'Room maps, tiles, triggers, objects, and map editor' },
    { id: 'sprites', label: 'Characters', icon: 'characters', tooltip: 'Characters, enemies, animations, palettes, and stats' },
    { id: 'scaling', label: 'Scaling', icon: 'scaling', tooltip: 'Physical and alchemy damage scaling curves' },
    { id: 'docs', label: 'Docs', icon: 'docs', tooltip: 'Evermore formulas and game mechanics reference' },
    { id: 'rng', label: 'RNG', icon: 'rng', tooltip: 'PRNG state inspector and drop/hit odds simulator' },
    { id: 'music', label: 'Music', icon: 'music', tooltip: 'SPC music sequences, instruments, and voice timeline' },
    { id: 'scripts', label: 'Scripts', icon: 'scripts', tooltip: 'Event scripts by room, animation, and music sequence' },
    { id: 'data', label: 'Data', icon: 'data', tooltip: 'ROM data tables, palettes, and structured records' },
    { id: 'routes', label: 'Routes', icon: 'routes', tooltip: 'Playthrough routes, progression steps, and item checks' },
    { id: 'world', label: 'World', icon: 'world', tooltip: 'World room connections, exits, entrances, cutscene chains, and door-randomizer graph' },
    { id: 'forest', label: 'Forest', icon: 'forest', tooltip: 'The Dark Forest maze: its cells drawn as their templates, generated mazes, Play' },
    { id: 'party', label: 'Party', icon: 'party', tooltip: 'Sketch a party: players, a body per act, pad buttons and ring menus' },
    { id: 'code', label: 'Code', icon: 'code', tooltip: 'Every known routine: asm with comments, callers and calls, its C' },
    { id: 'fluids', label: 'Fluids', icon: 'fluids', tooltip: 'Fluid visual styles (water, lava, waterfalls, swamp) and live emulator override' },
];

type MemoryArgs = Parameters<typeof buildMemoryTabHtml>;
type RoomTree = Parameters<typeof buildRoomsJson>[0];
/** The Sprites tab's data (characters, animations, stat names) as the host hands it over; absent without a ROM. */
interface SpritesBundle { characters?: readonly unknown[]; animations?: readonly unknown[]; statNames?: object }

/**
 * Build the complete radar webview HTML.
 * The last parameters (enumByAddr, vanillaRoomDetails, byteScriptFocus, spritesBundle,
 * importedRooms: rail groups of converted rooms)
 * are provided by the call site in extension.js; tests call with 8 args and
 * rely on the defaults.
 */
function renderRadarHtml(
    scope: MemoryArgs[0], refs: MemoryArgs[1], pools: MemoryArgs[2], argRefs: MemoryArgs[3], mapByAddr: MemoryArgs[4],
    roomTree: RoomTree = [], activeTab: string = 'radar', selectedMap: string | null = null,
    chars: unknown[] = [], scaleActive: boolean = false, itemIcons: { loot: object; alchemy: object } | null = null,
    hitLookup: object | null = null,
    enumByAddr: MemoryArgs[5] = new Map(), vanillaRoomDetails: object = {}, byteScriptFocus: string = '',
    spritesBundle: SpritesBundle | null = null, importedRooms: Parameters<typeof buildRoomRailHtml>[2] = [],
): string {
    // ── Memory tab (grid + detail table) ───────────────────────────────────
    const { html: memoryTabHtml, cellData } = buildMemoryTabHtml(
        scope, refs, pools, argRefs, mapByAddr, enumByAddr
    );

    // ── JS data blobs ───────────────────────────────────────────────────────
    const css    = radarWebview.css;
    const jsData = 'var CELLS=' + JSON.stringify(cellData).replace(/<\/script>/gi, '<\\/script>') + ';' +
        // The ring menu's icons, decoded from the ROM (rooms/data/item-icons.ts):
        // `loot` by LOOT_REWARD name for the Rooms tab, `alchemy` by formula
        // name for the Scaling tab. Empty without a ROM — both fall back.
        '\nvar ITEM_ICONS=' + JSON.stringify(itemIcons || { loot: {}, alchemy: {} }) + ';';

    // ── Rooms tab data ──────────────────────────────────────────────────────
    const treeHtml        = renderRoomsTree(roomTree);
    const vanillaTreeHtml = renderVanillaTree();
    const roomsData =
        buildRoomsJson(roomTree, activeTab, selectedMap) +
        '\nvar ACTIVE_BYTE_SCRIPT_FOCUS=' + JSON.stringify(byteScriptFocus || '') + ';' +
        '\nvar VANILLA_ROOMS_DATA=' + JSON.stringify(VANILLA_ROOMS) + ';' +
        '\nvar VANILLA_ROOM_DETAILS=' + JSON.stringify(vanillaRoomDetails).replace(/<\/script>/gi, '<\\/script>') + ';';

    // ── Scaling tab data ────────────────────────────────────────────────────
    const scalingData =
        'var SC_CHARS=' + JSON.stringify(chars) + ';' +
        'var SC_HIT_LOOKUP=' + JSON.stringify(hitLookup || {}) + ';' +
        'var SC_SCALE_ACTIVE=' + (scaleActive ? 'true' : 'false') + ';' +
        'var SC_BOY={atk1:7,def1:5,hp1:30,atkG:2,defG:1,hpG:9,hitRate1:38,hitRateG:1};' +
        'var SC_DOG={atk1:17,def1:10,hp1:36,atkG:4,defG:6,hpG:9,hitRate1:50,hitRateG:1};' +
        'var SC_SCALABLE={0:SC_BOY,1:SC_DOG};' +
        'var SC_WEAPONS=[' +
        '{id:"sw1",label:"Sword I",type:"sword",bonus:10},' +
        '{id:"sw2",label:"Sword II",type:"sword",bonus:20},' +
        '{id:"sw3",label:"Sword III",type:"sword",bonus:30},' +
        '{id:"sw4",label:"Sword IV",type:"sword",bonus:50},' +
        '{id:"ax1",label:"Axe I",type:"axe",bonus:15},' +
        '{id:"ax2",label:"Axe II",type:"axe",bonus:25},' +
        '{id:"ax3",label:"Axe III",type:"axe",bonus:35},' +
        '{id:"ax4",label:"Axe IV",type:"axe",bonus:50},' +
        '{id:"sp1",label:"Spear I",type:"spear",bonus:20},' +
        '{id:"sp2",label:"Spear II",type:"spear",bonus:30},' +
        '{id:"sp3",label:"Spear III",type:"spear",bonus:40},' +
        '{id:"sp4",label:"Spear IV",type:"spear",bonus:50}' +
        '];' +
        'var SC_SPELLS=[' +
        '{id:"acid",label:"Acid Rain",type:"alchemy",might:17,color:"#4b9f67"},' +
        '{id:"corrosion",label:"Corrosion",type:"alchemy",might:25,color:"#5ab08c"},' +
        '{id:"drain",label:"Drain",type:"alchemy",might:25,color:"#8e8bc7"},' +
        '{id:"flash",label:"Flash",type:"alchemy",might:27,color:"#d6a34a"},' +
        '{id:"hardball",label:"Hard Ball",type:"alchemy",might:21,color:"#4c86d9"},' +
        '{id:"doubledrain",label:"Double Drain",type:"alchemy",might:50,color:"#8f6bd1"},' +
        '{id:"lance",label:"Lance",type:"alchemy",might:50,color:"#46a9a1"},' +
        '{id:"crush",label:"Crush",type:"alchemy",might:62,color:"#c07845"},' +
        '{id:"fireball",label:"Fireball",type:"alchemy",might:62,color:"#db7049"},' +
        '{id:"sting",label:"Sting",type:"alchemy",might:75,color:"#d2b247"},' +
        '{id:"explosion",label:"Explosion",type:"alchemy",might:87,color:"#df5d3c"},' +
        '{id:"storm",label:"Lightning Storm",type:"alchemy",might:87,color:"#6797df"},' +
        '{id:"firepower",label:"Fire Power",type:"alchemy",might:112,color:"#e0582e"},' +
        '{id:"nitro",label:"Nitro",type:"alchemy",might:112,color:"#ef4343"}' +
        '];' +
        'var SC_COLORS={sword:"#4488ff",axe:"#ff8844",spear:"#44bb66",dog:"#cc88ff"};' +
        'var SC_TIER_OPAC=[0.18,0.32,0.50,0.75];' +
        'var SC_MAX_LEVEL=37;';

    // ── JS bundle ───────────────────────────────────────────────────────────
    const scalingJs = radarWebview.scalingJs();
    const roomsJs   = radarWebview.roomsJs();
    const spritesJs = radarWebview.spritesJs();
    const docsJs    = radarWebview.docsJs;
    const rngJs     = radarWebview.rngJs;

    // ── Sprites tab data & HTML ─────────────────────────────────────────────
    const spritesTabHtml = buildSpritesTabHtml();
    const spritesData =
        'var SPRITES_CHARACTERS_DATA=' + JSON.stringify(spritesBundle?.characters || []).replace(/<\/script>/gi, '<\\/script>') + ';' +
        '\nvar SPRITES_ANIMATIONS=' + JSON.stringify(spritesBundle?.animations || []).replace(/<\/script>/gi, '<\\/script>') + ';' +
        '\nvar SPRITES_STAT_NAMES=' + JSON.stringify(spritesBundle?.statNames || {}).replace(/<\/script>/gi, '<\\/script>') + ';';

    const js = radarWebview.buildMainJs({ jsData, roomsData, scalingData, spritesData, tabStripJs: radarWebview.tabStripJs, roomsJs, scalingJs, spritesJs, docsJs, rngJs, romJs: radarWebview.romJs, musicJs: radarWebview.musicJs, scriptsJs: radarWebview.scriptsJs, dataJs: radarWebview.dataJs, routesJs: radarWebview.routesJs, worldJs: radarWebview.worldJs, forestJs: radarWebview.forestJs, partyJs: radarWebview.partyJs, codeJs: radarWebview.codeJs, fluidsJs: radarWebview.fluidsJs, wramJs: radarWebview.wramJs });

    // ── Rooms tab HTML ──────────────────────────────────────────────────────
    const roomsTabHtml =
        '<div class="tab-pane" data-tab="rooms" style="display:none">' +
        shellFrameHtml({ railHtml: buildRoomRailHtml(treeHtml, vanillaTreeHtml, importedRooms), placeholder: 'Select a room' }) +
        '</div>';

    // ── Scaling tab HTML ────────────────────────────────────────────────────
    const scalingTabHtml =
        '<div class="tab-pane" data-tab="scaling" style="display:none">' +
        '<div class="sc-wrap">' +
        (scaleActive ? '<div class="sc-banner">\u26a0 scale_enemies active \u2014 enemy stats may differ at runtime.</div>' : '') +
        '<div class="sc-note" id="sc-note">\u2605 = scalable (level grows). Scaling uses one physical damage helper for all cases: stamina first adjusts attack, Atlas optionally subtracts 480 before damage, then the same RNG-based physical formula computes min/max/999-cap odds.</div>' +
        '<div class="sc-field" id="sc-mode-field"><span class="sc-label">Damage type</span><select class="sc-sel" id="sc-mode-sel"><option value="physical">Physical</option><option value="alchemy">Offensive Alchemy</option></select></div>' +
        '<div class="sc-field" id="sc-src-field"><span class="sc-label">Source</span><select class="sc-sel" id="sc-src-sel"></select></div>' +
        '<div class="sc-field" id="sc-src-lv-field" style="display:none"><span class="sc-label">Source level</span><select class="sc-sel" style="min-width:80px" id="sc-src-lv"><option value="0">auto</option></select></div>' +
        '<div class="sc-field"><span class="sc-label">Target</span><select class="sc-sel" id="sc-tgt-sel"></select></div>' +
        '<div class="sc-field" id="sc-tgt-lv-field" style="display:none"><span class="sc-label">Target level</span><select class="sc-sel" style="min-width:80px" id="sc-tgt-lv"><option value="0">auto</option></select></div>' +
        '<div class="sc-field" id="sc-al-spell-lv-field" style="display:none"><span class="sc-label">Spell level</span><label class="sc-slider-wrap"><input class="sc-slider" id="sc-al-spell-lv" type="range" min="0" max="9" value="0"><span class="sc-slider-num" id="sc-al-spell-lv-num">0</span></label></div>' +
        '<div class="sc-field" id="sc-al-tgt-lv-field" style="display:none"><span class="sc-label">Target level</span><label class="sc-slider-wrap"><input class="sc-slider" id="sc-al-tgt-lv" type="range" min="1" max="37" value="1"><span class="sc-slider-num" id="sc-al-tgt-lv-num">1</span></label></div>' +
        '<div class="sc-field" id="sc-charge-field"><span class="sc-label">Charge</span><div class="sc-toggle-group"><button class="sc-toggle-btn" data-chg="25">25%</button><button class="sc-toggle-btn" data-chg="50">50%</button><button class="sc-toggle-btn sc-active" data-chg="100">100%</button></div></div>' +
        '<div class="sc-field" id="sc-scale-field"><span class="sc-label">Enemy scale</span><button class="sc-toggle-btn" id="sc-scale-toggle">OFF</button></div>' +
        '<div class="sc-field" id="sc-atlas-field"><span class="sc-label">Atlas</span><button class="sc-toggle-btn" id="sc-atlas-toggle">OFF</button></div>' +
        '</div>' +
        '<div class="sc-chart-layout"><div class="sc-chart-wrap"><div id="sc-chart"></div><div class="sc-hit-chart" id="sc-hit-chart"></div></div><div class="sc-legend" id="sc-legend"></div></div>' +
        '<div id="sc-xinfo" class="sc-xinfo"></div>' +
        '<div class="sc-stats" id="sc-stats"></div>' +
        '<div class="sc-note">\u2605 = scalable (level grows). Scaling uses one physical damage helper for all cases: stamina first adjusts attack, Atlas optionally subtracts 480 before damage, then the same RNG-based physical formula computes min/max/999-cap odds.</div>' +
        '</div>' +
        '</div>';

    const RELOAD_ACTION = { id: 'reload', icon: 'refresh', tooltip: 'Reload the window and reopen this tab' } as const;
    const initialTab = activeTab === 'rom' ? 'radar' : (activeTab || 'radar');

    // ── Assemble full page ──────────────────────────────────────────────────
    return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head>' +
        '<body class="hrest">' +
        tabStripHtml(RADAR_TABS, { id: 'radar-tabs', active: initialTab, ariaLabel: 'Evermore tools', actions: [RELOAD_ACTION] }) +
        // Memory: one tab, six address spaces under its own bar (memory/webview/wram-view.dom.ts).
        '<div class="tab-pane mem-pane" data-tab="radar">' +
        '<div class="mem-subbar" role="group">' +
        '<button class="mem-sub" data-mem-view="bus" title="The CPU\'s 24-bit bus: what every bank and address reaches">Bus</button>' +
        '<button class="mem-sub mem-sub-on" data-mem-view="wram" title="Work RAM: the memory map, this scope\'s reads and writes, CDL coverage">WRAM</button>' +
        '<button class="mem-sub" data-mem-view="rom" title="The ROM file: every bank half, what fills it, CDL coverage">ROM</button>' +
        '<button class="mem-sub" data-mem-view="vram" title="Video RAM: 64 KB pattern tables (CHR) and tilemaps">VRAM</button>' +
        '<button class="mem-sub" data-mem-view="oam" title="Object Attribute Memory: 128 hardware sprites and positions">OAM</button>' +
        '<button class="mem-sub" data-mem-view="cgram" title="Color Generator RAM: 16 sub-palettes (128 BG colors + 128 sprite colors)">CGRAM</button>' +
        // One search field top right for every view: WRAM's, or the ROM feature's (rom-init.js binds #rom-search).
        '<input class="mem-search" id="wram-search" type="text" placeholder="Search $addr or name…" autocomplete="off" spellcheck="false">' +
        '<input class="mem-search" id="rom-search" type="text" placeholder="Search address, room, table…" autocomplete="off" spellcheck="false" style="display:none">' +
        '</div>' +
        memoryTabHtml +
        buildRomTabHtml() +
        buildVramTabHtml() +
        buildOamTabHtml() +
        buildCgramTabHtml() +
        '</div>' +
        roomsTabHtml +
        spritesTabHtml +
        scalingTabHtml +
        buildDocsTabHtml() +
        buildRngTabHtml() +
        buildMusicTabHtml() +
        buildScriptsTabHtml() +
        buildDataTabHtml() +
        buildRoutesTabHtml() +
        buildWorldTabHtml() +
        buildDarkForestTabHtml() +
        buildPartyTabHtml() +
        buildCodeTabHtml() +
        buildFluidsTabHtml() +
        '<script>' + js + '<\/script></body></html>';
}

export { renderRadarHtml };
export type { SpritesBundle };
