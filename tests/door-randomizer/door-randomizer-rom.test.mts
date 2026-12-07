// ROM-tier verification for tools/door-randomizer on the real US Secret of Evermore ROM.
// Skips cleanly (exit 0) when no Evermore ROM is present in the ROM library.
// Run: node tests/door-randomizer/door-randomizer-rom.test.mts

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runDoorRandomizer } from '../../tools/door-randomizer/extract.mts';

const require = createRequire(import.meta.url);
const ROM: string | null = require('../../dist/games').romPath('evermore');

if (!ROM) {
    console.log('\ndoor-randomizer ROM test: skipped (no Evermore ROM in ROM library)');
    process.exit(0);
}

const bytes = new Uint8Array(readFileSync(ROM));

console.log('\ndoor-randomizer — real ROM');

// 1. Identity extraction at default offset 0x318000
const extractRes = runDoorRandomizer(bytes, { chaos: false });
assert.strictEqual(extractRes.checksum.valid, true, 'checksum valid');
assert.ok(extractRes.extracted.length > 200, `expected > 200 extracted doors, got ${extractRes.extracted.length}`);
assert.ok(extractRes.verifiedSites >= extractRes.extracted.length);
console.log(
    `  ✓ extract default (0x318000): ${extractRes.extracted.length} doors (${extractRes.verifiedSites} sites), ` +
    `${extractRes.extensionBytesUsed} B used, ${extractRes.skipped.length} skipped`,
);

// 2. Custom extension offset 0x338000
const customRes = runDoorRandomizer(bytes, { offset: '0x338000', chaos: false });
assert.strictEqual(customRes.extensionStartOffset, 0x338000);
assert.strictEqual(customRes.extensionStartBus, 0xB38000);
assert.strictEqual(customRes.extracted.length, extractRes.extracted.length);
console.log(`  ✓ custom offset (0x338000): ${customRes.verifiedExtScripts} relocated scripts verified`);

// 3. Chaos Mode seed 7 (coupled + one-way + cross-act hygiene)
const chaosRes = runDoorRandomizer(bytes, { chaos: true, seed: 7 });
assert.strictEqual(chaosRes.checksum.valid, true);
assert.ok(chaosRes.wiring && chaosRes.wiring.coupledPairs.length > 100, 'expected > 100 symmetric 2-way pairs');
console.log(
    `  ✓ chaos mode (seed 7): ${chaosRes.wiring.coupledPairs.length} bidirectional pairs + ` +
    `${chaosRes.wiring.oneWayLinks.length} one-way exits shuffled & verified`,
);

// 4. Doors kept vanilla by choice (door-exclusions.ts): Dog-only doors and boss rooms, both on by default.
{
    const g = chaosRes.graph;
    const kept = (r: typeof chaosRes, kind: string) => r.excluded.filter((x) => x.kind === kind).map((x) => x.edgeId);
    const vanilla = (r: typeof chaosRes, id: number) => r.wiring!.exitToArrivalEdge.get(id) === id;
    const dog = kept(chaosRes, 'dog_only');
    const boss = kept(chaosRes, 'boss_room');
    assert.ok(dog.length > 20 && boss.length > 20, `expected Dog-only and boss doors kept, got ${dog.length} / ${boss.length}`);
    // An excluded exit keeps its own arrival, unless its room is a detour on a shuffled door (it follows that branch).
    for (const id of [...dog, ...boss]) {
        const lead = chaosRes.detours.get(id);
        assert.ok(lead !== undefined ? chaosRes.wiring!.exitToArrivalEdge.get(id) === chaosRes.wiring!.exitToArrivalEdge.get(lead) : vanilla(chaosRes, id), `excluded door #${id} must keep its own arrival`);
    }
    // The Ebon Keep / Ivor Tower vents (0x71, 0x72 <-> 0x73): the Boy can leave them, never enter; both ways stay.
    const vents = chaosRes.extracted.filter((x) => (x.sourceMap === 0x73) !== (x.targetMap === 0x73) && [0x71, 0x72].includes(x.sourceMap === 0x73 ? x.targetMap : x.sourceMap));
    assert.ok(vents.length >= 10 && vents.every((x) => dog.includes(x.edgeId)), 'every vent door kept vanilla');
    // No shuffled door leads into a boss room.
    const bossRooms = new Set(boss.map((id) => g.edges[id].targetMap).filter((m) => g.rooms.find((r) => r.mapId === m)?.role === 'boss_arena' || [0x3F, 0x58, 0x4A].includes(m)));
    for (const [exit, arr] of chaosRes.wiring!.exitToArrivalEdge) {
        if (exit !== arr) assert.ok(!bossRooms.has(g.edges[arr].targetMap), `shuffled exit #${exit} leads into boss room 0x${g.edges[arr].targetMap.toString(16)}`);
    }
    const open = runDoorRandomizer(bytes, { chaos: true, seed: 7, exclude: { dogOnly: false, bossRooms: false } });
    assert.strictEqual(open.excluded.length, 0);
    assert.ok(open.wiring!.coupledPairs.length > chaosRes.wiring!.coupledPairs.length, 'opting out shuffles more doors');
    console.log(`  ✓ kept vanilla by choice: ${dog.length} Dog-only, ${boss.length} boss-room doors; opt-out shuffles ${open.wiring!.coupledPairs.length} pairs`);
}

