// Which pickup each gourd row of an Evermizer spoiler log is.
//
// Measured on the owner's v051 log (2026-12-21): a room's pickups appear in the log as one run, in
// the order of the room's trigger table (docs/door-randomizer/evermizer-logic.md §3.5). So each
// room's pickup list, read from the Evermizer ROM, is searched for in the log, from strict to loose:
//   1. same items, same amounts, same order;
//   2. same items in any order (some rooms list their first triggers in another order);
//   3. a gap of the log covered by the items of one room (a room may hold pickups the log leaves out);
//   4. what is still ambiguous (lone identical pickups) goes to the room nearest its log neighbours.
// Items the decoder has no name for (weapons, rocket parts, the Energy Core) match any row.

import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Check } from './checks.mts';
import type { EvermizerLog, Rect } from './types.mts';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const model = require(join(ROOT, 'dist/games/evermore/script-model'));
const vm = require(join(ROOT, 'dist/games/evermore/script-vm'));

interface Site { room: number; item: string | null; amount: number; at: number; rect: Rect | null }
interface Row { index: number; place: string; drop: string; item: string; amount: number }

/** A comparable item name: letters only, no plural, money as one word. */
const norm = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '').replace(/(e?s)$/, '').replace(/moniez?$/, 'money');

function parseDrop(drop: string): { item: string; amount: number } {
    const m = /^(\d[\d,]*) (.+)$/.exec(drop);
    return m ? { item: norm(m[2]), amount: Number(m[1].replace(/,/g, '')) } : { item: norm(drop), amount: 1 };
}

/** Every gourd/chest pickup of the ROM by room, in trigger-table order, once per driver call. */
function pickups(bytes: Uint8Array): Map<number, Site[]> {
    const out = new Map<number, Site[]>();
    for (let room = 0; room < 0x80; room++) {
        let m;
        try { m = model.buildRoomScriptModel(bytes, room); } catch { continue; }
        // Trigger rectangles count from the room's origin; the collision grid does not.
        const rs = vm.roomScripts(new vm.ScriptRom(bytes), room);
        const local = (t: Rect): Rect => ({ x1: t.x1 - rs.originX, y1: t.y1 - rs.originY, x2: t.x2 - rs.originX, y2: t.y2 - rs.originY });
        const list: Site[] = [];
        const scripts: Array<[{ loot: Array<{ kind: string; itemName: string | null; amount: number; at: number }> }, Rect | null]> =
            [[m.enter, null], ...[...m.stepOn, ...m.bTrigger].map((t: Rect & { loot: never[] }) => [t, local(t)] as [typeof t, Rect])];
        for (const [s, rect] of scripts) {
            for (const l of s.loot) {
                if (l.kind !== 'gourd' || list.some((x) => x.at === l.at)) continue;
                list.push({ room, item: l.itemName ? norm(l.itemName) : null, amount: l.amount, at: l.at, rect });
            }
        }
        if (list.length) out.set(room, list);
    }
    return out;
}

const fits = (s: Site, r: Row, amounts: boolean): boolean => s.item === null || (s.item === r.item && (!amounts || s.amount === r.amount));

/** Rows of a window matched to sites by item (a named site first, else an unnamed one); null when a row finds none. */
function matchWindow(sites: Site[], rows: Row[], amounts: boolean): Site[] | null {
    const free = [...sites];
    const out: Site[] = new Array(rows.length);
    const named = rows.map((r, i) => i).filter((i) => free.some((s) => s.item === rows[i].item));
    const rest = rows.map((r, i) => i).filter((i) => !named.includes(i));
    for (const i of [...named, ...rest]) {
        let j = free.findIndex((s) => s.item !== null && fits(s, rows[i], amounts));
        if (j < 0) j = free.findIndex((s) => s.item === null);
        if (j < 0) return null;
        out[i] = free.splice(j, 1)[0];
    }
    return out;
}

/** Room-to-room hops in the world graph, for the last tie-break. */
function hops(bytes: Uint8Array): (a: number, b: number) => number {
    const g = model.buildWorldGraph(new vm.ScriptRom(bytes));
    const adj = new Map<number, Set<number>>();
    for (const e of g.edges) {
        (adj.get(e.sourceMap) ?? adj.set(e.sourceMap, new Set()).get(e.sourceMap)!).add(e.targetMap);
        (adj.get(e.targetMap) ?? adj.set(e.targetMap, new Set()).get(e.targetMap)!).add(e.sourceMap);
    }
    return (a, b) => {
        const seen = new Map([[a, 0]]);
        for (const q = [a]; q.length;) {
            const x = q.shift()!;
            if (x === b) return seen.get(x)!;
            for (const y of adj.get(x) ?? []) if (!seen.has(y)) { seen.set(y, seen.get(x)! + 1); q.push(y); }
        }
        return 99;
    };
}

