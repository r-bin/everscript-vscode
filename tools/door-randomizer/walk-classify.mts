// Pool decisions from the door walk: for every transition, may its trigger be shuffled as an exit,
// and does its landing work as an entrance after any exit? Rules: docs/door-randomizer/pool-decisions.md.
//
//   node tools/door-randomizer/walk-classify.mts [--walk out/door-randomizer/walk-doors.json]
//        [--fix out/door-randomizer/walk-fix.json] [--graph out/door-graph.json]
//        [--spoiler out/door-randomizer/baseline-spoiler.json] [--json out/door-randomizer/pool.json]
//        [--verdicts src/games/evermore/script-model/door-walk.json]   (needs npm run build:ts)
//
// Inputs come from `npm run door:graph -- --json`, `npm run door:rando -- --spoiler ...` and walk-doors.mts.

import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const argv = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = argv.indexOf('--' + n); return path.resolve(ROOT, i >= 0 ? argv[i + 1] : d); };
const read = (f: string) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
/* eslint-disable @typescript-eslint/no-explicit-any */
const graph = read(opt('graph', 'out/door-graph.json'));
const walk = read(opt('walk', 'out/door-randomizer/walk-doors.json'));
const fix = read(opt('fix', 'out/door-randomizer/walk-fix.json'));
const spoiler = read(opt('spoiler', 'out/door-randomizer/baseline-spoiler.json'));
if (!graph || !walk) throw new Error('need out/door-graph.json and the walk JSON');

export type Group = 'remove' | 'cutscene' | 'fix' | 'keep' | 'unverified';
export interface Decision { edgeId: number; role: 'exit' | 'entrance'; group: Group; reason: string; detail: string }