// 5. Ebon Keep courtyard 0x5D side gates: the gate a player walks in through is the one its enter script opens.
//    The vanilla exits in 0x5F write `$23b9` = 1 / 2 before load_map; the chaos arrival must write it too.
{
    const g = chaosRes.graph;
    const sideGates = chaosRes.allocations.filter((a) => a.targetMap === 0x5D && a.tileY === 35 && (a.tileX === 6 || a.tileX === 34));
    assert.strictEqual(sideGates.length, 2, 'both side-gate arrivals allocated');
    for (const a of sideGates) {
        const want = a.tileX === 6 ? 1 : 2;
        const vm = require('../../dist/games/evermore/script-vm');
        const patched = new vm.ScriptRom(chaosRes.image);
        const found = [...vm.walk(patched, [a.busAddr], false).instructions.values()]
            .some((ins: unknown) => { const f = vm.facts(ins); return f.k === 'write' && f.addr === 0x23B9 && f.value === want; });
        assert.ok(found, `arrival #${a.arrivalEdgeId} (${g.rooms.find((r) => r.mapId === 0x5D)?.shortName}) must write $23b9 = ${want}`);
    }
    console.log('  ✓ 0x5D side gates: chaos arrivals carry the gate number ($23b9)');
}

// 5b. Pseudo rooms are rooms of their own (script-model/pseudo-rooms.ts): the castle's two sides, the fire pits.
//     One castle trigger is one exit per side; its load_map calls a dispatcher on LOAD_EAST_CASTLE, and an
//     arrival into a side writes the flag, so a shuffled door lands on the side it names.
{
    const vm = require('../../dist/games/evermore/script-vm');
    const patched = new vm.ScriptRom(chaosRes.image);
    const castle = chaosRes.extracted.filter((x) => (x.sourceMap >> 8) === 0x7B || (x.sourceMap >> 8) === 0x7C);
    assert.ok(castle.some((x) => (x.sourceMap & 0xff) === 1) && castle.some((x) => (x.sourceMap & 0xff) === 2), 'castle exits leave from both sides');
    assert.ok(chaosRes.dispatchers.size >= 20, `expected castle dispatchers, got ${chaosRes.dispatchers.size}`);
    for (const [group, bus] of chaosRes.dispatchers) {
        const exits = chaosRes.extracted.filter((x) => x.siteGroup === group);
        const calls = [...vm.walk(patched, [bus], false).instructions.values()].filter((i: { opcode: number }) => i.opcode === 0x29).map((i: { target: number }) => i.target);
        const alloc = new Map(chaosRes.allocations.map((a) => [a.arrivalEdgeId, a.busAddr]));
        for (const x of exits) assert.ok(calls.includes(alloc.get(chaosRes.wiring!.exitToArrivalEdge.get(x.edgeId)!)), `dispatcher of #${x.edgeId} calls its arrival`);
        assert.ok(exits.length >= 2 && exits.some((x) => x.dispatchOn), 'a dispatcher serves several places');
    }
    const writes = (bus: number, addr: number) => [...vm.walk(patched, [bus], false).instructions.values()]
        .map((i: unknown) => vm.facts(i)).filter((f: { k: string; addr?: number }) => (f.k === 'flag' || f.k === 'write') && f.addr === addr);
    for (const a of chaosRes.allocations.filter((a) => (a.targetMap >> 8) === 0x7C)) {
        const w = writes(a.busAddr, 0x22DD).at(-1) as { value: number } | undefined;
        assert.ok(w && w.value === ((a.targetMap & 0xff) === 1 ? 1 : 0), `arrival #${a.arrivalEdgeId} into 0x${a.targetMap.toString(16)} writes its side`);
    }
    for (const a of chaosRes.allocations.filter((a) => (a.targetMap >> 8) === 0x36)) {
        const w = writes(a.busAddr, 0x237D).at(-1) as { value: number } | undefined;
        assert.ok(w && w.value === (a.targetMap & 0xff) - 1, `arrival into the fire pit 0x${a.targetMap.toString(16)} writes its pit`);
    }
    const real = runDoorRandomizer(bytes, { chaos: true, seed: 7, pseudoRooms: false });
    assert.strictEqual(real.dispatchers.size, 0);
    console.log(`  ✓ pseudo rooms: ${castle.length} castle exits by side, ${chaosRes.dispatchers.size} dispatchers, arrivals write their place (real maps: ${real.extracted.length} exits)`);
}

