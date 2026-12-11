// Ownership: the World tab's door randomizer bar — Vanilla / Chaos, seed, Generate, the Export button
// (Play, IPS patch, ROM: core/webview/ui/export-button.dom.ts) — and what a
// seed shows: the graph as the seed wires it (edge colour = whether the door walk proves the connection),
// the connection panel (where it led, where it leads now, the workarounds the run added, the proof) and
// the seed overview. State owned: `sd` (mode, the host's SeedView, play/generate status). The host runs
// the randomizer (host.ts `worldSeedGenerate`, `worldSeedPlay`; src/games/evermore/door-randomizer).

import type { ConnectionProof, SeedConnection, SeedEdge, SeedMode, SeedView } from '../../door-randomizer/seed-types';
import type { WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { RANDOMISABLE_POOLS, randoExclusions } from './world-layout.dom';
import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';

type RandoMode = 'vanilla' | 'chaos';

const sd = { mode: 'vanilla' as RandoMode, view: null as SeedView | null, pending: false, note: '' };

export const seedActive = (): boolean => sd.mode === 'chaos' && sd.view !== null;
/** The graph to show while a seed is shown, else null (the vanilla graph applies). */
export const seedGraph = (): WorldGraph | null => (seedActive() ? sd.view!.graph : null);

export const PROOF_STYLE: Record<ConnectionProof, { color: string; label: string; short: string; dash?: string }> = {
    proven: { color: '#3fb950', label: 'Proven: walked, and the arrival worked after every departure class with exactly these workarounds', short: 'Proven' },
    untested: { color: '#eab308', label: 'Workarounds added, not walked as they are yet', short: 'Untested' },
    failed: { color: '#f85149', label: 'The walk saw it fail', short: 'Failed' },
    unmeasured: { color: '#4fc1ff', label: 'Not walked (the exit is not reached on a fresh save, or not the US ROM)', short: 'Not walked', dash: '2 3' },
    vanilla: { color: '#a371f7', label: 'Kept vanilla', short: 'Vanilla', dash: '6 2' },
};
const MODE_TEXT: Record<SeedMode, string> = {
    two_way: '2-way', one_way: 'one-way', follower: 'follows another trigger', vanilla: 'kept vanilla', excluded: 'kept vanilla by choice',
};
const NOT_SHUFFLED = { color: '#6e7681', label: 'Not shuffled: not a door the randomizer extracts', dash: '2 4' };

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const roomOf = (g: WorldGraph, id: number): WorldNode | undefined => (g.rooms[id]?.mapId === id ? g.rooms[id] : g.rooms.find((r) => r.mapId === id));
const roomText = (g: WorldGraph, id: number): string => { const r = roomOf(g, id); return `${r?.hex ?? '0x' + id.toString(16)} ${r?.shortName ?? ''}`.trim(); };
const conn = (e: WorldEdge | undefined): SeedConnection | undefined => (e as SeedEdge | undefined)?.rando;

/** Door Rando toggles: doors kept vanilla by choice (door-exclusions.ts), on by default like the randomizer; a shown seed is generated again when one changes. */
export function exclusionChipsHtml(g: WorldGraph): string {
    const count = (kind: string) => g.edges.filter((e) => RANDOMISABLE_POOLS.has(e.shufflePool) && e.randoExclusions?.some((x) => x.kind === kind)).length;
    const chip = (key: 'dogOnly' | 'bossRooms', kind: string, label: string, title: string) => {
        const on = randoExclusions[key];
        return `<button type="button" class="wld-fmenu-item wld-cat wld-cat-excl${on ? ' on wld-cat-on' : ''}" data-wld-exclude="${key}" aria-pressed="${on}" title="${esc(title)}">` +
            `<span class="wld-dot"></span><span>${esc(label)}</span><span class="wld-fmenu-cnt">${count(kind)}</span></button>`;
    };
    return chip('dogOnly', 'dog_only', 'Exclude Dog-only', 'Keep doors only the Dog can take (vents, Dog mazes) and their way back vanilla. Randomizer: --shuffle-dog-doors turns this off') +
        chip('bossRooms', 'boss_room', 'Exclude boss rooms', 'Keep the doors into and out of boss rooms vanilla. Randomizer: --shuffle-boss-rooms turns this off');
}

/** Edge colour while a seed is shown. */
export function seedEdgeStyle(e: WorldEdge): { color: string; label: string; dash?: string } {
    const c = conn(e);
    if (!c) return NOT_SHUFFLED;
    const st = PROOF_STYLE[c.proof];
    return { color: st.color, dash: st.dash, label: `${MODE_TEXT[c.mode]} · ${st.short}` };
}

export function seedHud(): string {
    if (!seedActive()) return '';
    return `Seed ${sd.view!.seed} · Green=proven · Yellow=workarounds not walked · Red=failed · Blue=not walked · Purple=kept vanilla · Grey=not shuffled · `;
}

function proofPill(p: ConnectionProof): string {
    const st = PROOF_STYLE[p];
    return `<span class="wld-gate wld-dbg-pill wld-proof-${p}" title="${esc(st.label)}">${esc(st.short)}</span>`;
}

const list = (items: readonly string[], empty: string): string =>
    items.length ? `<div class="wld-seed-code">${items.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : `<span class="wld-dim">${esc(empty)}</span>`;

/** The selected edge's connection in this seed (shown above the edge inspector). */
export function seedEdgeHtml(g: WorldGraph, edgeId: number): string {
    if (!seedActive()) return '';
    const e = g.edges[edgeId], c = conn(e);
    if (!e || !c) return `<div class="wld-card"><div class="wld-sec-h wld-mt-0">Seed ${sd.view!.seed}</div><div class="wld-sub">${esc(NOT_SHUFFLED.label)}: it leads where it did.</div></div>`;
    const moved = c.to.map !== c.vanillaTo.map || c.to.tileX !== c.vanillaTo.tileX || c.to.tileY !== c.vanillaTo.tileY;
    const back = c.returnEdgeId !== null ? ` · back through <a class="wld-seed-link" data-wld-edge="${c.returnEdgeId}">#${c.returnEdgeId}</a>` : '';
    return `<div class="wld-card">` +
        `<div class="wld-sec-h wld-mt-0">Seed ${sd.view!.seed} · connection #${c.exitEdgeId} ${proofPill(c.proof)}</div>` +
        `<div class="wld-kv">` +
        `<span>Mode</span><span>${esc(MODE_TEXT[c.mode])}${back}</span>` +
        `<span>From</span><span>${esc(roomText(g, c.fromMap))}</span>` +
        `<span>Vanilla</span><span>${esc(roomText(g, c.vanillaTo.map))} (${c.vanillaTo.tileX}, ${c.vanillaTo.tileY})</span>` +
        `<span>Now</span><span>${moved ? '<b>' : ''}${esc(roomText(g, c.to.map))} (${c.to.tileX}, ${c.to.tileY})${moved ? '</b>' : ''}` +
        (c.arrivalEdgeId !== c.exitEdgeId ? ` <span class="wld-dim">— the arrival of <a class="wld-seed-link" data-wld-edge="${c.arrivalEdgeId}">#${c.arrivalEdgeId}</a></span>` : '') + `</span>` +
        `<span>Proof</span><span>${c.why.map((w) => `<div>${esc(w)}</div>`).join('')}</span>` +
        `<span>Workarounds</span><span>${c.fix.length ? c.fix.map((w) => `<div>${esc(w)}</div>`).join('') + list(c.fixOps, '') : '<span class="wld-dim">none: the arrival works as it is</span>'}</span>` +
        `<span>Hygiene</span><span>${list(c.hygiene, 'none')}</span>` +
        `</div></div>`;
}

