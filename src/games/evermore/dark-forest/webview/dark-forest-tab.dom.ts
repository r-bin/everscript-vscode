// Ownership: the Dark Forest tab's browser controller — algorithm sidebar, difficulty header,
// aligned square-tile maze SVG, 3-way route overlay, Origin Shift/Owl/Invincibility settings,
// Stats tab, Templates & Room Variations tab, and ⓘ portal popover.
// Bundled by tools/bundle-pages.mts as dist/webview/dark-forest-tab.js (global DarkForestTab).

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import type { ExportTarget } from '../../../../core/webview/ui/export-button.dom';

type VariationKind = 'sign' | 'sniff' | 'npc';
interface Picture {
    id: number;
    area: number;
    sides: string;
    uri: string;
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
interface Exit { cell: number; side: string; to: number; label: string }
interface MazeMetrics {
    cover: number;
    reach: number;
    stretch: number;
    avgRun: number;
    turns: number;
    longestRoute: number[];
    altRouteCount: number;
}
interface MazeView {
    label: string;
    seed: number | null;
    cells: [number, number][];
    exits: Exit[];
    routes: number[][];
    altRoutes?: number[][];
    metrics?: MazeMetrics;
    changed: number[];
    owls: number[];
    owlMode?: ResolvedOwlMode;
    totalRouteCells?: number;
    extrasKept: number[];
    extrasLost: number[];
    stats: { cells: number; links: number; loops: number; deadEnds: number; junctions: number; route: number[]; reachable: boolean };
}

type Level = 'easy' | 'medium' | 'hard' | 'insane';
type Algo = 'vanilla' | 'baked' | 'baked-same' | 'binary' | 'growing' | 'wandering';
type ShiftMode = 'off' | 'enter' | 'transition' | 'timer';
type OwlMode = 'auto' | 'all' | 'junctions' | '75' | '50' | '25' | 'off';
type ResolvedOwlMode = Exclude<OwlMode, 'auto'>;
type RouteOverlay = 'off' | 'shortest' | 'all';
type InspectorTab = 'settings' | 'stats' | 'templates';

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

const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const pct = (v: number): string => `${Math.round(v * 100)}%`;

const CELL = 46;
const place = (cell: number): [number, number] => {
    const r = Math.floor(cell / 10), c = cell % 10;
    return r >= 14 ? [c + 14, r - 6] : [c, r];
};
const EXIT_NAMES: Record<string, string> = { entrance: 'Start · room 0x21', doubles: 'Doubles · 0x1F', bridge: 'Bridge · 0x1F', boss: 'Timberdrake · 0x20' };
const SIDE_NAMES: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
const BADGE_LABEL: Record<VariationKind, string> = { sign: 'Sign', sniff: 'Sniff', npc: 'NPC' };

function owlBadgeSvg(x: number, y: number): string {
    return (
        `<g class="dfo-owl-badge" transform="translate(${x + 3},${y + 3})">` +
        '<title>Guide owl perches in this cell\'s canopy</title>' +
        '<rect class="dfo-owl-bg" x="0" y="0" width="14" height="14" rx="3"/>' +
        '<path class="dfo-owl-icon" d="M4 4.5L3 2.5l2.2 1h3.6L11 2.5l-1 2v5c0 1.4-1.3 2.2-3 2.2s-3-.8-3-2.2z"/>' +
        '<circle class="dfo-owl-eye" cx="5.5" cy="6.2" r="0.8"/>' +
        '<circle class="dfo-owl-eye" cx="8.5" cy="6.2" r="0.8"/>' +
        '<path class="dfo-owl-icon" d="M6.4 7.7L7 8.5l.6-.8"/>' +
        '</g>'
    );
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
        error: '',
        noRom: false,
        pictures: new Map<number, Picture>(),
        variations: {} as Record<number, TemplateVariation[]>,
        keep: [] as number[],
        vanilla: undefined as MazeView | undefined,
        mazes: {} as Partial<Record<Level, MazeView>>,
        algo: 'vanilla' as Algo,
        level: 'medium' as Level,
        routeOverlay: 'shortest' as RouteOverlay,
        inspectorTab: 'settings' as InspectorTab,
        selectedTemplate: null as number | null,
        hover: -1,
        pending: false,
        play: '',
        playWarn: false,
        infoOpen: false,
    };

    const $ = (id: string) => document.getElementById(id)!;
    const seedInput = () => $('dfo-seed') as HTMLInputElement;
    const shiftSelect = () => $('dfo-shift') as HTMLSelectElement;
    const owlSelect = () => $('dfo-owls') as HTMLSelectElement;
    const loopsCheck = () => $('dfo-loops') as HTMLInputElement;
    const invincibleCheck = () => $('dfo-invincible') as HTMLInputElement;

