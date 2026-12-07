// The door-walk harness ROM: every extracted exit stops at one probe script, so the host can
// snapshot the game at the exact moment the exit hands over to an arrival, then send that
// snapshot into any arrival it likes.
//
// Layout (all in the 4th MB the extractor already opened):
//   $B2:8000  probe   MARK = $A5A5; wait while ARRIVAL == $FFFF; dispatch on ARRIVAL (MARK = $5A5A on the match)
//   $B3:8000+ arrival scripts: per extracted exit a plain one (its vanilla prep + load_map), a
//             hygiene one (the cross-act hygiene chaos mode prepends) and a fixed one (hygiene plus
//             the chaos fix, door-fixes.ts: exactly what chaos mode builds), plus one raw load_map
//             per room no extracted arrival reaches (used to put the Boy into a source room).

import { createRequire } from 'node:module';
import * as path from 'node:path';
import { arrivalScript, planArrivalFixes, runDoorRandomizer, type ExtractedExit } from './extract.mts';
import { ExtensionAllocator, encodeCallAndEnd, OPCODE_END } from './bytecode.mts';
import { buildCrossActHygiene } from './chaos.mts';
import type { DoorFix, DoorVerdict } from '../../src/games/evermore/script-model/door-contract-types.ts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const vm = require(path.join(ROOT, 'dist/games/evermore/script-vm'));
const hirom = require(path.join(ROOT, 'dist/platform/snes/hirom'));

/** Two words at the end of the save area ($2258..$25FF), kept across load_map; vanilla never writes them (checked by the walk: they read 0 at boot). */
export const SITE_ADDR = 0x25FA;
export const MARK_ADDR = 0x25FC;
export const ARRIVAL_ADDR = 0x25FE;
export const MARK_VALUE = 0xA5A5;
export const ARRIVAL_WAIT = 0xFFFF;
/** The probe writes this to MARK once it has read ARRIVAL (the host then resets both words). */
export const DISPATCHED_VALUE = 0x5A5A;
export const PROBE_BUS = 0xB28000;
const ARRIVAL_FILE_START = 0x338000;

/** Room 0x25 (Fire Eyes' village) step-on #10 at (37, 91): the hub the walk starts from. */
export const HUB = { room: 0x25, x: 37, y: 91 } as const;
const HUB_SITE = 0x94be99;

export type ArrivalKind = 'plain' | 'hygiene' | 'fixed' | 'music' | 'room_entry';

export interface HarnessArrival {
    index: number;
    kind: ArrivalKind;
    /** The extracted exit whose arrival this is (plain / hygiene), or null for a room entry. */
    edgeId: number | null;
    targetMap: number;
    tileX: number;
    tileY: number;
    busAddr: number;
}

export interface Harness {
    image: Uint8Array;
    rando: ReturnType<typeof runDoorRandomizer>;
    extracted: ExtractedExit[];
    arrivals: HarnessArrival[];
    /** Extracted edge id → index of its plain / hygiene arrival. */
    plainOf: Map<number, number>;
    hygieneOf: Map<number, number>;
    /** Extracted edge id → index of its fixed arrival (the hygiene one when it has no fix; none when kept vanilla). */
    fixedOf: Map<number, number>;
    /** Extracted edge id → its chaos arrival keeping the song (door-music.ts `continue`), for the edges asked for. */
    musicOf: Map<number, number>;
    /** The chaos fix per extracted edge that has one, and the edges kept vanilla. */
    fixes: Map<number, DoorFix>;
    locked: Set<number>;
    /** The door walk's verdicts the fixes were planned from (US ROM; empty otherwise). */
    verdicts: Map<number, DoorVerdict>;
    /** Room → arrival index used to walk into that room. */
    entryOf: Map<number, number>;
}

const saveOff = (addr: number): number => addr - (vm.SAVE_AREA as number);

/** 0x08 jump_if_true <ARRIVAL op k> r16. */
function arrivalTest(op: 0x22 | 0x23, k: number, rel: number): number[] {
    const off = saveOff(ARRIVAL_ADDR);
    return [0x08, 0x09, off & 0xFF, off >> 8, 0x29, 0x04, k & 0xFF, (k >> 8) & 0xFF, 0x80 | op, rel & 0xFF, (rel >> 8) & 0xFF];
}

function probeBytes(arrivals: readonly HarnessArrival[]): number[] {
    const mark = saveOff(MARK_ADDR);
    const out = [0x17, mark & 0xFF, mark >> 8, MARK_VALUE & 0xFF, MARK_VALUE >> 8];
    // L: yield; if (ARRIVAL == $FFFF) goto L   — the jump is 11 bytes, the yield 1: back 12.
    out.push(0x38, ...arrivalTest(0x22, ARRIVAL_WAIT, -12));
    // Per arrival: if (ARRIVAL != k) skip; MARK = $5A5A; call arrival k; end.
    const dispatched = [0x17, mark & 0xFF, mark >> 8, DISPATCHED_VALUE & 0xFF, DISPATCHED_VALUE >> 8];
    for (const a of arrivals) {
        out.push(...arrivalTest(0x23, a.index, 10), ...dispatched, ...encodeCallAndEnd(a.busAddr));
    }
    out.push(OPCODE_END);
    return out;
}