export function alignGourds(log: EvermizerLog, evermizerRom: Uint8Array): Check[] {
    const rows: Row[] = (log.tables.gourds ?? []).map((r) => ({ index: r.index, place: r.place, drop: r.values[0] ?? '', ...parseDrop(r.values[0] ?? '') }));
    const rooms = pickups(evermizerRom);
    const taken: Array<{ site: Site; how: string } | null> = rows.map(() => null);
    const placed = new Set<number>();
    const place = (room: number, at: number, sites: Site[], how: string): void => {
        sites.forEach((s, j) => { taken[at + j] = { site: s, how }; });
        placed.add(room);
    };
    const free = (p: number, n: number): boolean => p + n <= rows.length && taken.slice(p, p + n).every((t) => t === null);
    const pass = (how: string, test: (sites: Site[], p: number) => Site[] | null): void => {
        for (let again = true; again;) {
            again = false;
            for (const [room, sites] of rooms) {
                if (placed.has(room)) continue;
                const hits: Array<[number, Site[]]> = [];
                for (let p = 0; p < rows.length; p++) { if (!free(p, sites.length)) continue; const m = test(sites, p); if (m) hits.push([p, m]); }
                if (hits.length === 1) { place(room, hits[0][0], hits[0][1], how); again = true; }
            }
        }
    };
    pass('same items in trigger order', (sites, p) => sites.every((s, j) => fits(s, rows[p + j], true)) ? sites : null);
    pass('same items, other order', (sites, p) => matchWindow(sites, rows.slice(p, p + sites.length), false));
    // 3. Gaps: a run of unplaced rows; a room covers its start or its end, the longest run first,
    //    exact items and amounts before graph distance. Repeat until nothing more fits.
    const gaps = (): Array<[number, number]> => {
        const out: Array<[number, number]> = [];
        for (let i = 0; i < rows.length; i++) if (!taken[i]) { let j = i; while (j + 1 < rows.length && !taken[j + 1]) j++; out.push([i, j - i + 1]); i = j; }
        return out;
    };
    const near = hops(evermizerRom);
    const exact = (m: Site[], p: number): number => m.filter((s, j) => s.item !== null && s.item === rows[p + j].item && s.amount === rows[p + j].amount).length;
    for (let progress = true; progress;) {
        progress = false;
        for (const [start, len] of gaps()) {
            const cands: Array<{ room: number; p: number; n: number; m: Site[]; exact: number; dist: number }> = [];
            for (const [room, sites] of rooms) {
                if (placed.has(room)) continue;
                for (let n = Math.min(sites.length, len); n >= 1; n--) {
                    const hit = [...new Set([start, start + len - n])].map((p) => [p, matchWindow(sites, rows.slice(p, p + n), false)] as const).find(([, m]) => m);
                    if (!hit) continue;
                    const [p, m] = hit;
                    const neighbour = [taken[p - 1]?.site.room, taken[p + n]?.site.room].filter((x): x is number => x !== undefined);
                    cands.push({ room, p, n, m: m!, exact: exact(m!, p), dist: neighbour.reduce((t, r) => t + near(r, room), 0) });
                    break;
                }
            }
            if (!cands.length) continue;
            cands.sort((a, b) => b.n - a.n || b.exact - a.exact || a.dist - b.dist);
            const [best, next] = cands;
            const clear = !next || next.n < best.n || next.exact < best.exact;
            place(best.room, best.p, best.m, clear ? 'a log gap one room covers best' : 'nearest of several rooms to its log neighbours');
            progress = true;
            break;
        }
    }
    return rows.map((r, i) => {
        const t = taken[i];
        return {
            kind: 'gourd' as const, row: r.index, place: r.place, item: r.drop,
            room: t ? t.site.room : null,
            spot: t?.site.rect ? { x: t.site.rect.x1, y: t.site.rect.y1 } : null,
            rect: t?.site.rect ?? null,
            how: t ? t.how : 'no room holds this pickup',
            confidence: t ? (t.how.startsWith('nearest') ? 'picked' as const : 'measured' as const) : 'unplaced' as const,
        };
    });
}