    const current = (): MazeView | undefined => (st.algo === 'vanilla' ? st.vanilla : st.mazes[st.level]);
    const inGame = (): boolean => st.algo === 'binary' || st.algo === 'growing' || st.algo === 'wandering';
    const twisty = (): boolean => st.algo === 'growing';
    const shiftMode = (): ShiftMode => (inGame() ? (shiftSelect().value as ShiftMode) : 'off');
    const owlMode = (): OwlMode => (st.algo === 'vanilla' ? 'all' : (owlSelect().value as OwlMode));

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

    function gridSvg(m: MazeView): string {
        const cells = new Map(m.cells);
        const xs = m.cells.map(([c]) => place(c)[0]), ys = m.cells.map(([c]) => place(c)[1]);
        const pad = 1.2, W = (Math.max(...xs) + 1 + 2 * pad) * CELL, H = (Math.max(...ys) + 1 + 2 * pad) * CELL;
        const at = (cell: number): [number, number] => { const [x, y] = place(cell); return [(x + pad) * CELL, (y + pad) * CELL]; };
        const out: string[] = [`<svg class="dfo-grid" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`];
        const kept = new Set(m.extrasKept), changed = new Set(m.changed);
        const owls = new Set(m.owls);

        for (const [c, t] of cells) {
            const [x, y] = at(c), p = st.pictures.get(t);
            const cls = ['dfo-cell'];
            if (changed.has(c) && st.algo !== 'vanilla') cls.push('dfo-changed');
            if (st.selectedTemplate === t) cls.push('is-linked');
            out.push(`<g class="${cls.join(' ')}" data-dfo-cell="${c}" data-dfo-cell-tpl="${t}">`);
            if (p) out.push(`<image href="${p.uri}" x="${x}" y="${y}" width="${CELL}" height="${CELL}" preserveAspectRatio="none"/>`);
            out.push(`<rect class="dfo-frame" x="${x + 0.5}" y="${y + 0.5}" width="${CELL - 1}" height="${CELL - 1}"/>`);
            if (kept.has(c)) out.push(`<circle class="dfo-extra" cx="${x + CELL - 7}" cy="${y + 7}" r="4"><title>Sniff spot, sign, or NPC kept</title></circle>`);
            out.push('</g>');
        }

        if (st.routeOverlay === 'all' && m.altRoutes) {
            for (const r of m.altRoutes) {
                if (r.length < 2) continue;
                const pts = r.map((c) => at(c).map((v) => v + CELL / 2).join(',')).join(' ');
                out.push(`<polyline class="dfo-route-alt" points="${pts}"/>`);
            }
        }
        if (st.routeOverlay !== 'off') {
            for (const r of m.routes) {
                if (r.length < 2) continue;
                const pts = r.map((c) => at(c).map((v) => v + CELL / 2).join(',')).join(' ');
                out.push(`<polyline class="dfo-route" points="${pts}"/>`);
            }
        }

        for (const c of owls) {
            if (!cells.has(c)) continue;
            const [x, y] = at(c);
            out.push(owlBadgeSvg(x, y));
        }

        for (const e of m.exits) {
            const [x, y] = at(e.cell), cx = x + CELL / 2, cy = y + CELL / 2;
            const [dx, dy] = ({ N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] } as Record<string, number[]>)[e.side];
            const ex = cx + dx * CELL * 0.9, ey = cy + dy * CELL * 0.9;
            out.push(`<line class="dfo-exit" x1="${cx + dx * CELL / 2}" y1="${cy + dy * CELL / 2}" x2="${ex}" y2="${ey}"/>`);
            const anchor = dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle';
            out.push(`<text class="dfo-exit-label" x="${ex + dx * 4}" y="${ey + (dy < 0 ? -4 : dy > 0 ? 12 : 4)}" text-anchor="${anchor}">${esc(EXIT_NAMES[e.label] ?? e.label)}</text>`);
        }