/** `music`: edges that also get a chaos arrival keeping the song (the music test, walk-doors.mts --own music). */
export function buildHarness(rawRom: Uint8Array, opts: { music?: Iterable<number> } = {}): Harness {
    const musicEdges = new Set(opts.music ?? []);
    const rando = runDoorRandomizer(rawRom, { chaos: false, crossActFix: false, pseudoRooms: false });
    const image = Uint8Array.from(rando.image);
    if (rando.extensionEndOffset > 0x328000) throw new Error('extractor output reaches the probe bank $B2');
    const graph = rando.graph;
    const alloc = new ExtensionAllocator(ARRIVAL_FILE_START);
    const arrivals: HarnessArrival[] = [];
    const plainOf = new Map<number, number>();
    const hygieneOf = new Map<number, number>();
    const fixedOf = new Map<number, number>();
    const musicOf = new Map<number, number>();
    const { fixes, locked, verdicts } = planArrivalFixes(rando.base, graph, rando.extracted);
    const lockedSet = new Set(locked);
    const entryOf = new Map<number, number>();
    const add = (kind: ArrivalKind, edgeId: number | null, targetMap: number, tileX: number, tileY: number, bytes: number[]): number => {
        const { fileOffset, busAddr } = alloc.allocate(bytes);
        image.set(bytes, fileOffset);
        arrivals.push({ index: arrivals.length, kind, edgeId, targetMap, tileX, tileY, busAddr });
        return arrivals.length - 1;
    };
    for (const ex of rando.extracted) {
        const body = [...ex.prepBytes, ...ex.loadMapBytes, OPCODE_END];
        plainOf.set(ex.edgeId, add('plain', ex.edgeId, ex.targetMap, ex.tileX, ex.tileY, body));
        const hyg = buildCrossActHygiene(graph.rooms[ex.targetMap], ex.existingWrites, ex.enterDirection);
        hygieneOf.set(ex.edgeId, add('hygiene', ex.edgeId, ex.targetMap, ex.tileX, ex.tileY, [...hyg, ...body]));
        const fix = fixes.get(ex.edgeId);
        if (fix) {
            const a = arrivalScript(ex, graph.rooms[ex.targetMap], { hygiene: true, fix });
            fixedOf.set(ex.edgeId, add('fixed', ex.edgeId, ex.targetMap, a.tileX, a.tileY, a.bytes));
        } else if (!lockedSet.has(ex.edgeId)) fixedOf.set(ex.edgeId, hygieneOf.get(ex.edgeId)!);
        if (musicEdges.has(ex.edgeId)) {
            const a = arrivalScript(ex, graph.rooms[ex.targetMap], { hygiene: true, fix: fix ?? null, music: 'continue' });
            musicOf.set(ex.edgeId, add('music', ex.edgeId, ex.targetMap, a.tileX, a.tileY, a.bytes));
        }
        // Prefer a coupled door's arrival to walk into a room: it lands in front of a doorway.
        const cur = entryOf.get(ex.targetMap);
        if (cur === undefined || (ex.shufflePool === 'coupled_door' && graph.edges[arrivals[cur].edgeId!].shufflePool !== 'coupled_door')) {
            entryOf.set(ex.targetMap, plainOf.get(ex.edgeId)!);
        }
    }
    // Rooms no extracted arrival reaches: a raw load_map at the first trigger-sourced landing.
    for (const room of graph.rooms) {
        if (entryOf.has(room.mapId)) continue;
        const e = graph.edges.find((x) => x.targetMap === room.mapId && x.sourceKind !== 'enter' && x.tileX < 250 && x.tileY < 250)
            ?? graph.edges.find((x) => x.targetMap === room.mapId && x.tileX < 250 && x.tileY < 250);
        if (!e) continue;
        const lm = [0x22, e.tileX, e.tileY, room.mapId & 0xFF, room.mapId >> 8, OPCODE_END];
        entryOf.set(room.mapId, add('room_entry', null, room.mapId, e.tileX, e.tileY, lm));
    }
    const probe = probeBytes(arrivals);
    if (probe.length > 0x8000) throw new Error(`probe is ${probe.length} bytes, more than a bank half`);
    image.set(probe, hirom.hiromFileOffset(PROBE_BUS, image.length) as number);
    // Every extracted call site now calls a stub that writes SITE = edge id, then the probe.
    const callProbe = encodeCallAndEnd(PROBE_BUS);
    const site = saveOff(SITE_ADDR);
    for (const ex of rando.extracted) {
        const stub = [0x17, site & 0xFF, site >> 8, ex.edgeId & 0xFF, ex.edgeId >> 8, ...callProbe];
        const { fileOffset, busAddr } = alloc.allocate(stub);
        image.set(stub, fileOffset);
        const callStub = encodeCallAndEnd(busAddr);
        for (const s of ex.callSites) image.set(callStub, hirom.hiromFileOffset(s.changeMapAt, image.length) as number);
    }
    // The walk enters rooms through the hub door (0x25 step-on #10, its load_map at $94:BE99).
    if (!rando.extracted.some((ex) => ex.callSites.some((c) => c.changeMapAt === HUB_SITE))) throw new Error('the hub door is not an extracted exit');
    // Boot straight into the hub: the intro hook becomes load_map(hub).
    image.set([0x22, HUB.x, HUB.y, HUB.room, 0x00], hirom.hiromFileOffset(0x92e0ca, image.length) as number);
    return { image, rando, extracted: rando.extracted, arrivals, plainOf, hygieneOf, fixedOf, musicOf, fixes, locked: lockedSet, verdicts, entryOf };
}