/** The seed overview (nothing selected): counts, then every connection that is not proven, worst first. */
export function seedOverviewHtml(g: WorldGraph): string {
    if (!seedActive()) return '';
    const v = sd.view!;
    const p = v.proofs, m = v.modes;
    const row = (c: SeedConnection) => `<div class="wld-erow" data-wld-edge="${c.exitEdgeId}" title="${esc(c.why.join(' · '))}">` +
        `${proofPill(c.proof)} <b>#${c.exitEdgeId}</b> ${esc(roomText(g, c.fromMap))} → ${esc(roomText(g, c.to.map))}` +
        (c.fix.length ? ` <span class="wld-dim">· ${esc(c.fix.join('; '))}</span>` : '') + `</div>`;
    const group = (proof: ConnectionProof, title: string, open: boolean) => {
        const cs = v.connections.filter((c) => c.proof === proof);
        return cs.length ? `<details class="wld-details wld-seed-group"${open ? ' open' : ''}><summary>${title} (${cs.length})</summary><div class="wld-details-body">${cs.map(row).join('')}</div></details>` : '';
    };
    return `<div class="wld-card">` +
        `<div class="wld-sec-h wld-mt-0">Seed ${v.seed} · chaos, pre-defined rules, no logic</div>` +
        `<div class="wld-kv">` +
        `<span>Shuffled</span><span><b>${m.two_way / 2}</b> 2-way pairs · <b>${m.one_way}</b> one-way · ${m.follower} triggers that follow another</span>` +
        `<span>Kept vanilla</span><span>${m.vanilla} by the fix plan (scenes, fights, failed fixes) · ${m.excluded} by choice (Dog-only, boss rooms)</span>` +
        `<span>Proof</span><span>${proofPill('proven')} ${p.proven} · ${proofPill('untested')} ${p.untested} · ${proofPill('failed')} ${p.failed} · ${proofPill('unmeasured')} ${p.unmeasured}</span>` +
        `<span>Workarounds</span><span>${v.fixed} arrivals carry a chaos fix; every shuffled arrival carries the hygiene</span>` +
        `<span>ROM</span><span>${v.extracted} doors extracted · ${v.extensionBytes} bytes in the 4th MB · checksum ${v.checksumValid ? 'valid' : '<span class="wld-bad">invalid</span>'}</span>` +
        `</div></div>` +
        (v.measured ? '' : '<div class="wld-note wld-warn">No door walk for this ROM (the walk ran on the US ROM): nothing is proven.</div>') +
        `<div class="wld-sub">Proven means the door walk drove this exit and walked this arrival with exactly these workarounds after every departure class (<code>npm run door:test-fixes</code>). Click a connection to see it.</div>` +
        group('failed', 'Failed', true) + group('untested', 'Workarounds not walked yet', true) + group('unmeasured', 'Not walked', false) + group('proven', 'Proven', false);
}