        out.push('</svg>');
        return out.join('');
    }

    function hoverHtml(m: MazeView): string {
        if (st.hover < 0) return '<span class="dfo-dim">Hover any cell to inspect its coordinates, template, and open exits.</span>';
        const t = new Map(m.cells).get(st.hover), p = t ? st.pictures.get(t) : undefined;
        const sides = p ? p.sides.split('').map((s) => SIDE_NAMES[s]).join(', ') : '';
        const extra = m.extrasKept.includes(st.hover)
            ? ' · keeps sniff spot / sign / NPC'
            : m.extrasLost.includes(st.hover)
                ? ' · extra disabled (template changed)'
                : '';
        return `Cell <span class="dfo-mono">${st.hover}</span> (row ${Math.floor(st.hover / 10)}, col ${st.hover % 10}) · template <span class="dfo-mono">${t}</span> (area ${p?.area}) · open ${esc(sides)}${extra}`;
    }

    function midHtml(): string {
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
        return `<div class="dfo-grid-wrap">${gridSvg(m)}</div>`;
    }

    function renderStats(): void {
        const panel = $('dfo-panel-stats');
        const m = current();
        if (!m) {
            panel.innerHTML = `<div class="dfo-note">${st.noRom ? 'Load a ROM to inspect maze stats.' : 'Generating…'}</div>`;
            return;
        }
        const s = m.stats, v = st.vanilla, generated = st.algo !== 'vanilla';
        const met = m.metrics;
        const kv = (k: string, val: string) => `<span class="dfo-kv-k">${k}</span><span class="dfo-kv-v">${val}</span>`;
        const routeTxt = (i: number): string => {
            const n = s.route[i];
            if (n === undefined) return '–';
            return `${n} steps` + (v && generated && v.stats.route[i] !== undefined ? ` <span class="dfo-dim">(vanilla ${v.stats.route[i]})</span>` : '');
        };
        const longestTxt = met ? met.longestRoute.map((n, i) => `P${i + 1}: ${n}`).join(' / ') : '–';
        const owlPct = m.totalRouteCells ? Math.round((m.owls.length / m.totalRouteCells) * 100) : 0;

        panel.innerHTML =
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
                : '') +
            '<div class="dfo-stat-card">' +
            '<div class="dfo-stat-h">Extras</div>' +
            '<div class="dfo-kv">' +
            (inGame()
                ? kv('Sniff / NPCs', 'Placed as you explore')
                : kv('Kept / Off', `${m.extrasKept.length} kept, ${m.extrasLost.length} off`)) +
            '</div></div>';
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

    function syncControls(): void {
        const isVanilla = st.algo === 'vanilla';
        const isGame = inGame();
        const meta = ALGO_META[st.algo];
        $('dfo-active-title').textContent = meta.title;
        $('dfo-active-sub').textContent = meta.sub;

        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-algo]').forEach((b) => {
            const on = b.dataset.dfoAlgo === st.algo;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-level]').forEach((b) => {
            b.classList.toggle('is-sel', !isVanilla && b.dataset.dfoLevel === st.level);
            b.disabled = isVanilla;
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-route]').forEach((b) => {
            b.classList.toggle('is-sel', b.dataset.dfoRoute === st.routeOverlay);
        });
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-tab]').forEach((b) => {
            const on = b.dataset.dfoTab === st.inspectorTab;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });

        $('dfo-panel-settings').hidden = st.inspectorTab !== 'settings';
        $('dfo-panel-stats').hidden = st.inspectorTab !== 'stats';
        $('dfo-panel-templates').hidden = st.inspectorTab !== 'templates';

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
        const loopsZero = !m || m.stats.loops === 0;
        $('dfo-route-hint').textContent = st.routeOverlay === 'all' && loopsZero
            ? 'No loops in this maze — enable "Add loops" to generate longer alternate routes.'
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

    function render(): void {
        $('dfo-mid').innerHTML = midHtml();
        const m = current();
        $('dfo-hover').innerHTML = m ? hoverHtml(m) : '';
        syncControls();
        if (st.inspectorTab === 'stats') renderStats();
        else if (st.inspectorTab === 'templates') renderTemplates();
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
            '<div class="dfo-popover-h">How room 0x22 stores the maze</div>' +
            '<p>Room 0x22 holds five forest areas in one map. Walking off an edge adds ±1 or ±10 to the cell index and runs the room-change script, which picks one of 14 templates (area + wall object states) and moves the camera and party to that edge without reloading the room.</p>' +
            '<p>In-game algorithms compile Everscript into a 78-byte block in temp RAM; leaving room 0x22 clears temp RAM so the next visit generates a fresh maze.</p>';
        const btn = $('dfo-info-btn');
        const r = btn.getBoundingClientRect();
        popoverEl.hidden = false;
        const w = Math.min(380, window.innerWidth - 24);
        const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
        const top = Math.min(r.bottom + 6, window.innerHeight - 200);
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
        if (st.algo === 'vanilla') { render(); return; }
        st.pending = true;
        st.mazes[st.level] = undefined;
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

    // ── Events ──────────────────────────────────────────────────────────────────────────────────
    pane.addEventListener('click', (ev) => {
        const el = (ev.target as Element).closest<HTMLElement>('[data-dfo-algo],[data-dfo-level],[data-dfo-route],[data-dfo-tab],[data-dfo-tpl],#dfo-random,#dfo-info-btn,#dfo-switch-rom');
        if (!el || (el as HTMLButtonElement).disabled) return;
        if (el.id === 'dfo-switch-rom') { post({ command: 'switchRom' }); return; }
        if (el.id === 'dfo-info-btn') { if (st.infoOpen) closePopover(); else openPopover(); return; }
        if (el.dataset.dfoAlgo) {
            const next = el.dataset.dfoAlgo as Algo;
            if (next === st.algo) return;
            st.algo = next;
            st.play = ''; st.playWarn = false;
            if (st.infoOpen) openPopover();
            forget();
            generate();
        } else if (el.dataset.dfoLevel) {
            st.level = el.dataset.dfoLevel as Level;
            if (st.mazes[st.level]) render(); else generate();
        } else if (el.dataset.dfoRoute) {
            st.routeOverlay = el.dataset.dfoRoute as RouteOverlay;
            render();
        } else if (el.dataset.dfoTab) {
            st.inspectorTab = el.dataset.dfoTab as InspectorTab;
            if (st.inspectorTab === 'templates') requestVariations();
            render();
        } else if (el.dataset.dfoTpl) {
            st.selectedTemplate = Number(el.dataset.dfoTpl);
            render();
        } else if (el.id === 'dfo-random') {
            if (st.algo === 'vanilla') st.algo = 'baked';
            seedInput().value = String(Math.floor(Math.random() * 100000));
            forget();
            generate();
        }
    });

    bindExportButton('dfo-play', (target: ExportTarget) => {
        const m = current();
        if (!m || st.pending || building !== null) return;
        const invincible = invincibleCheck().checked;
        const owls = owlMode();
        if (inGame()) {
            startBuilding(); render();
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
        st.play = 'Building the ROM…'; st.playWarn = false; render();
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
        const id = (ev.target as HTMLElement).id;
        if (id === 'dfo-invincible') { syncControls(); return; }
        if (id === 'dfo-seed' || id === 'dfo-loops' || id === 'dfo-shift' || id === 'dfo-owls') {
            forget();
            if (st.algo !== 'vanilla') generate(); else syncControls();
        }
    });

    pane.addEventListener('keydown', (ev) => {
        if ((ev.target as HTMLElement).id === 'dfo-seed' && ev.key === 'Enter') {
            ev.preventDefault();
            forget();
            if (st.algo !== 'vanilla') generate();
        }
    });

    pane.addEventListener('mouseover', (ev) => {
        const g = (ev.target as Element).closest<SVGGElement>('[data-dfo-cell]');
        const c = g ? Number(g.getAttribute('data-dfo-cell')) : -1;
        if (c === st.hover) return;
        st.hover = c;
        const m = current(), box = document.getElementById('dfo-hover');
        if (m && box) box.innerHTML = hoverHtml(m);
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
        if (ev.key === 'Escape' && st.infoOpen) closePopover();
    });

    window.addEventListener('message', (ev) => {
        const msg = ev.data || {};
        if (msg.command === 'forestIndex') {
            if (msg.noRom) { st.noRom = true; st.error = msg.error || ''; render(); return; }
            if (msg.error) { st.noRom = false; st.error = msg.error; render(); return; }
            st.noRom = false; st.error = '';
            st.pictures = new Map((msg.templates as Picture[]).map((p) => [p.id, p]));
            st.keep = msg.keep;
            st.vanilla = msg.vanilla;
            render();
        } else if (msg.command === 'forestVariationsData') {
            if (!msg.error && msg.variations) {
                st.variations = msg.variations;
                if (st.inspectorTab === 'templates') renderTemplates();
            }
        } else if (msg.command === 'forestMaze') {
            if (!msg.error && (st.algo === 'vanilla' || msg.algo !== st.algo)) return;
            st.pending = false;
            if (msg.error) { st.play = esc(msg.error); st.playWarn = true; render(); return; }
            st.mazes[msg.difficulty as Level] = msg.maze;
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
            render();
        }
    });

    // Load when the tab is activated (click or keyboard via UiTabStrip `ui:tabchange`).
    const strip = document.getElementById('radar-tabs');
    if (strip) {
        strip.addEventListener('ui:tabchange', (ev) => {
            const detail = (ev as CustomEvent<{ id?: string }>).detail;
            if (detail?.id === 'forest') request();
            else closePopover();
        });
    }
    const tabButton = document.querySelector<HTMLElement>('.ui-tab[data-tab="forest"], .tab[data-tab="forest"]');
    if (tabButton) tabButton.addEventListener('click', request);
    syncControls();
    if (activeTab === 'forest') request();
}

export { setupDarkForestTab };
