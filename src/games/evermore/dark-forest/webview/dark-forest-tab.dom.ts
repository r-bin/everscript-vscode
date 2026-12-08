// Ownership: the Dark Forest tab's page — the maze (`forestIndex`, `forestMaze`, host.ts) drawn as a
// grid of its template pictures (or as box-drawing characters), the two routes through it, the
// algorithm / difficulty / settings / seed bar and the Export button (Play, IPS, ROM: core/webview/ui/export-button.dom.ts). State owned: `st` (pictures, the vanilla maze,
// mazes by difficulty for the algorithm shown, algorithm, difficulty, view, hovered cell, play status).
// Bundled by tools/bundle-pages.mts as dist/webview/dark-forest-tab.js (global DarkForestTab); the
// radar page calls DarkForestTab.setupDarkForestTab(post, activeTab) inside its own script.

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import type { ExportTarget } from '../../../../core/webview/ui/export-button.dom';

interface Picture { id: number; area: number; sides: string; uri: string; width: number; height: number }
interface Exit { cell: number; side: string; to: number; label: string }
interface MazeView {
    label: string; seed: number | null; cells: [number, number][]; exits: Exit[]; ascii: string; routes: number[][]; changed: number[];
    /** Cells the owl shows in: vanilla's own, or a generated maze's route cells (with Owls on). */
    owls: number[];
    extrasKept: number[]; extrasLost: number[];
    stats: { cells: number; links: number; loops: number; deadEnds: number; junctions: number; route: number[]; reachable: boolean };
}
type Level = 'easy' | 'medium' | 'hard' | 'insane';
const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'insane'];
/**
 * The algorithm: vanilla's maze, or one made by Growing Tree (ROM) (searched here, baked into the ROM), or
 * by the game on every visit: Binary Tree (one fast pass), Growing Tree (the way first, twisty) or
 * Wandering (blocks and a coarse route, each block a random tree). Origin Shift, a setting of the last
 * three, shifts the forest as you walk.
 */
type Algo = 'vanilla' | 'baked' | 'binary' | 'growing' | 'wandering';
/** The host's name for each algorithm's source (host.ts `mode`; Growing Tree is mode 'game' with twisty). */
const MODE: Record<Exclude<Algo, 'vanilla'>, 'rom' | 'game' | 'wander'> = { baked: 'rom', binary: 'game', growing: 'game', wandering: 'wander' };
const ALGO_NAMES: Record<Algo, string> = { vanilla: 'Vanilla', baked: 'Growing Tree (ROM)', binary: 'Binary Tree', growing: 'Growing Tree', wandering: 'Wandering' };

const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
/** Cell size in the grid (px) and where each part of the forest is drawn, in cells. */
const CELL = 46;
/** The second part (cells 150+) is drawn to the right of the first, six rows up (vanilla's bridge row level with its Doubles exit row). */
const place = (cell: number): [number, number] => {
    const r = Math.floor(cell / 10), c = cell % 10;
    return r >= 14 ? [c + 14, r - 6] : [c, r];
};
const EXIT_NAMES: Record<string, string> = { entrance: 'Start · room 0x21', doubles: 'Doubles · 0x1F', bridge: 'Bridge · 0x1F', boss: 'Timberdrake · 0x20' };
const SIDE_NAMES: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };

