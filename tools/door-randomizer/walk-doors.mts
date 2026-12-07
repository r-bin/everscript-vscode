// Door walk: walk every exit trigger of Secret of Evermore for real in headless snes9x2005-wasm
// and check the arrival — landed in the right room, control back after the walk-in, music.
// Then send each departure class into every arrival (the randomizer's exit × entrance matrix).
//
//   node tools/door-randomizer/walk-doors.mts [rom] [--rooms 25,51] [--limit N] [--cross plain|hygiene|both|fixed|none]
//        [--arrivals 414,609] [--classes-from out/door-randomizer/walk-doors.json] [--json out/door-randomizer/walk-doors.json]
//        [--edges 219,204] [--merge-into out/door-randomizer/walk-doors.json] [--own plain|hygiene|fixed|music]
//
// --own picks the arrival each walked exit runs: plain (default, the vanilla prep), hygiene, fixed, or
// music (the chaos arrival keeping the song, for the exits door-music.ts says keep it: the music test).
//
// Every exit is walked with its gate set (the preconditions with a write, edge-conditions.ts): a branch a fresh
// save does not take (ACT1_RAPTORS_FOUGHT, WINDWALKER_LOCATION_HELPER == 1) fires as itself. --edges walks only
// those exits (with --classes-from, also the class representatives); --merge-into replaces those exits and
// the re-run arrivals in an earlier walk's file instead of writing a new one.
//
// --cross fixed is the fix test: each arrival with its chaos fix (door-fixes.ts), after every departure
// class. --classes-from walks only the exits that stood for a departure class in an earlier walk (minutes,
// not hours); with --cross fixed and no --arrivals it tests every arrival that has a fix, plus the
// arrivals the earlier walk's matrix did not have (npm run door:test-fixes).
//
// Run it under `npm run govern -- -- node ...` (test-discipline §4): the full walk is long.

import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildHarness, HUB, SITE_ADDR, ARRIVAL_WAIT, type Harness } from './walk-harness.mts';
import { Emu, W, PAD, judgeArrival, type ArrivalOutcome } from './walk-emu.mts';
import { fire, triggerRects, sceneFlags, type Departure, type Rect, type SceneFlag } from './walk-fire.mts';
import type { WorldEdge } from '../../src/games/evermore/script-model/world-graph-types.ts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const vmLib = require(path.join(ROOT, 'dist/games/evermore/script-vm'));
const { romOrExit } = require(path.join(ROOT, 'tools/rom'));

const argv = process.argv.slice(2);
const opt = (name: string, def: string): string => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const ROOMS = opt('rooms', '') ? new Set(opt('rooms', '').split(',').map((h) => parseInt(h, 16))) : null;
const LIMIT = Number(opt('limit', '0'));
const CROSS = opt('cross', 'hygiene');
const ARRIVALS = opt('arrivals', '') ? new Set(opt('arrivals', '').split(',').map(Number)) : null;
const JSON_OUT = path.resolve(ROOT, opt('json', CROSS === 'fixed' ? 'out/door-randomizer/walk-fixed.json' : 'out/door-randomizer/walk-doors.json'));
const PREVIOUS = opt('classes-from', '') ? JSON.parse(fs.readFileSync(path.resolve(ROOT, opt('classes-from', '')), 'utf8')) as {
    classes: Array<[string, number]>; cross: Array<{ variant: string; arrivalEdge: number | null }>;
    exits: Array<{ edgeId: number; arrivalEdgeFired: number | null; departureState: Record<string, number> | null }>;
} : null;
/** --all-fixes: test every fix again, not only plans the last test did not run. */
const ALL_FIXES = argv.includes('--all-fixes');
const OWN = opt('own', 'plain');
const EDGES = opt('edges', '') ? new Set(opt('edges', '').split(',').map(Number)) : null;
const MERGE_INTO = opt('merge-into', '') ? path.resolve(ROOT, opt('merge-into', '')) : null;
/** `JUNGLE_START_FLAGS_22AB` bit $40: the jungle landing scene has played (knowledge wram/JUNGLE_START_FLAGS_22AB.md). */
const LANDING_PLAYED = { addr: 0x22AB, bit: 6, value: 1 } as const;
/** `$2261` bit 1: the Boy is away, the Dog alone (the Dog mazes' holes test it, $98:8C46; docs/door-randomizer/door-fixes.md). */
const DOG_ALONE = { addr: 0x2261, bit: 1, value: 1 } as const;

