// Pool decisions from the door walk: for every transition, may its trigger be shuffled as an exit,
// and does its landing work as an entrance after any exit? Rules: docs/door-randomizer/pool-decisions.md.
//
//   node tools/door-randomizer/walk-classify.mts [--walk out/door-randomizer/walk-doors.json]
//        [--fix out/door-randomizer/walk-fix.json] [--fixed out/door-randomizer/walk-fixed.json] [--graph out/door-graph.json]
//        [--spoiler out/door-randomizer/baseline-spoiler.json] [--json out/door-randomizer/pool.json]
//        [--verdicts src/games/evermore/script-model/door-walk.json]   (needs npm run build:ts)
//
// Inputs come from `npm run door:graph -- --json`, `npm run door:rando -- --spoiler ...` and walk-doors.mts
// (--fixed: the fix test, walk-doors.mts --cross fixed; docs/door-randomizer/door-fixes.md).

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
const fixedWalk = read(opt('fixed', 'out/door-randomizer/walk-fixed.json'));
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
    // A cheat that changes room without the probe set off something else (a scene): an extracted exit
    // always reaches the probe. Even landing in the exit's own target is no proof then (0x0D → 0x11).
    const cheated = (w?.cheats ?? []).some((c: string) => c !== 'gate set');
    if (cheated && w?.departure.fired === 'vanilla' && (w.extracted || w.arrival?.status === 'WRONG_ROOM')) {
        return d('unverified', 'a cheat fired something else', `${w.departure.how} ended in ${(w.arrival?.visited ?? []).map(hx).join(' → ')}, not through this exit`);
    }
    // A trigger that runs without leaving on a fresh save is gated, not a scene: a later save may take it.
    if (w?.departure.fired === 'no_exit') return d('unverified', 'trigger runs without leaving on a fresh save', 'dialogue or a story-gated branch: walk it from a later save');
    // A follower runs its primary's load_map: proven when either trigger fired (the Dark Forest's maze triggers fired none).
    const primaryWalk = exitOf.get(Number(/#(\d+)/.exec(sk?.detail ?? '')?.[1]));
    const fired = (x: any) => x && x.departure.fired !== 'none';
    if (sk?.reason === 'duplicate_branch_load_map' && (fired(w) || fired(primaryWalk))) return d('keep', 'same door as another edge', `${sk.detail}: its trigger reaches the same load_map`);
    if (sk && (w?.arrival?.status === 'OK' || w?.departure.fired === 'vanilla')) return d('fix', `extractor skips it: ${sk.reason}`, sk.detail);
    if (!w || w.departure.fired === 'none') {
        // Not fired even with the walk's cheats (gate set, teleport, run, scenes skipped, walk-doors.mts).
        const why = w?.departure.how === 'room not entered' ? 'source room gives no control on a fresh save'
            : (w?.cheats ?? []).includes('source room without control') ? 'source room gives no control, even with its scenes skipped'
            : e.preconditions.length ? `gated: ${e.preconditions.map((p: any) => p.text).join(' & ')}` : 'not fired, even teleported onto it or run in place';
        return d('unverified', why, others.length ? `trigger has ${others.length} other branch(es)` : '');
    }
    // The walk sets the exit's gate before firing it, and teleports onto a trigger no walk-in fires
    // (walk-doors.mts): say so, a fresh save would not take it that way.
    const other = (w.cheats ?? []).filter((c: string) => c !== 'gate set');
    const gate = [w.gates?.length ? `walked with its gate set: ${w.gates.join(' & ')}` : '', other.length ? `cheats: ${other.join(', ')}` : ''].filter(Boolean).join('; ');
    const and = (x: string) => [x, gate].filter(Boolean).join('; ');
    if (others.length && e.kind !== 'cutscene_door') return d('keep', 'door (multi-target trigger)', and(`other branches: ${others.map((b: any) => '#' + b.id + '→' + hx(b.targetMap)).join(', ')}`));
    if (e.kind === 'cutscene_door') return d('keep', 'door with a departure scene', and('the scene stays with the exit'));
    return d('keep', 'door', gate);
}

function freeDir(moves: any[] | undefined): string {
    if (!moves?.length) return '';
    const best = [...moves].filter((m) => !m.left).sort((a, b) => b.dist - a.dist)[0];
    return best ? `${best.dir.toLowerCase()} (${best.dist} px free)` : 'none: every direction leads out again (the landing sits between triggers)';
}

/** The direction with the most room after a trapped landing (null: every way leads out). */
function bestFree(moves: any[] | undefined): { dir: string; px: number } | null {
    const best = [...(moves ?? [])].filter((m) => !m.left).sort((a, b) => b.dist - a.dist)[0];
    return best ? { dir: best.dir, px: best.dist } : null;
}

function entranceDecision(edgeId: number, runs: any[]): Decision & { free?: { dir: string; px: number } | null } {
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
        if (s === 'TRAPPED') return { ...d('fix', 'trapped landing: move it or walk in further', `free way: ${freeDir(bad[0].outcome.moves)}`), free: bestFree(bad[0].outcome.moves) };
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
    if (bad.every((r) => st(r) === 'TRAPPED')) return { ...d('fix', 'trapped landing: move it or walk in further', `after ${bad.length} of ${runs.length} departures; free way: ${freeDir(bad[0].outcome.moves)}`), free: bestFree(bad[0].outcome.moves) };
    if (fails(/anim=0/) && oks(/anim=1/)) return d('fix', 'needs IN_ANIMATION = 1', 'every arrival must set it');
    // Only departures of one character fail: the entrance needs the other in control (the pipe chutes into 0x3e fail even after their own Boy departure).
    const passes = (re: RegExp) => runs.some((r) => re.test(r.cls) && st(r) === 'OK');
    if (fails(/active=boy/) && passes(/active=dog/) && bad.every((r) => /active=boy/.test(r.cls))) return d('fix', 'Dog-only entrance', `measured: only Dog departures get control (${bad.length} Boy departures fail); switch to the Dog in the arrival`);
    if (fails(/active=dog/) && passes(/active=boy/) && bad.every((r) => /active=dog/.test(r.cls))) return d('fix', 'Boy-only entrance', `measured: only Boy departures get control (${bad.length} Dog departures fail); switch to the Boy in the arrival`);
    if (bad.every((r) => /active=dog/.test(r.cls)) && passes(/active=boy/)) return d('fix', 'fails after Dog departures', `${[...new Set(bad.map((r) => `${st(r)} after ${r.cls}`))].join('; ')}: bring the Boy back and give him control`);
    if (fails(/anim=1 active=boy split=0/) && !fixRuns.length && e.enterDirection !== null && e.enterDirection !== 0 && e.enterDirection !== 5) {
        return d('fix', 'walk-in direction (probably fixed v0.516.0)', `arrival now writes direction ${e.enterDirection}; re-run the matrix to confirm`);
    }
    if (fails(/anim=1 active=boy split=0/)) {
        return d('fix', 'needs state its vanilla exit sets', fixRuns.length ? 'still fails with its own walk-in direction: carry the source state (D4)' : 'carry the source state (D4): no walk-in direction to blame');
    }
    // No control after an ordinary departure (Boy, IN_ANIMATION set, party together) that other ordinary
    // departures pass: no departure state explains it, so it is the room — a fight or a timed scene.
    if (bad.some((r) => st(r) === 'NO_CONTROL' && /anim=1 active=boy split=0/.test(r.cls))) {
        return d('cutscene', 'no control after some ordinary exits', `a fight or a timed scene: ${[...new Set(bad.map((r) => `${st(r)} after ${r.cls}`))].join('; ')}`);
    }
    return d('fix', 'fails after some exits', [...new Set(bad.map((r) => `${st(r)} after ${r.cls}`))].join('; '));
}

const decisions: Array<Decision & { free?: { dir: string; px: number } | null }> = graph.edges.map(exitDecision);
const group = (xs: any[]) => { const m = new Map<number, any[]>(); for (const c of xs) (m.get(c.arrivalEdge) ?? m.set(c.arrivalEdge, []).get(c.arrivalEdge)!).push(c); return m; };
const byArrival = group((walk.cross ?? []).filter((c: any) => c.variant === 'hygiene'));
/** The fix test: arrivals with their chaos fix, after every departure class. */
const byFixed = group((fixedWalk?.cross ?? []).filter((c: any) => c.variant === 'fixed'));
for (const [edgeId, runs] of byArrival) decisions.push(entranceDecision(edgeId, runs));
// Arrivals only the fix test ran (newly extracted): their entrance decision comes from it.
for (const [edgeId, runs] of byFixed) if (!byArrival.has(edgeId)) decisions.push(entranceDecision(edgeId, runs));

fs.writeFileSync(opt('json', 'out/door-randomizer/pool.json'), JSON.stringify(decisions, null, 1));

// --verdicts <file>: the same decisions plus the walk's own outcome and the matrix counts, keyed per
// transition, for the World tab's door lens (src/games/evermore/script-model/door-walk.json).
if (argv.includes('--verdicts')) {
    const { createRequire } = await import('node:module');
    const model = createRequire(import.meta.url)('../../dist/games/evermore/script-model');
    const strip = (x: Decision) => ({ group: x.group, reason: x.reason, detail: x.detail });
    // A wrong song is one the departure decides: the arrival plays another song after some departure classes
    // than after the others (the last room's song kept). Runs that play the most common song count as right.
    // Comparing with the one exit's vanilla song flagged every exit whose vanilla arrival keeps the last
    // area's song across the border (#21 0x05→0x2b plays 30, the room's own song is 51). door-walk.md §6.2.
    const wrongSong = (rs: any[]) => {
        const ok = rs.filter((r) => r.outcome.status === 'OK');
        const n = new Map<number, number>();
        for (const r of ok) n.set(r.outcome.song, (n.get(r.outcome.song) ?? 0) + 1);
        return ok.length - Math.max(0, ...n.values());
    };
    const verdicts = new Map<number, any>();
    for (const e of graph.edges) {
        const w = exitOf.get(e.id);
        const walkText = !w ? '' : w.departure.fired === 'probe'
            ? (w.arrivalEdgeFired !== e.id ? `took #${w.arrivalEdgeFired}` : (w.arrival?.status ?? 'fired')) + (w.cheats?.length ? ` (${w.cheats.join(', ')})` : '')
            : `not fired (${w.departure.fired}${w.departure.how ? ': ' + w.departure.how : ''})`;
        verdicts.set(e.id, { exit: null, walk: walkText, entrance: null });
    }
    for (const x of decisions) {
        const v = verdicts.get(x.edgeId);
        if (!v) continue;
        if (x.role === 'exit') { v.exit = strip(x); continue; }
        const runs = byArrival.get(x.edgeId) ?? byFixed.get(x.edgeId) ?? [];
        const fixedRuns = byFixed.get(x.edgeId);
        const fixed = fixedRuns ? {
            ok: fixedRuns.filter((r) => r.outcome.status === 'OK').length, runs: fixedRuns.length, musicWrong: wrongSong(fixedRuns),
            fails: [...new Set(fixedRuns.filter((r) => r.outcome.status !== 'OK').map((r) => `${r.outcome.status} after ${r.cls}`))].join('; '),
            plan: fixedWalk?.fixPlans?.[String(x.edgeId)] ?? '',
        } : null;
        v.entrance = { ...strip(x), ok: runs.filter((r) => r.outcome.status === 'OK').length, runs: runs.length, musicWrong: wrongSong(runs), free: x.free ?? null, fixed };
    }
    // A follower (same load_map as its primary) runs the primary's arrival: it shares its entrance verdict.
    // Both kinds: another trigger on the same load_map, and another state branch of the same trigger (#32 → #31).
    for (const x of decisions) {
        if (x.role !== 'exit' || !/^same door as another (edge|branch)$/.test(x.reason)) continue;
        const primary = Number(/#(\d+)/.exec(x.detail)?.[1]);
        const v = verdicts.get(x.edgeId), p = verdicts.get(primary);
        if (v && p?.entrance && !v.entrance) v.entrance = p.entrance;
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