function setupDarkForestTab(post: (msg: object) => void, activeTab: string): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const found = document.querySelector<HTMLElement>('.dfo-pane');
    if (!found || !found.dataset || found.dataset.dfoBound) return;
    const pane: HTMLElement = found;
    pane.dataset.dfoBound = '1';
    const st = {
        requested: false, error: '', pictures: new Map<number, Picture>(), keep: [] as number[],
        vanilla: undefined as MazeView | undefined, mazes: {} as Partial<Record<Level, MazeView>>,
        algo: 'vanilla' as Algo, level: 'medium' as Level, view: 'tiles' as 'tiles' | 'ascii',
        hover: -1, pending: false, play: '' as string,
    };
    const $ = (id: string) => document.getElementById(id)!;
    const seedInput = () => $('dfo-seed') as HTMLInputElement;
    const current = (): MazeView | undefined => (st.algo === 'vanilla' ? st.vanilla : st.mazes[st.level]);
    /** Made by the game on every visit (Binary Tree, Growing Tree, Wandering), not written into the ROM. */
    const inGame = (): boolean => st.algo === 'binary' || st.algo === 'growing' || st.algo === 'wandering';

    function request(): void {
        if (st.requested) return;
        st.requested = true;
        seedInput().value = String(Math.floor(Math.random() * 100000));
        post({ command: 'forestInit' });
    }

    function gridSvg(m: MazeView): string {
        const cells = new Map(m.cells);
        const route = (document.getElementById('dfo-route') as HTMLInputElement | null)?.checked !== false;
        const xs = m.cells.map(([c]) => place(c)[0]), ys = m.cells.map(([c]) => place(c)[1]);
        const pad = 1.2, W = (Math.max(...xs) + 1 + 2 * pad) * CELL, H = (Math.max(...ys) + 1 + 2 * pad) * CELL;
        const at = (cell: number): [number, number] => { const [x, y] = place(cell); return [(x + pad) * CELL, (y + pad) * CELL]; };
        const out: string[] = [`<svg class="dfo-grid" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`];
        const kept = new Set(m.extrasKept), changed = new Set(m.changed);
        const owlsOn = st.algo === 'vanilla' || (document.getElementById('dfo-owls') as HTMLInputElement | null)?.checked !== false;
        const owls = new Set(owlsOn ? m.owls : []);
        for (const [c, t] of cells) {
            const [x, y] = at(c), p = st.pictures.get(t);
            out.push(`<g class="dfo-cell${changed.has(c) && st.algo !== 'vanilla' ? ' dfo-changed' : ''}" data-dfo-cell="${c}">`);
            if (p) out.push(`<image href="${p.uri}" x="${x}" y="${y}" width="${CELL}" height="${CELL}" preserveAspectRatio="none"/>`);
            out.push(`<rect class="dfo-frame" x="${x + 0.5}" y="${y + 0.5}" width="${CELL - 1}" height="${CELL - 1}"/>`);
            if (kept.has(c)) out.push(`<circle class="dfo-extra" cx="${x + CELL - 7}" cy="${y + 7}" r="4"><title>Sniff spot, sign or NPC kept</title></circle>`);
            out.push('</g>');
        }
        if (route) for (const r of m.routes) {
            if (r.length < 2) continue;
            const pts = r.map((c) => at(c).map((v) => v + CELL / 2).join(',')).join(' ');
            out.push(`<polyline class="dfo-route" points="${pts}"/>`);
        }
        // The owls in front of the route: the hint the game gives on the way.
        for (const c of owls) {
            if (!cells.has(c)) continue;
            const [x, y] = at(c);
            out.push(`<text class="dfo-owl" x="${x + 3}" y="${y + 15}"><title>The owl perches in this cell's canopy</title>🦉</text>`);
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

    function midHtml(): string {
        if (st.error) return `<div class="scr-empty scr-warn">${esc(st.error)}</div>`;
        const m = current();
        if (!m) return `<div class="scr-empty">${st.pending ? 'Generating…' : 'Reading the forest from the ROM…'}</div>`;
        if (st.view === 'ascii') return `<pre class="dfo-ascii">${esc(m.ascii)}</pre>`;
        return `<div class="dfo-grid-wrap">${gridSvg(m)}</div><div class="dfo-hover" id="dfo-hover">${hoverHtml(m)}</div>`;
    }

    function hoverHtml(m: MazeView): string {
        if (st.hover < 0) return '<span class="scr-dim">Hover a cell: its number (<code>temp[1]</code>), template (<code>temp[5]</code>) and ways out.</span>';
        const t = new Map(m.cells).get(st.hover), p = t ? st.pictures.get(t) : undefined;
        const sides = p ? p.sides.split('').map((s) => SIDE_NAMES[s]).join(', ') : '';
        const extra = m.extrasKept.includes(st.hover) ? ' · keeps its sniff spot / sign / NPC' : m.extrasLost.includes(st.hover) ? ' · its sniff spot / sign / NPC is off (template changed)' : '';
        return `Cell <b>${st.hover}</b> (row ${Math.floor(st.hover / 10)}, column ${st.hover % 10}) · template <b>${t}</b> (area ${p?.area}) · open ${esc(sides)}${extra}`;
    }

    function sideHtml(): string {
        const m = current();
        if (!m) return '';
        const s = m.stats, v = st.vanilla, generated = st.algo !== 'vanilla';
        const row = (k: string, val: string) => `<span>${k}</span><span>${val}</span>`;
        const routes = s.route.map((n, i) => `${n} steps${v && generated ? ` <span class="scr-dim">(vanilla ${v.stats.route[i]})</span>` : ''}`);
        const out: string[] = [];
        out.push(`<div class="scr-h">${esc(m.label)}${m.seed !== null ? ` <span class="scr-dim">seed ${m.seed}</span>` : ''}</div>`);
        out.push('<div class="dfo-stats">' +
            row('Cells', String(s.cells)) + row('Route 1', routes[0] ?? '–') + row('Route 2', routes[1] ?? '–') +
            row('Loops', String(s.loops)) + row('Dead ends', String(s.deadEnds)) + row('Junctions', String(s.junctions)) +
            (inGame() ? row('Extras', 'placed as you explore') : '') +
            (st.algo === 'baked' ? row('Changed', `${m.changed.length} of ${s.cells} cells`) + row('Extras', `${m.extrasKept.length} kept, ${m.extrasLost.length} off`) : '') +
            '</div>');
        if (st.play) out.push(`<div class="scr-note" id="dfo-play-note">${st.play}</div>`);
        if (inGame()) out.push('<div class="scr-note">One forest the game could make (this seed). Play writes no maze: on every visit the enter script ' +
            'generates one into the temp area (2 bits a cell' + (st.algo === 'wandering'
                ? '; the part cut into blocks of 2-3 cells, a coarse route over them picked from a table the tab writes, the blocks off it dead ends, each block a random tree (hunt and kill) rooted at its door'
                : st.algo === 'growing' ? '; the way first, more turns and junctions the harder, in the background, the cells near you first' : '; one fast pass toward a corner') +
            ') from the frame counter' + (!shifting() ? ''
                : st.algo === 'wandering' ? ', and with Origin Shift every room change shifts it inside the blocks (the way keeps its shape), never the cell you walk into'
                : ', and with Origin Shift every room change shifts it, never the cell you walk into') +
            '. Leaving the room clears it. See <code>docs/scripts/dark-forest.md</code> §6.</div>');
        out.push('<div class="scr-side-h dfo-h">Templates</div><div class="dfo-legend">' +
            [...st.pictures.values()].map((p) => `<div class="dfo-tpl" title="Template ${p.id}, area ${p.area}"><img src="${p.uri}"><span>${p.id} · ${esc(p.sides)}</span></div>`).join('') + '</div>');
        out.push('<div class="scr-side-h dfo-h">How the game stores it</div><div class="scr-note">' +
            'Room 0x22 is one room with five areas. A cell is <code>row × 10 + column</code> in <code>temp[1]</code>; a step trigger adds ±1 or ±10 and calls the ' +
            'room-change script, whose chain of <code>if temp[1] in {…}</code> picks the template (<code>temp[5]</code>): an area and the objects that close some of its ways. ' +
            'Play writes a new chain into the extension and starts the game in room 0x21. See <code>docs/scripts/dark-forest.md</code>.</div>');
        return out.join('');
    }

    function render(): void {
        $('dfo-mid').innerHTML = midHtml();
        $('dfo-side').innerHTML = sideHtml();
        pane.querySelectorAll<HTMLElement>('[data-dfo-algo]').forEach((b) => b.classList.toggle('scr-on', b.dataset.dfoAlgo === st.algo));
        pane.querySelectorAll<HTMLButtonElement>('[data-dfo-level]').forEach((b) => { b.classList.toggle('scr-on', st.algo !== 'vanilla' && b.dataset.dfoLevel === st.level); b.disabled = st.algo === 'vanilla'; });
        pane.querySelectorAll<HTMLElement>('[data-dfo-view]').forEach((b) => b.classList.toggle('scr-on', b.dataset.dfoView === st.view));
        $('dfo-shift-label').style.display = inGame() ? '' : 'none';
        setExportButtonBusy('dfo-play', !current() || st.pending || building !== null);
    }

    /** Growing Tree is the host's twisty growth; Origin Shift a setting of the algorithms the game runs. */
    const twisty = (): boolean => st.algo === 'growing';
    const shifting = (): boolean => inGame() && ($('dfo-shift') as HTMLInputElement).checked;

    // Compiling takes seconds (Growing Tree ~15 s): show the time it has run, one build at a time.
    let building: { since: number; timer: ReturnType<typeof setInterval> } | null = null;
    const compilingText = (): string => `Compiling the Everscript generator… ${building ? Math.round((Date.now() - building.since) / 1000) : 0} s ` +
        '(Growing Tree ~15 s, the others ~5-7 s; a setting played before starts at once).';
    function startBuilding(): void {
        stopBuilding();
        building = { since: Date.now(), timer: setInterval(() => {
            st.play = compilingText();
            const note = document.getElementById('dfo-play-note');
            if (note) note.textContent = st.play;
        }, 1000) };
        st.play = compilingText();
    }
    function stopBuilding(): void { if (building) clearInterval(building.timer); building = null; }

    /** The shown algorithm's maze at the shown difficulty: one forest of it (this seed). */
    function generate(): void {
        if (st.algo === 'vanilla') { render(); return; }
        st.pending = true; st.mazes[st.level] = undefined;
        render();
        post({ command: 'forestGenerate', difficulty: st.level, seed: Number(seedInput().value) || 0, loops: ($('dfo-loops') as HTMLInputElement).checked, twisty: twisty(), shifting: shifting(), mode: MODE[st.algo], algo: st.algo });
    }
    /** Another algorithm or setting: the mazes shown so far are another kind. */
    const forget = (): void => { for (const k of LEVELS) delete st.mazes[k]; };

    pane.addEventListener('click', (ev) => {
        const el = (ev.target as Element).closest<HTMLElement>('[data-dfo-algo],[data-dfo-level],[data-dfo-view],#dfo-generate');
        if (!el || (el as HTMLButtonElement).disabled) return;
        if (el.dataset.dfoAlgo) {
            if (el.dataset.dfoAlgo === st.algo) return;
            st.algo = el.dataset.dfoAlgo as Algo;
            st.play = '';
            forget();
            generate();
        } else if (el.dataset.dfoLevel) {
            st.level = el.dataset.dfoLevel as Level;
            if (st.mazes[st.level]) render(); else generate();
        } else if (el.dataset.dfoView) { st.view = el.dataset.dfoView as 'tiles' | 'ascii'; render(); }
        else if (el.id === 'dfo-generate') {
            if (st.algo === 'vanilla') st.algo = 'baked';
            seedInput().value = String(Math.floor(Math.random() * 100000));
            forget();
            generate();
        }
    });
    /** Build the shown forest and hand it to `target`: the emulator, an IPS patch or a ROM file. */
    bindExportButton('dfo-play', (target: ExportTarget) => {
        const m = current();
        if (!m || st.pending || building !== null) return;
        const enemies = ($('dfo-enemies') as HTMLInputElement).checked, owls = ($('dfo-owls') as HTMLInputElement).checked;
        if (inGame()) {
            startBuilding(); render();
            post({ command: 'forestPlay', target, mode: MODE[st.algo as Exclude<Algo, 'vanilla'>], difficulty: st.level, loops: ($('dfo-loops') as HTMLInputElement).checked, twisty: twisty(), shifting: shifting(), enemies, owls, name: `dark-forest-${st.algo}${shifting() ? '-shift' : ''}-${st.level}` });
            return;
        }
        st.play = 'Building the ROM…'; render();
        const name = st.algo === 'vanilla' ? 'dark-forest-vanilla' : `dark-forest-baked-${st.level}` + (m.seed !== null ? '-' + m.seed : '');
        post({ command: 'forestPlay', target, cells: m.cells, exits: m.exits, seed: m.seed ?? 0, enemies, owls, name });
    });
    pane.addEventListener('change', (ev) => {
        const id = (ev.target as HTMLElement).id;
        if (id === 'dfo-route' || id === 'dfo-owls') render();
        // Loops and Origin Shift change what is made: drop the mazes made so far, make the shown one again.
        else if (id === 'dfo-loops' || id === 'dfo-shift') { forget(); if (st.algo !== 'vanilla') generate(); }
    });
    pane.addEventListener('mouseover', (ev) => {
        const g = (ev.target as Element).closest<SVGGElement>('[data-dfo-cell]');
        const c = g ? Number(g.getAttribute('data-dfo-cell')) : -1;
        if (c === st.hover) return;
        st.hover = c;
        const m = current(), box = document.getElementById('dfo-hover');
        if (m && box) box.innerHTML = hoverHtml(m);
    });

    window.addEventListener('message', (ev) => {
        const msg = ev.data || {};
        if (msg.command === 'forestIndex') {
            if (msg.error) { st.error = msg.error; render(); return; }
            st.pictures = new Map((msg.templates as Picture[]).map((p) => [p.id, p]));
            st.keep = msg.keep;
            st.vanilla = msg.vanilla;
            render();
        } else if (msg.command === 'forestMaze') {
            if (!msg.error && (st.algo === 'vanilla' || msg.algo !== st.algo)) return; // an answer for an algorithm left meanwhile
            st.pending = false;
            if (msg.error) { st.play = `<span class="scr-warn">${esc(msg.error)}</span>`; render(); return; }
            st.mazes[msg.difficulty as Level] = msg.maze;
            render();
        } else if (msg.command === 'forestPlayed') {
            stopBuilding();
            const done = exportDoneText(msg.target === 'ips' || msg.target === 'rom' ? msg.target : 'play');
            const where = msg.target === 'ips' || msg.target === 'rom' ? ` to <code>${esc(msg.staged)}</code>` : '';
            if (msg.error) st.play = `<span class="scr-warn">${msg.target === 'ips' || msg.target === 'rom' ? 'Export' : 'Play'} failed: ${esc(msg.error)}</span>`;
            else if (msg.dynamic) {
                const d = msg.dynamic;
                st.play = `${done}${where}: ${esc(ALGO_NAMES[st.algo])}, the game makes a new forest on every visit${d.config.shifting ? ', shifting on every step (Origin Shift)' : ''}; ` +
                    `${d.ips.bytes} bytes of Everscript; maze block at $${d.block.at.toString(16).toUpperCase()} (${d.block.bytes} bytes); ` +
                    `${d.hosted.length} sniff spots / NPCs placed as you explore, ${d.signsOff.length} signs off; starts in room 0x21; enemies ${d.enemies ? 'on' : 'off'}.`;
            } else {
                const r = msg.report;
                st.play = `${done}${where}: ${r.changed} cells changed, ${r.codeBytes} bytes of script at $${r.codeAt.toString(16).toUpperCase()}; ` +
                    `starts in room 0x21; enemies ${r.enemies ? 'on' : 'off'}; owl in ${r.owls.length} cells; ${r.extrasOff.length} cells' extras off.`;
            }
            render();
        }
    });

    // Load when the tab is first shown.
    const tabButton = document.querySelector<HTMLElement>('.tab[data-tab="forest"]');
    if (tabButton) tabButton.addEventListener('click', request);
    if (activeTab === 'forest') request();
}

export { setupDarkForestTab };