/** A departure class: what a departure hands over (music state, IN_ANIMATION, who is in control, the party split, the map palette). */
function classOf(s: Record<string, number>): string {
    const music = s.song === 0 ? 'silent' : s.changeMusic || s.fade >= 0x80 ? 'fading' : s.volume < 0xff ? 'dimmed' : 'full';
    return `music=${music} anim=${s.inAnim} active=${s.active === W.DOG ? 'dog' : 'boy'} split=${s.unavailable} palette=${s.palette}`;
}
const ROM_PATH = romOrExit('evermore', argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--'))));
const SITE = 0x7e0000 + SITE_ADDR;
/** The Dark Forest's maze cell, temp[1] ($7E:2835; knowledge wram, world-graph-forest.ts). */
const MAZE_CELL = 0x7e2835;

interface RoomEntry {
    room: number; outcome: ArrivalOutcome | null; state: Uint8Array | null;
    /** No arrival gave control: the state is a landing with a scene running (the teleport cheat fires from it). */
    withoutControl?: boolean;
    /** Control came only with the room's first-visit flags set (the scene cheat). */
    sceneFlags?: string[];
    tried: Array<{ arrival: number; edgeId: number | null; status: string; framesToControl: number; sceneFlags?: boolean }>;
}

interface ExitResult {
    edgeId: number; sourceMap: number; targetMap: number; kind: string; sourceKind: string; trigger: string;
    shufflePool: string; extracted: boolean; preconditions: string[];
    /** The preconditions the walk set before firing (its gate). */
    gates: string[];
    /** The cheats the departure needed: its gate set, the teleport onto the trigger, a source room without control. */
    cheats: string[];
    entry: string; departure: Omit<Departure, 'state'>; departureState: Record<string, number> | null;
    arrival: ArrivalOutcome | null; arrivalEdgeFired: number | null;
}

async function main(): Promise<void> {
    let raw = new Uint8Array(fs.readFileSync(ROM_PATH));
    if (raw.length % 0x8000 === 0x200) raw = raw.subarray(0x200);
    // The music test: exits whose own connection keeps the song get the arrival that keeps it.
    const music: number[] = [];
    if (OWN === 'music') {
        const probe = buildHarness(raw);
        const sm = require(path.join(ROOT, 'dist/games/evermore/script-model'));
        const r = new vmLib.ScriptRom(probe.rando.base);
        for (const ex of probe.extracted) {
            if ((EDGES && !EDGES.has(ex.edgeId)) || ex.prepFadesMusic) continue;
            if (sm.connectionMusic(r, probe.rando.graph.edges[ex.edgeId], ex.targetMap) === 'continue') music.push(ex.edgeId);
        }
        console.log(`music test: ${music.length} exits keep their song`);
    }
    const h: Harness = buildHarness(raw, { music });
    const graph = h.rando.graph;
    const rom = new vmLib.ScriptRom(h.rando.base);
    // The Dark Forest's maze (script-model/world-graph-forest.ts): its exits need the Boy on their cell.
    const smLib = require(path.join(ROOT, 'dist/games/evermore/script-model'));
    const forest = smLib.readDarkForestLayout(rom);
    const forestRoom: number = smLib.DARK_FOREST_ROOM;
    // The run cheat writes its record at file 0x3FFFE0 (Emu.stepRunningTrigger): it must be unused fill.
    if (h.image.subarray(0x3fffe0, 0x3fffe6).some((b) => b !== 0xff)) throw new Error('0x3FFFE0..0x3FFFE5 of the harness image is in use');
    const e = await Emu.boot(h.image);
    e.run(600);
    if (e.room() !== HUB.room) throw new Error(`boot did not land in the hub (room 0x${e.room().toString(16)})`);
    if (e.r16(W.MARK) || e.r16(W.ARRIVAL) || e.r16(SITE)) throw new Error('scratch words at $25FA..$25FF are not zero after boot');
    e.w16(0x7e4e99, e.r16(0x7e4e99) & ~0x0020); // as the entrance audit: clear the Boy's "untargeted" bit
    // The harness boots straight into the hub, skipping the start: every real game has played the jungle
    // landing before its first door, so set its flag (else every arrival into 0x38 replays it).
    e.set(LANDING_PLAYED);
    const hub = e.save();
    const t0 = Date.now();

    const rooms = new Map<number, RoomEntry>();
    /**
     * Every arrival into the room, room-entry fallback last: the walk tries them until one gives control.
     * After the plain ones, the arrivals with their chaos fix: a room that needs state its vanilla exit
     * sets outside the prep (the Dark Forest's maze cell $24F7) gives control only to those.
     */
    const entriesInto = (room: number): number[] => {
        const plain = h.arrivals.filter((a) => a.kind === 'plain' && a.targetMap === room).map((a) => a.index);
        const fixed = h.arrivals.filter((a) => a.kind === 'fixed' && a.targetMap === room).map((a) => a.index);
        const first = h.entryOf.get(room);
        const fallback = h.arrivals.filter((a) => a.kind === 'room_entry' && a.targetMap === room).map((a) => a.index);
        return [...new Set([...(first !== undefined ? [first] : []), ...plain, ...fixed, ...fallback])];
    };
    const enter = (room: number): RoomEntry => {
        const cached = rooms.get(room);
        if (cached) return cached;
        let res: RoomEntry = { room, outcome: null, state: null, tried: [] };
        let noControl: { outcome: ArrivalOutcome; state: Uint8Array } | null = null;
        const tryEntries = (flags: SceneFlag[]): boolean => {
            for (const idx of entriesInto(room).slice(0, 10)) {
                e.load(hub);
                for (const f of flags) e.set({ addr: f.addr, bit: f.bit, value: 1 });
                e.w16(W.ARRIVAL, idx);
                e.w16(W.MARK, 0);
                const ox = e.r16(W.ORIGIN_X), oy = e.r16(W.ORIGIN_Y);
                e.place((77 - ox) * 16, (59 - oy) * 16);
                for (let f = 0; f < 30 && !e.marked(); f++) e.step(PAD.DOWN);
                const a = h.arrivals[idx];
                const outcome = judgeArrival(e, room, a.tileX, a.tileY);
                res.tried.push({ arrival: idx, edgeId: a.edgeId, status: outcome.status, framesToControl: outcome.framesToControl, ...(flags.length ? { sceneFlags: true } : {}) });
                res.outcome = outcome;
                if (outcome.status === 'OK' || outcome.status === 'TRAPPED') { res.state = e.save(); return true; }
                // No control (a scene, a fight): keep the first landing anyway, for the teleport cheat.
                if (outcome.status === 'NO_CONTROL' && !noControl) noControl = { outcome, state: e.save() };
            }
            return false;
        };
        if (!tryEntries([])) {
            // The scene cheat: enter as if the room's first-visit scenes had played (sceneFlags).
            const flags = sceneFlags(rom, room);
            if (flags.length && tryEntries(flags)) res.sceneFlags = flags.map((f) => `$${f.addr.toString(16).toUpperCase()} bit ${f.bit}`);
        }
        // (TS narrows `noControl` to null: it is written inside tryEntries.)
        const kept = noControl as { outcome: ArrivalOutcome; state: Uint8Array } | null;
        if (!res.state && kept) res = { ...res, outcome: kept.outcome, state: kept.state, withoutControl: true };
        rooms.set(room, res);
        return res;
    };

    // --classes-from: up to three exits per departure class of the earlier walk, so one that no longer fires does not lose the class.
    let reps: Set<number> | null = null;
    if (PREVIOUS) {
        reps = new Set();
        const per = new Map<string, number>();
        for (const x of PREVIOUS.exits) {
            if (!x.departureState || x.arrivalEdgeFired !== x.edgeId) continue;
            const c = classOf(x.departureState);
            if ((per.get(c) ?? 0) >= 3) continue;
            per.set(c, (per.get(c) ?? 0) + 1);
            reps.add(x.edgeId);
        }
    }
    const exits = graph.edges.filter((x: WorldEdge) => (x.sourceKind === 'step-on' || x.sourceKind === 'b-trigger')
        && (!ROOMS || ROOMS.has(x.sourceMap)) && ((!reps && !EDGES) || reps?.has(x.id) || EDGES?.has(x.id))
        && (OWN !== 'music' || h.musicOf.has(x.id)));
    const todo = LIMIT > 0 ? exits.slice(0, LIMIT) : exits;
    const extractedIds = new Set(h.extracted.map((x) => x.edgeId));
    const results: ExitResult[] = [];
    const snapshots = new Map<number, Uint8Array>();
    const rectCache = new Map<number, Map<string, Rect>>();
    console.log(`walking ${todo.length} trigger exits (${extractedIds.size} extracted) ...`);

    for (const edge of todo) {
        const entry = enter(edge.sourceMap);
        const rects = rectCache.get(edge.sourceMap) ?? triggerRects(rom, edge.sourceMap);
        rectCache.set(edge.sourceMap, rects);
        const key = `${edge.sourceKind}:${edge.triggerIndices[0]}`;
        const rect = rects.get(key);
        const base: Omit<ExitResult, 'entry' | 'departure' | 'departureState' | 'arrival' | 'arrivalEdgeFired' | 'cheats'> = {
            edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, kind: edge.kind, sourceKind: edge.sourceKind,
            trigger: key, shufflePool: edge.shufflePool, extracted: extractedIds.has(edge.id),
            preconditions: [...edge.preconditions, ...(edge.alternativeConditions ?? [])].map((p) => p.text),
            gates: (edge.preconditions ?? []).filter((p) => p.set).map((p) => p.text),
        };
        if (!entry.state || !rect) {
            results.push({ ...base, cheats: [], entry: entry.outcome?.status ?? 'NO_ENTRY', departure: { fired: 'none', site: null, frames: 0, how: rect ? 'room not entered' : 'no rect', room: edge.sourceMap }, departureState: null, arrival: null, arrivalEdgeFired: null });
            continue;
        }
        e.load(entry.state);
        e.w16(W.ARRIVAL, ARRIVAL_WAIT);
        e.w16(W.MARK, 0);
        for (const p of edge.preconditions ?? []) if (p.set) e.set(p.set);
        // A Dark Forest exit leaves from one maze cell: its trigger steps temp[1] to the next cell and the
        // room-change script loads the map whose cell that is. Stand on the exit's cell (written once: the
        // trigger changes it). A trigger group of another side then reaches no exit: it does not lead there.
        const mazeExit = forest && edge.sourceMap === forestRoom ? forest.exits.find((x: { changeMapAt: number }) => x.changeMapAt === edge.changeMapAt) : undefined;
        if (mazeExit) { e.w16(MAZE_CELL, mazeExit.cell); base.gates.push(`maze cell temp[1] = ${mazeExit.cell}`); }
        // The teleport writes the gate again every frame it forces: some rooms clear a gate flag each frame (0x18 clears $22E9 bit 3).
        const hold = (): void => { for (const p of edge.preconditions ?? []) if (p.set) e.set(p.set); };
        let dep = fire(e, edge.sourceKind, rect, edge.character ?? null, entry.withoutControl === true, hold);
        // Dog-only holes check "the Boy is not with the Dog" ($2261 bit 1) in a subroutine the graph's
        // preconditions do not see (0x72's holes, $98:8C46): if the exit did not fire, set it and teleport again.
        const extra: string[] = [];
        if (dep.fired !== 'probe' && edge.character === 'dog') {
            e.set(DOG_ALONE);
            const again = fire(e, edge.sourceKind, rect, 'dog', true, () => { hold(); e.set(DOG_ALONE); });
            if (again.fired === 'probe' || dep.fired === 'none') { dep = again; extra.push('Dog alone ($2261 bit 1)'); }
        }
        let arrival: ArrivalOutcome | null = null;
        let firedEdge: number | null = null;
        if (dep.fired === 'probe') {
            firedEdge = dep.site;
            const pick = OWN === 'music' ? h.musicOf : OWN === 'hygiene' ? h.hygieneOf : OWN === 'fixed' ? h.fixedOf : h.plainOf;
            const own = firedEdge !== null ? pick.get(firedEdge) ?? (OWN === 'music' ? undefined : h.plainOf.get(firedEdge)) : undefined;
            if (firedEdge !== null && firedEdge === edge.id && !snapshots.has(edge.id)) snapshots.set(edge.id, e.save());
            if (own !== undefined) {
                const a = h.arrivals[own];
                e.w16(W.MARK, 0);
                e.w16(W.ARRIVAL, own);
                arrival = judgeArrival(e, a.targetMap, a.tileX, a.tileY);
            }
        } else if (dep.fired === 'vanilla') {
            arrival = judgeArrival(e, edge.targetMap, edge.tileX, edge.tileY);
        }
        const { state, ...depOut } = dep;
        const cheats = [...(base.gates.length ? ['gate set'] : []), ...(dep.how.startsWith('teleport') ? ['teleport onto the trigger'] : []), ...(dep.how.startsWith('run trigger') ? ['trigger run where the character stands'] : []), ...(entry.sceneFlags ? [`scenes skipped (${entry.sceneFlags.join(', ')})`] : []), ...(entry.withoutControl ? ['source room without control'] : []), ...extra];
        results.push({ ...base, cheats, entry: entry.outcome!.status, departure: depOut, departureState: state, arrival, arrivalEdgeFired: firedEdge });
        if (results.length % 25 === 0) console.log(`  ${results.length}/${todo.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s  ${e.frames} frames`);
    }

    // Cross: one departure per class into every arrival. A class is what a departure hands over:
    // the music (playing at full volume, fading out, or dimmed without a fade), IN_ANIMATION, who
    // is in control, the party split and the map palette. Volume itself only says how far a fade got.
    const cross: Array<{ variant: string; cls: string; fromEdge: number; arrival: number; arrivalEdge: number | null; outcome: ArrivalOutcome }> = [];
    const classes = new Map<string, number>();
    if (CROSS !== 'none') {
        for (const r of results) {
            if (!r.departureState || r.arrivalEdgeFired !== r.edgeId || !snapshots.has(r.edgeId)) continue;
            const cls = classOf(r.departureState);
            if (!classes.has(cls)) classes.set(cls, r.edgeId);
        }
        const variants: Array<[string, Map<number, number>]> = CROSS === 'both' ? [['plain', h.plainOf], ['hygiene', h.hygieneOf]]
            : [[CROSS, CROSS === 'plain' ? h.plainOf : CROSS === 'fixed' ? h.fixedOf : h.hygieneOf]];
        // The fix test, by default: every fix whose plan has not been tested yet (door-walk.json holds the
        // last tested plan), and every arrival neither matrix has measured.
        let only = ARRIVALS;
        if (CROSS === 'fixed' && !only) {
            const before = new Set((PREVIOUS?.cross ?? []).filter((c) => c.variant === 'hygiene').map((c) => c.arrivalEdge));
            const verdicts = h.verdicts;
            only = new Set([...h.fixedOf.keys()].filter((id) => {
                const tested = verdicts.get(id)?.entrance?.fixed ?? null;
                if (h.fixes.has(id)) return ALL_FIXES || tested?.plan !== h.fixes.get(id)!.notes.join('; ');
                return PREVIOUS !== null && !before.has(id) && !tested;
            }));
            console.log(`fix test: ${only.size} arrivals (${[...only].filter((id) => h.fixes.has(id)).length} with an untested fix), ${h.fixes.size} fixed, ${h.locked.size} kept vanilla`);
        }
        console.log(`cross: ${classes.size} departure classes × ${h.plainOf.size} arrivals × ${variants.length} variant(s)`);
        if (PREVIOUS && classes.size < PREVIOUS.classes.length) console.log(`  note: ${PREVIOUS.classes.length - classes.size} departure class(es) of the earlier walk did not recur`);
        for (const [variant, pick] of variants) {
            for (const [cls, fromEdge] of classes) {
                // Without hygiene only the two common music states run: enough to show what hygiene changes.
                if (CROSS === 'both' && variant === 'plain' && !/music=(full|fading) anim=1 active=boy split=0 palette=0/.test(cls)) continue;
                for (const [arrEdge, idx] of pick) {
                    if (only && !only.has(arrEdge)) continue;
                    e.load(snapshots.get(fromEdge)!);
                    e.w16(W.MARK, 0);
                    e.w16(W.ARRIVAL, idx);
                    const a = h.arrivals[idx];
                    cross.push({ variant, cls, fromEdge, arrival: idx, arrivalEdge: arrEdge, outcome: judgeArrival(e, a.targetMap, a.tileX, a.tileY) });
                }
                console.log(`  ${variant} ${cls}: done (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
            }
        }
    }

    const roomOut = [...rooms.values()].map((r) => ({ room: r.room, outcome: r.outcome, tried: r.tried, ...(r.sceneFlags ? { sceneFlags: r.sceneFlags } : {}), ...(r.withoutControl ? { withoutControl: true } : {}) }));
    fs.mkdirSync(path.dirname(JSON_OUT), { recursive: true });
    // The plan each fixed arrival ran: a test counts only for that plan (door-fixes.ts).
    let fixPlans: Record<string, string> = Object.fromEntries([...h.fixes].map(([id, f]) => [String(id), f.notes.join('; ')]));
    let allCross = cross;
    if (CROSS === 'fixed' && fs.existsSync(JSON_OUT)) {
        // Fix tests accumulate: keep the earlier results of arrivals this run did not test.
        const old = JSON.parse(fs.readFileSync(JSON_OUT, 'utf8')) as { cross?: typeof cross; fixPlans?: Record<string, string> };
        const tested = new Set(cross.map((c) => c.arrivalEdge));
        allCross = [...(old.cross ?? []).filter((c) => !tested.has(c.arrivalEdge)), ...cross];
        fixPlans = { ...(old.fixPlans ?? {}), ...Object.fromEntries([...tested].map((id) => [String(id), fixPlans[String(id)] ?? ''])) };
    }
    if (MERGE_INTO) {
        // A targeted run: its exits and arrivals replace the earlier walk's; everything else stays.
        const old = JSON.parse(fs.readFileSync(MERGE_INTO, 'utf8'));
        const walked = new Set(results.map((r) => r.edgeId));
        const rerun = new Set(cross.map((c) => `${c.variant}:${c.arrivalEdge}`));
        old.exits = [...old.exits.filter((x: ExitResult) => !walked.has(x.edgeId)), ...results];
        old.cross = [...(old.cross ?? []).filter((c: typeof cross[number]) => !rerun.has(`${c.variant}:${c.arrivalEdge}`)), ...cross];
        old.merged = [...(old.merged ?? []), { at: new Date().toISOString().slice(0, 10), exits: [...walked], arrivals: [...new Set(cross.map((c) => c.arrivalEdge))] }];
        fs.writeFileSync(MERGE_INTO, JSON.stringify(old, null, 1));
        console.log(`merged ${walked.size} exits and ${rerun.size} arrival runs into ${path.relative(ROOT, MERGE_INTO)}`);
    } else {
        fs.writeFileSync(JSON_OUT, JSON.stringify({ rom: path.basename(ROM_PATH), frames: e.frames, seconds: (Date.now() - t0) / 1000, rooms: roomOut, exits: results, classes: [...classes], cross: allCross, fixPlans }, null, 1));
    }
    const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, k) => { m[k] = (m[k] ?? 0) + 1; return m; }, {});
    console.log('departures', count(results.map((r) => r.departure.fired)));
    console.log('arrivals', count(results.map((r) => r.arrival?.status ?? '-')));
    if (cross.length) console.log('cross', count(cross.map((c) => c.outcome.status)));
    console.log(`wrote ${path.relative(ROOT, MERGE_INTO ?? JSON_OUT)} (${e.frames} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