// 6. Music (script-model/door-music.ts, open-problems P4): the village rooms share one song and their doors
//    do not fade it, so a connection between them keeps it playing; a fading door restarts it.
{
    const model = require('../../dist/games/evermore/script-model');
    const vm = require('../../dist/games/evermore/script-vm');
    const rom = new vm.ScriptRom(extractRes.base);
    const g = extractRes.graph;
    assert.strictEqual(model.roomSong(rom, 0x25), 0x12, 'village 0x25 plays song 0x12 behind its CHANGE_MUSIC test');
    assert.strictEqual(model.roomSong(rom, 0x26), 0x12);
    const village = g.edges.find((e) => e.sourceMap === 0x25 && e.targetMap === 0x26 && e.sourceKind === 'step-on')!;
    assert.strictEqual(model.connectionMusic(rom, village, 0x26), 'continue', '0x25 -> 0x26 keeps the song');
    const jungle = g.edges.find((e) => e.sourceMap === 0x25 && e.targetMap === 0x38 && e.sourceKind === 'step-on')!;
    assert.strictEqual(model.connectionMusic(rom, jungle, 0x26), 'restart', 'a door that fades the song restarts it');
    console.log('  ✓ music: same song and no fade keeps it playing, a fade restarts it');
}

// 7. Gates the door walk sets (edge-conditions.ts `set`) and the raptors detour (chaos.ts detourFollowers):
//    0x38's north trigger goes to the raptors fight 0x5c before ACT1_RAPTORS_FOUGHT and to the village after;
//    0x5c's way out lands where the village branch does, so it follows that branch when it is shuffled.
{
    const g = chaosRes.graph;
    const after = g.edges.find((e) => e.sourceMap === 0x38 && e.targetMap === 0x25 && e.sourceKind === 'step-on')!;
    assert.deepStrictEqual(after.preconditions?.[0]?.set, { addr: 0x225F, bit: 6, value: 1 }, 'ACT1_RAPTORS_FOUGHT = 1 opens the village branch');
    const out = g.edges.find((e) => e.sourceMap === 0x5C && e.targetMap === 0x25 && e.sourceKind === 'step-on')!;
    const shuffled = chaosRes.wiring!.exitToArrivalEdge.get(after.id) !== after.id;
    if (shuffled) {
        assert.strictEqual(chaosRes.detours.get(out.id), after.id, 'the raptors exit follows the village branch');
        assert.strictEqual(chaosRes.wiring!.exitToArrivalEdge.get(out.id), chaosRes.wiring!.exitToArrivalEdge.get(after.id));
    }
    console.log(`  ✓ gates: the raptors branch has its write; detour ${shuffled ? 'followed' : 'not needed (branch kept)'}`);
}