/** The bar's buttons and note. */
function syncBar(pane: HTMLElement): void {
    pane.querySelectorAll<HTMLElement>('[data-wld-rando]').forEach((b) => b.classList.toggle('is-sel', b.dataset.wldRando === sd.mode));
    const gen = pane.querySelector<HTMLButtonElement>('#wld-generate');
    if (gen) gen.disabled = sd.pending;
    setExportButtonBusy('wld-play', sd.pending);
    const note = pane.querySelector<HTMLElement>('#wld-seed-note');
    if (note) {
        note.innerHTML = sd.note;
        note.hidden = !sd.note;
    }
}

export interface SeedHooks {
    post(msg: object): void;
    /** Show this graph (a seed's, or null for the vanilla one) and redraw. */
    show(graph: WorldGraph | null): void;
}

/** Wire the bar once; returns the handler for the host's seed answers. */
export function bindSeedBar(pane: HTMLElement, hooks: SeedHooks): (msg: { command?: string; view?: SeedView | null; error?: string; staged?: string; seed?: number; target?: string }) => boolean {
    const seedInput = () => pane.querySelector<HTMLInputElement>('#wld-seed');
    const options = () => ({ dogOnly: randoExclusions.dogOnly, bossRooms: randoExclusions.bossRooms });
    const generate = () => {
        const seed = Number(seedInput()?.value) >>> 0;
        sd.pending = true; sd.note = `Generating seed ${seed}…`; syncBar(pane);
        hooks.post({ command: 'worldSeedGenerate', seed, ...options() });
    };
    const newSeed = () => { const i = seedInput(); if (i) i.value = String(Math.floor(Math.random() * 1e6)); };
    if (!seedInput()?.value) newSeed();

    pane.addEventListener('click', (ev) => {
        const el = (ev.target as Element | null)?.closest<HTMLElement>('[data-wld-rando],#wld-generate');
        if (!el) {
            // The exclusion chips change what the seed shuffles: regenerate the shown seed.
            if ((ev.target as Element | null)?.closest('[data-wld-exclude]') && seedActive() && !sd.pending) setTimeout(generate, 0);
            return;
        }
        if (el.dataset.wldRando) {
            sd.mode = el.dataset.wldRando === 'chaos' ? 'chaos' : 'vanilla';
            if (sd.mode === 'chaos' && !sd.view) generate();
            else { syncBar(pane); hooks.show(seedGraph()); }
        } else if (el.id === 'wld-generate') {
            newSeed(); sd.mode = 'chaos'; generate();
        }
    });
    bindExportButton('wld-play', (target, pick) => {
        if (sd.pending) return;
        const chaos = sd.mode === 'chaos';
        const seed = Number(seedInput()?.value) >>> 0;
        sd.pending = true; sd.note = 'Building the ROM…'; syncBar(pane);
        hooks.post({ command: 'worldSeedPlay', target, start: pick.start, ...pick.extras, chaos, seed, ...options(), name: chaos ? `evermore-doors-chaos-${seed}` : 'evermore-doors' });
    });
    seedInput()?.addEventListener('change', () => { sd.mode = 'chaos'; generate(); });

    return (msg) => {
        if (msg.command === 'worldSeed') {
            sd.pending = false;
            if (msg.error || !msg.view) { sd.note = `<span class="wld-warn">${esc(msg.error ?? 'No seed.')}</span>`; syncBar(pane); return true; }
            sd.view = msg.view;
            const p = msg.view.proofs;
            sd.note = `Seed ${msg.view.seed}: ${p.proven} proven · ${p.untested} untested · ${p.failed} failed`;
            syncBar(pane);
            if (sd.mode === 'chaos') hooks.show(msg.view.graph);
            return true;
        }
        if (msg.command === 'worldSeedPlayed') {
            sd.pending = false;
            const exported = msg.target === 'ips' || msg.target === 'rom';
            sd.note = msg.error ? `<span class="wld-warn">${exported ? 'Export' : 'Play'} failed: ${esc(msg.error)}</span>`
                : `${exportDoneText(exported ? msg.target as 'ips' | 'rom' : 'play')}: ${msg.seed !== undefined ? `seed ${msg.seed}` : 'vanilla doors (every door through the 4th MB)'} · ${esc(msg.staged ?? '')}`;
            syncBar(pane);
            return true;
        }
        return false;
    };
}