const hx = (n: number) => '0x' + n.toString(16).padStart(2, '0');
const room = (id: number) => graph.rooms[id];
const exitOf = new Map<number, any>(walk.exits.map((x: any) => [x.edgeId, x]));
const skipped = new Map<number, any>((spoiler?.skipped ?? []).map((s: any) => [s.edgeId, s]));
const triggerKey = (e: any) => `${e.sourceMap}:${e.sourceKind}:${e.triggerIndices.join(',')}`;
const branches = new Map<string, any[]>();
for (const e of graph.edges) if (e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger') (branches.get(triggerKey(e)) ?? branches.set(triggerKey(e), []).get(triggerKey(e))!).push(e);

/** A trigger that loads another room only to show it: the target's enter script sends the party back under a flag. */
function cameraTrip(e: any): boolean {
    if (e.sourceKind !== 'b-trigger' || e.sourceMap === e.targetMap) return false;
    const back = graph.edges.some((b: any) => b.sourceKind === 'enter' && b.sourceMap === e.targetMap && b.targetMap === e.sourceMap && b.preconditions.length);
    const r = room(e.targetMap);
    const far = e.tileX > r.widthTiles * 2 + 8 || e.tileY > r.heightTiles * 2 + 8;
    const w = exitOf.get(e.id)?.arrival;
    const runs = (walk.cross ?? []).filter((c: any) => c.arrivalEdge === e.id);
    const neverControl = runs.length > 0 && runs.every((c: any) => c.outcome.status !== 'OK');
    return back && (far || neverControl || w?.status === 'NO_CONTROL' || w?.room === e.sourceMap);
}

function exitDecision(e: any): Decision {
    const d = (group: Group, reason: string, detail = ''): Decision => ({ edgeId: e.id, role: 'exit', group, reason, detail });
    if (e.sourceKind === 'enter') return d('cutscene', 'enter-script redirect', 'the room sends the party on as it loads (intro, story scene, debug)');
    if (e.sourceKind === 'attach_script') return d('remove', `hook: ${e.kind}`, 'Escape/Wings, Select switch or boss death: not a place');
    if (e.kind === 'windwalker_flight') return d('remove', 'Windwalker flight', 'chosen in a menu, not walked');
    if (e.kind === 'self_loop' || e.sourceMap === e.targetMap) return d('remove', 'move inside one room', 'stairs, ledges, chamber teleports');
    if (cameraTrip(e)) return d('remove', 'camera trip', `shows ${hx(e.targetMap)} and returns to ${hx(e.sourceMap)}`);
    const w = exitOf.get(e.id);
    const others = (branches.get(triggerKey(e)) ?? []).filter((b: any) => b.id !== e.id && b.targetMap !== e.sourceMap);
    if (w?.departure.fired === 'probe' && w.arrivalEdgeFired !== e.id) {
        const taken = graph.edges[w.arrivalEdgeFired];
        if (taken?.targetMap === e.targetMap) return d('keep', 'same door as another branch', `merge with #${taken.id} (same target, other state branch)`);
        return d('cutscene', 'branch of a multi-target trigger', `on a fresh save the trigger took #${w.arrivalEdgeFired} → ${hx(taken.targetMap)}; the target depends on state`);
    }
    const sk = skipped.get(e.id);
    if (w?.departure.fired === 'no_exit') return d('cutscene', 'trigger runs without leaving', 'on a fresh save: dialogue or a story-gated branch');
    if (sk && (w?.arrival?.status === 'OK' || w?.departure.fired === 'vanilla')) return d('fix', `extractor skips it: ${sk.reason}`, sk.detail);
    if (!w || w.departure.fired === 'none') {
        const why = w?.departure.how === 'room not entered' ? 'source room gives no control on a fresh save' : e.preconditions.length ? `gated: ${e.preconditions.map((p: any) => p.text).join(' & ')}` : 'not reached on a fresh save';
        return d('unverified', why, others.length ? `trigger has ${others.length} other branch(es)` : '');
    }
    if (others.length && e.kind !== 'cutscene_door') return d('keep', 'door (multi-target trigger)', `other branches: ${others.map((b: any) => '#' + b.id + '→' + hx(b.targetMap)).join(', ')}`);
    if (e.kind === 'cutscene_door') return d('keep', 'door with a departure scene', 'the scene stays with the exit');
    return d('keep', 'door', '');
}

function freeDir(moves: any[] | undefined): string {
    if (!moves?.length) return '';
    const best = [...moves].filter((m) => !m.left).sort((a, b) => b.dist - a.dist)[0];
    return best ? `${best.dir.toLowerCase()} (${best.dist} px free)` : 'none: every direction leads out again (the landing sits between triggers)';
}

function entranceDecision(edgeId: number, runs: any[]): Decision {
    const e = graph.edges[edgeId];
    const d = (group: Group, reason: string, detail = ''): Decision => ({ edgeId, role: 'entrance', group, reason, detail });
    const bad = runs.filter((r) => r.outcome.status !== 'OK');
    const fixRuns = (fix?.cross ?? []).filter((c: any) => c.arrivalEdge === edgeId);
    if (fixRuns.length && fixRuns.every((c: any) => c.outcome.status === 'OK')) return d('fix', 'walk-in direction (fixed v0.516.0)', `arrival writes direction ${e.enterDirection}`);
    if (!bad.length) return d('keep', 'entrance', '');
    const st = (r: any) => r.outcome.status;
    if (bad.length === runs.length) {
        const s = [...new Set(bad.map(st))].join('/');
        const role = room(e.targetMap).role;
        if (s === 'TRAPPED') return d('fix', 'trapped landing: move it or walk in further', `free way: ${freeDir(bad[0].outcome.moves)}`);
        if (s === 'BOUNCED') return d('fix', 'lands on a trigger', `ends in ${hx(bad[0].outcome.room)}: move the landing off the trigger`);
        if (role === 'boss_arena' || role === 'cutscene_only') return d('cutscene', `arrival starts a ${role === 'boss_arena' ? 'boss fight' : 'cutscene'}`, 'keep out of the shuffle or gate it in the logic');
        return d('cutscene', 'no control after arriving', 'scene, NPC or story event on a fresh save; gate it in the logic or keep it vanilla');
    }
    if (bad.some((r) => st(r) === 'DIED')) return d('cutscene', 'arrival starts a fight', `the character died after ${bad.filter((r) => st(r) === 'DIED').length} of ${runs.length} departures`);
    const fails = (re: RegExp) => runs.filter((r) => re.test(r.cls)).every((r) => st(r) !== 'OK');
    const oks = (re: RegExp) => runs.filter((r) => re.test(r.cls)).every((r) => st(r) === 'OK');
    // Character: who was in control at this edge's own vanilla departure (a Dog class that passes
    // may only pass because IN_ANIMATION = 0 sent it to the room's default spot).
    const own = exitOf.get(edgeId)?.departureState?.active;
    if ((own === 0x4f37 || e.character === 'dog') && fails(/active=boy/)) return d('fix', 'Dog-only entrance', 'pool it with Dog exits or switch to the Dog in the arrival');
    if ((own === 0x4e89 || e.character === 'boy') && fails(/active=dog/) && oks(/anim=1 active=boy/)) return d('fix', 'Boy-only entrance', 'pool it with Boy exits or switch to the Boy in the arrival');
    if (fails(/anim=0/) && oks(/anim=1/)) return d('fix', 'needs IN_ANIMATION = 1', 'every arrival must set it');
    if (fails(/anim=1 active=boy split=0/) && !fixRuns.length && e.enterDirection !== null && e.enterDirection !== 0 && e.enterDirection !== 5) {
        return d('fix', 'walk-in direction (probably fixed v0.516.0)', `arrival now writes direction ${e.enterDirection}; re-run the matrix to confirm`);
    }
    if (fails(/anim=1 active=boy split=0/)) {
        return d('fix', 'needs state its vanilla exit sets', fixRuns.length ? 'still fails with its own walk-in direction: carry the source state (D4)' : 'carry the source state (D4): no walk-in direction to blame');
    }
    return d('fix', 'fails after some exits', [...new Set(bad.map((r) => `${st(r)} after ${r.cls}`))].join('; '));
}

const decisions: Decision[] = graph.edges.map(exitDecision);
const hygiene = (walk.cross ?? []).filter((c: any) => c.variant === 'hygiene');
const byArrival = new Map<number, any[]>();
for (const c of hygiene) (byArrival.get(c.arrivalEdge) ?? byArrival.set(c.arrivalEdge, []).get(c.arrivalEdge)!).push(c);
for (const [edgeId, runs] of byArrival) decisions.push(entranceDecision(edgeId, runs));

fs.writeFileSync(opt('json', 'out/door-randomizer/pool.json'), JSON.stringify(decisions, null, 1));

// --verdicts <file>: the same decisions plus the walk's own outcome and the matrix counts, keyed per
// transition, for the World tab's door lens (src/games/evermore/script-model/door-walk.json).
if (argv.includes('--verdicts')) {
    const { createRequire } = await import('node:module');
    const model = createRequire(import.meta.url)('../../dist/games/evermore/script-model');
    const strip = (x: Decision) => ({ group: x.group, reason: x.reason, detail: x.detail });
    const verdicts = new Map<number, any>();
    for (const e of graph.edges) {
        const w = exitOf.get(e.id);
        const walkText = !w ? '' : w.departure.fired === 'probe'
            ? (w.arrivalEdgeFired !== e.id ? `took #${w.arrivalEdgeFired}` : (w.arrival?.status ?? 'fired'))
            : `not fired (${w.departure.fired}${w.departure.how ? ': ' + w.departure.how : ''})`;
        verdicts.set(e.id, { exit: null, walk: walkText, entrance: null });
    }
    for (const x of decisions) {
        const v = verdicts.get(x.edgeId);
        if (!v) continue;
        if (x.role === 'exit') { v.exit = strip(x); continue; }
        const runs = byArrival.get(x.edgeId) ?? [];
        const own = exitOf.get(x.edgeId)?.arrival;
        const song = own?.status === 'OK' ? own.song : null;
        const musicWrong = song === null ? 0 : runs.filter((r) => r.outcome.status === 'OK' && r.outcome.song !== song).length;
        v.entrance = { ...strip(x), ok: runs.filter((r) => r.outcome.status === 'OK').length, runs: runs.length, musicWrong };
    }
    const file = model.packDoorWalk(graph, {
        about: 'Observed outcomes of the door walk (tools/door-randomizer/walk-doors.mts) classified by walk-classify.mts; no ROM bytes. docs/door-randomizer/door-contract.md',
        measured: walk.measured ?? '2026-12-07',
        rom: 'Secret of Evermore (US)',
    }, verdicts);
    fs.writeFileSync(opt('verdicts', 'src/games/evermore/script-model/door-walk.json'), JSON.stringify(file) + '\n');
}
const short = (id: number) => { const e = graph.edges[id]; return `#${id} ${hx(e.sourceMap)}→${hx(e.targetMap)}`; };
const out: string[] = [];
for (const role of ['exit', 'entrance'] as const) {
    const ds = decisions.filter((x) => x.role === role);
    out.push(`## ${role === 'exit' ? 'Exits (the trigger)' : 'Entrances (the landing, after any exit)'}`, '');
    out.push('| Group | Reason | Count | Transitions |', '|---|---|---:|---|');
    const key = (x: Decision) => `${x.group}|${x.reason.replace(/^gated: .*/, 'gated by a known condition').replace(/^hook: .*/, 'hook').replace(/^extractor skips it: .*/, 'extractor skips it')}`;
    const groups = new Map<string, Decision[]>();
    for (const x of ds) (groups.get(key(x)) ?? groups.set(key(x), []).get(key(x))!).push(x);
    const order: Group[] = ['remove', 'cutscene', 'fix', 'unverified', 'keep'];
    for (const [k, xs] of [...groups].sort((a, b) => order.indexOf(a[1][0].group) - order.indexOf(b[1][0].group) || a[0].localeCompare(b[0]))) {
        const [g, r] = k.split('|');
        const list = g === 'keep' || xs.length > 60 ? '(see pool.json)' : xs.map((x) => short(x.edgeId)).join(', ');
        out.push(`| ${g} | ${r} | ${xs.length} | ${list} |`);
    }
    out.push('');
}
console.log(out.join('\n'));
