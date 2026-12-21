// Which Evermizer item can be reached from which entrance of its room, and with what: the room
// matrices of docs/door-randomizer/evermizer-logic.md, for one seed.
//
// Usage: node tools/evermizer-logic/access.mts <spoiler log> <evermizer rom> [--vanilla <rom>] [--out <dir>]
// The log says what each place holds; the Evermizer ROM's scripts, spawns and maps say where; the
// vanilla ROM (default: the ROM library's base ROM) says where each alchemist teaches.
// Writes <out>/<seed>.md and <seed>.json (default out/evermizer-logic/). Neither enters the repo.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeChecks, type Check } from './checks.mts';
import { roomMatrix, type Need, type RoomFacts, type Target } from './flood.mts';
import { formatReport } from './report.mts';
import type { Rect, Spot } from './types.mts';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const vm = require(join(ROOT, 'dist/games/evermore/script-vm'));
const model = require(join(ROOT, 'dist/games/evermore/script-model'));
const rando = require(join(ROOT, 'dist/games/evermore/door-randomizer'));

export interface Door { key: string; label: string; gate: string }

export interface RoomAccess {
    room: number;
    name: string;
    act: string;
    facts: RoomFacts;
    entrances: Door[];
    exits: Array<Door & { target: number }>;
    checks: Check[];
    /** entrance key → target key (exit or check) → the smallest token sets that reach it */
    needs: Record<string, Record<string, Need>>;
}

export interface AccessReport { version: string; seed: string; settings: string; checks: Check[]; rooms: RoomAccess[] }

const hex = (n: number): string => `0x${n.toString(16).padStart(2, '0')}`;
export const checkKey = (c: Check): string => `${c.kind}#${c.row}`;

/** The seed's checks placed, and every room that holds one with its entrance × target matrix. */
export function buildAccess(log: ReturnType<typeof rando.parseEvermizerSpoilerLog>, evermizerRom: Uint8Array, vanillaRom: Uint8Array): AccessReport {
    const checks = placeChecks(log, evermizerRom, vanillaRom);
    const rom = new vm.ScriptRom(evermizerRom);
    const graph = model.buildWorldGraph(rom);
    const nameOf = (r: number): string => graph.rooms.find((x: { mapId: number }) => x.mapId === r)?.name ?? hex(r);
    const gateOf = (e: { preconditions?: Array<{ text: string }> }): string => (e.preconditions ?? []).map((p) => p.text).join(' & ');
    const rooms: RoomAccess[] = [];
    for (const room of [...new Set(checks.map((c) => c.room).filter((r): r is number => r !== null))].sort((a, b) => a - b)) {
        const rs = vm.roomScripts(rom, room);
        const local = (t: Rect): Rect => ({ x1: t.x1 - rs.originX, y1: t.y1 - rs.originY, x2: t.x2 - rs.originX, y2: t.y2 - rs.originY });
        const byKind = { 'step-on': rs.triggers.filter((t: { kind: string }) => t.kind === 'step'), 'b-trigger': rs.triggers.filter((t: { kind: string }) => t.kind === 'b') };
        const entrances = graph.entrances.filter((e: { mapId: number }) => e.mapId === room).map((e: { id: number; tileX: number; tileY: number; incomingEdgeIds: number[] }) => {
            const from = e.incomingEdgeIds.map((i) => graph.edges[i]);
            return {
                key: `in#${e.id}`, spot: { x: e.tileX >> 1, y: e.tileY >> 1 } as Spot,
                label: `${from.length ? `from ${[...new Set(from.map((x: { sourceMap: number }) => `${hex(x.sourceMap)} ${nameOf(x.sourceMap).split(' › ').slice(-1)[0]}`))].join(', ')}` : 'no door (scene)'} @${e.tileX >> 1},${e.tileY >> 1}`,
                gate: [...new Set(from.map(gateOf).filter(Boolean))].join(' | '),
            };
        });
        const exits = graph.edges
            .filter((e: { sourceMap: number; shufflePool: string; sourceKind: string; triggerIndices: number[] }) =>
                e.sourceMap === room && e.shufflePool !== 'self_loop' && (e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger') && e.triggerIndices[0] >= 0)
            .map((e: { id: number; targetMap: number; sourceKind: 'step-on' | 'b-trigger'; triggerIndices: number[] }) => {
                const t = byKind[e.sourceKind][e.triggerIndices[0]];
                return { key: `out#${e.id}`, target: e.targetMap, rect: t ? local(t) : null, label: `to ${hex(e.targetMap)} ${nameOf(e.targetMap).split(' › ').slice(-1)[0]}`, gate: gateOf(e) };
            });
        const own = checks.filter((c) => c.room === room);
        const targets: Target[] = [...exits.map((x: { key: string; rect: Rect | null }) => ({ key: x.key, rect: x.rect })), ...own.map((c) => ({ key: checkKey(c), rect: c.rect ?? null, spot: c.rect || c.kind === 'boss' ? null : c.spot }))];
        // A boss fight starts on entering: its spawn often stands in the arena's solid part, so it counts for the room.
        const { facts, needs } = roomMatrix(evermizerRom, room, entrances, targets);
        const act = graph.rooms.find((x: { mapId: number }) => x.mapId === room)?.act ?? 'Other';
        rooms.push({
            room, name: nameOf(room), act, facts,
            entrances: entrances.map(({ key, label, gate }: Door) => ({ key, label, gate })),
            exits: exits.map(({ key, label, gate, target }: Door & { target: number }) => ({ key, label, gate, target })),
            checks: own,
            needs: Object.fromEntries([...needs].map(([e, row]) => [e, Object.fromEntries(row)])),
        });
    }
    return { version: log.version, seed: log.seed, settings: log.settings, checks, rooms };
}

function main(argv: string[]): void {
    const opt = (name: string): string | undefined => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
    const out = opt('--out') ?? join(ROOT, 'out/evermizer-logic');
    const vanillaPath = opt('--vanilla') ?? require(join(ROOT, 'tools/rom.js')).baseRomOrExit('evermore');
    const [logPath, romPath] = argv;
    if (!logPath || !romPath) {
        console.error('Usage: node tools/evermizer-logic/access.mts <spoiler log> <evermizer rom> [--vanilla <rom>] [--out <dir>]');
        process.exit(2);
    }
    const log = rando.parseEvermizerSpoilerLog(readFileSync(logPath, 'utf8'));
    const evermizerRom = new Uint8Array(readFileSync(romPath));
    const mismatch = rando.spoilerLogMismatches(log, rando.readEvermizerRomHeader(evermizerRom));
    if (mismatch.length) { console.error(`The log does not belong to the ROM: ${mismatch.join('; ')}`); process.exit(1); }
    const report = buildAccess(log, evermizerRom, new Uint8Array(readFileSync(vanillaPath)));
    mkdirSync(out, { recursive: true });
    const base = join(out, log.seed);
    writeFileSync(`${base}.json`, JSON.stringify(report, null, 1));
    writeFileSync(`${base}.md`, formatReport(report));
    const placed = report.checks.filter((c) => c.room !== null).length;
    console.log(`${placed}/${report.checks.length} checks placed in ${report.rooms.length} rooms → ${base}.md, .json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
