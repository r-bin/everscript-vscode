// Unit tests for tools/door-randomizer (bytecode encoders, offset parser, allocator,
// synthetic 3 MB HiROM extraction, 2-way Chaos Mode involution, and shared-site guards).
// Run: node tests/door-randomizer/door-randomizer.test.mts

import assert from 'node:assert';
import { createRequire } from 'node:module';
import type { Instruction, ScriptRom } from '../../src/games/evermore/script-vm';
import {
    BANK_B0_OOB_END,
    BANK_B0_OOB_START,
    DEFAULT_EXTENSION_OFFSET,
    ExtensionAllocator,
    MB3,
    MB4,
    SAVE_WRAM,
    encodeCallAndEnd,
    encodeMusicFadeOut,
    encodeMusicVolume,
    encodePlayerControl,
    encodeSaveByte,
    encodeSaveFlag,
    encodeSaveWord,
    parseExtensionOffset,
} from '../../tools/door-randomizer/bytecode.mts';
import { runDoorRandomizer } from '../../tools/door-randomizer/extract.mts';
import { buildChaosWiring, buildCrossActHygiene, detourFollowers, encodeArrivalOps } from '../../tools/door-randomizer/chaos.mts';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const { readDerivedMarker } = require('../../dist/games/evermore/derived');

let passed = 0;
let failed = 0;
function test(name: string, fn: () => void): void {
    try {
        fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (e) {
        console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`);
        failed++;
    }
}

const fileOf = (bus: number): number => (((bus >>> 16) & 0x3F) << 16) | (bus & 0xFFFF);

function putU16(buf: Uint8Array, off: number, val: number): void {
    buf[off] = val & 0xFF;
    buf[off + 1] = (val >> 8) & 0xFF;
}

function putU24(buf: Uint8Array, off: number, val: number): void {
    buf[off] = val & 0xFF;
    buf[off + 1] = (val >> 8) & 0xFF;
    buf[off + 2] = (val >> 16) & 0xFF;
}

function buildSyntheticRom(): {
    rom: Uint8Array;
    enterLoadAt: number;
    sharedSubLoadAt: number;
    sharedExcludeLoadAt: number;
    doorSites: Record<string, number>;
} {
    const rom = new Uint8Array(MB3);
    // Script bank header at $92:8000 (file 0x128000):
    // header[0] = 0x0400 (pointer table at $92:8400), header[4] = 0x0120 (globals start at +0x120)
    putU16(rom, 0x128000, 0x0400);
    putU16(rom, 0x128008, 0x0120);

    // Unused rooms point to an empty room blob at $C5:0000 (file 0x050000).
    const EMPTY_BLOB_BUS = 0xC50000;
    for (let r = 0; r < 127; r++) {
        putU24(rom, 0x1FFDE7 + r * 4, EMPTY_BLOB_BUS);
    }

    // Write fused transition global 0x26 (sets IN_ANIMATION=1, TRANSITION_ENTER_DIRECTION=4, fade_out, sleep(16), end)
    const GLOBAL_26_BUS = 0x929F00;
    const global26Bytes = [
        ...encodeSaveFlag(SAVE_WRAM.IN_ANIMATION_ADDR, SAVE_WRAM.IN_ANIMATION_BIT, 1),
        ...encodeSaveWord(SAVE_WRAM.ENTER_DIR_ADDR, 4),
        0x27,             // fade_out
        0xA7, 16,         // sleep(16)
        0x00,             // end
    ];
    rom.set(global26Bytes, fileOf(GLOBAL_26_BUS));
    putU24(rom, 0x128400 + 0x0120 + 0x26 * 3, vm.pack(GLOBAL_26_BUS));

    // Write global 0x00 (FADE_OUT_STOP_MUSIC: music_fade_out, CHANGE_MUSIC=1, fade_out, end)
    const GLOBAL_00_BUS = 0x929E00;
    rom.set([0x59, ...encodeSaveWord(SAVE_WRAM.CHANGE_MUSIC_ADDR, 1), 0x27, 0x00], fileOf(GLOBAL_00_BUS));
    putU24(rom, 0x128400 + 0x0120, vm.pack(GLOBAL_00_BUS));

    let scriptCursor = 0x948000;
    let triggerTableOff = 0;
    const allocScript = (bytes: number[]): number => {
        const bus = scriptCursor;
        rom.set(bytes, fileOf(bus));
        scriptCursor = vm.advance(scriptCursor, bytes.length);
        return bus;
    };
    const addTriggerEntry = (scriptBus: number): number => {
        const id = triggerTableOff;
        triggerTableOff += 3;
        putU24(rom, 0x128400 + id, vm.pack(scriptBus));
        return id;
    };

    // Place a first script pointer at id=0 so tableOffsets() stops quickly if needed.
    const setEnter = (room: number, bytes: number[]): number => {
        const bus = allocScript(bytes);
        putU24(rom, 0x12801B + 5 * room, vm.pack(bus));
        return bus;
    };

    const loadMap = (map: number, x: number, y: number): number[] => [
        0x22, x, y, map & 0xFF, (map >> 8) & 0xFF,
    ];

    // Standard enter script (checks IN_ANIMATION=bit 5 of $22EB, checks CHANGE_MUSIC $238D, sets DOG_FORM_REQUEST=2, PACIFIED=0)
    const stdEnterBytes = [
        0x08, 0x05, 0x9D, 0x04, 0x04, 0x00, // if (IN_ANIMATION) goto +4
        0x20, 10, 10, 0x00,                 // teleport_party(10,10); end
        0x08, 0x09, 0x35, 0x01, 0x02, 0x00, // if (CHANGE_MUSIC) goto +2
        0x33, 0x01,                         // music(1)
        ...encodeSaveWord(SAVE_WRAM.PACIFIED_ADDR, 0),
        0x00,
    ];

    // Rooms used in test (avoiding CUTSCENE_ONLY_MAPS like 0x02):
    // 0x10 <-> 0x11 (pair A: wide 2-rect door in 0x10 + 1-rect door in 0x11)
    // 0x12 <-> 0x13 (pair B: inline HUT_HOUSE_TO_ENTER selector write + load_map)
    // 0x14 -> 0x10 (one-way drop)
    // 0x16 -> 0x11 (one-way drop)
    // 0x17: enter script has an enter_redirect 0x22 (must remain untouched!)
    // 0x18 & 0x1A: two triggers calling the same shared subroutine 0x22 (must be skipped!)
    // 0x19: trigger calling a 0x22 also reachable from room 0x17's enter script (must be skipped!)
    for (const r of [0x10, 0x11, 0x12, 0x13, 0x14, 0x16, 0x18, 0x19, 0x1A]) {
        setEnter(r, stdEnterBytes);
    }

    // Room 0x17 enter script has a direct load_map(0x10, 40, 40)
    const enter17Script = allocScript([
        ...loadMap(0x10, 40, 40),
        0x00,
    ]);
    putU24(rom, 0x12801B + 5 * 0x17, vm.pack(enter17Script));
    const enterLoadAt = enter17Script;

    // Shared subroutine for rooms 0x18 and 0x1A -> shared_load_map_subroutine
    const sharedSubBus = allocScript([
        0xA3, 0x26,
        ...loadMap(0x12, 18, 18),
        0x00,
    ]);
    const sharedSubLoadAt = vm.advance(sharedSubBus, 2);

    // Helper to build a room blob at $C5:(0x1000 + room*0x100)
    const setRoomTriggers = (
        room: number,
        steps: Array<{ x1: number; y1: number; x2: number; y2: number; scriptBus: number }>,
    ) => {
        const blobBus = 0xC51000 + room * 0x100;
        const blobOff = fileOf(blobBus);
        putU24(rom, 0x1FFDE7 + room * 4, blobBus);
        rom[blobOff] = 0;     // originX
        rom[blobOff + 1] = 0; // originY
        rom[blobOff + 2] = 64;
        rom[blobOff + 3] = 64;
        const stepOff = blobOff + 0x0D;
        putU16(rom, stepOff, steps.length * 6);
        let p = stepOff + 2;
        for (const st of steps) {
            const id = addTriggerEntry(st.scriptBus);
            rom[p] = st.y1;
            rom[p + 1] = st.x1;
            rom[p + 2] = st.y2;
            rom[p + 3] = st.x2;
            putU16(rom, p + 4, id);
            p += 6;
        }
        putU16(rom, p, 0); // 0 B-triggers
    };

    const doorSites: Record<string, number> = {};

    // Trigger coords are 16-px tiles (SVG = 2*tile); load_map coords are 8-px tiles (= 2*tile).
    // Pair A: 0x10 (wide 2-rect doorway at 16px (10,10)..(11,11) -> 8px (20,20)) <-> 0x11 (16px (20,20)..(21,21) -> 8px (40,40))
    const s10a = allocScript([0xA3, 0x26, ...loadMap(0x11, 40, 40), 0x00]);
    const s10b = allocScript([0xA3, 0x26, ...loadMap(0x11, 40, 40), 0x00]);
    doorSites['10a'] = vm.advance(s10a, 2);
    doorSites['10b'] = vm.advance(s10b, 2);
    setRoomTriggers(0x10, [
        { x1: 10, y1: 10, x2: 10, y2: 11, scriptBus: s10a },
        { x1: 11, y1: 10, x2: 11, y2: 11, scriptBus: s10b },
    ]);

    const s11 = allocScript([0xA3, 0x26, ...loadMap(0x10, 20, 20), 0x00]);
    doorSites['11'] = vm.advance(s11, 2);
    setRoomTriggers(0x11, [
        { x1: 20, y1: 20, x2: 21, y2: 21, scriptBus: s11 },
    ]);

    // Pair B: 0x12 (16px (5,5)..(6,6) -> 8px (10,10)) <-> 0x13 (16px (15,15)..(16,16) -> 8px (30,30)) with inline HUT_HOUSE_TO_ENTER (0x234B) write
    const hutWriteBytes = encodeSaveByte(0x234B, 7);
    const s12 = allocScript([0xA3, 0x26, ...hutWriteBytes, ...loadMap(0x13, 30, 30), 0x00]);
    doorSites['12_hut'] = vm.advance(s12, 2);
    doorSites['12'] = vm.advance(s12, 2 + hutWriteBytes.length);
    setRoomTriggers(0x12, [
        { x1: 5, y1: 5, x2: 6, y2: 6, scriptBus: s12 },
    ]);

    const s13 = allocScript([0xA3, 0x26, ...loadMap(0x12, 10, 10), 0x00]);
    doorSites['13'] = vm.advance(s13, 2);
    setRoomTriggers(0x13, [
        { x1: 15, y1: 15, x2: 16, y2: 16, scriptBus: s13 },
    ]);

    // One-way drops: 0x14 -> 0x10 (lands far from 0x10's trigger at 8px (60, 60)), 0x16 -> 0x11 (lands at 8px (70, 70))
    const s14 = allocScript([0xA3, 0x26, ...loadMap(0x10, 60, 60), 0x00]);
    doorSites['14'] = vm.advance(s14, 2);
    setRoomTriggers(0x14, [{ x1: 4, y1: 4, x2: 5, y2: 5, scriptBus: s14 }]);

    const s16 = allocScript([0xA3, 0x26, ...loadMap(0x11, 70, 70), 0x00]);
    doorSites['16'] = vm.advance(s16, 2);
    setRoomTriggers(0x16, [{ x1: 8, y1: 8, x2: 9, y2: 9, scriptBus: s16 }]);

    // Shared subroutine conflict: 0x18 and 0x1A both call sharedSubBus -> shared_load_map_subroutine
    const trig18 = allocScript([0x29, vm.pack(sharedSubBus) & 0xFF, (vm.pack(sharedSubBus) >> 8) & 0xFF, (vm.pack(sharedSubBus) >> 16) & 0xFF, 0x00]);
    const trig1A = allocScript([0x29, vm.pack(sharedSubBus) & 0xFF, (vm.pack(sharedSubBus) >> 8) & 0xFF, (vm.pack(sharedSubBus) >> 16) & 0xFF, 0x00]);
    setRoomTriggers(0x18, [{ x1: 2, y1: 2, x2: 3, y2: 3, scriptBus: trig18 }]);
    setRoomTriggers(0x1A, [{ x1: 2, y1: 2, x2: 3, y2: 3, scriptBus: trig1A }]);

    // Room 0x19 calls enter17Script's load_map directly -> shared_with_excluded
    const sharedExcludeLoadAt = enterLoadAt;
    const trig19 = allocScript([0x29, vm.pack(enter17Script) & 0xFF, (vm.pack(enter17Script) >> 8) & 0xFF, (vm.pack(enter17Script) >> 16) & 0xFF, 0x00]);
    setRoomTriggers(0x19, [{ x1: 6, y1: 6, x2: 7, y2: 7, scriptBus: trig19 }]);

    return { rom, enterLoadAt, sharedSubLoadAt, sharedExcludeLoadAt, doorSites };
}

console.log('\ndoor-randomizer — unit');

test('bytecode encoders decode cleanly via ScriptRom', () => {
    const rom = new Uint8Array(MB3);
    const bytes = [
        ...encodeSaveByte(SAVE_WRAM.CURRENCY_ADDR, 9),
        ...encodeSaveWord(SAVE_WRAM.DOG_FORM_ADDR, 12),
        ...encodeSaveFlag(SAVE_WRAM.IN_ANIMATION_ADDR, SAVE_WRAM.IN_ANIMATION_BIT, 1),
        ...encodeMusicVolume(0xFF),
        ...encodeMusicFadeOut(),
        ...encodeCallAndEnd(0xB18000),
    ];
    rom.set(bytes, fileOf(0x948000));
    const sr = new vm.ScriptRom(rom) as ScriptRom;

    let cur = 0x948000;
    const i0 = vm.decodeAt(sr, cur) as Instruction;
    const f0 = vm.facts(i0);
    assert.strictEqual(i0.opcode, 0x10);
    assert.strictEqual(f0.k, 'write');
    assert.strictEqual(f0.width, 1);
    assert.strictEqual(f0.addr, SAVE_WRAM.CURRENCY_ADDR);
    assert.strictEqual(f0.value, 9);

    cur = i0.next;
    const i1 = vm.decodeAt(sr, cur) as Instruction;
    const f1 = vm.facts(i1);
    assert.strictEqual(i1.opcode, 0x17);
    assert.strictEqual(f1.width, 2);
    assert.strictEqual(f1.addr, SAVE_WRAM.DOG_FORM_ADDR);
    assert.strictEqual(f1.value, 12);

    cur = i1.next;
    const i2 = vm.decodeAt(sr, cur) as Instruction;
    const f2 = vm.facts(i2);
    assert.strictEqual(f2.k, 'flag');
    assert.strictEqual(f2.addr, SAVE_WRAM.IN_ANIMATION_ADDR);
    assert.strictEqual(f2.mask, 1 << SAVE_WRAM.IN_ANIMATION_BIT);
    assert.strictEqual(f2.value, 1);

    cur = i2.next;
    const i3 = vm.decodeAt(sr, cur) as Instruction;
    assert.strictEqual(i3.opcode, 0x86);

    cur = i3.next;
    const i4 = vm.decodeAt(sr, cur) as Instruction;
    assert.strictEqual(i4.opcode, 0x59);

    cur = i4.next;
    const i5 = vm.decodeAt(sr, cur) as Instruction;
    assert.strictEqual(i5.opcode, 0x29);
    assert.strictEqual(i5.target, 0xB18000);

    const i6 = vm.decodeAt(sr, i5.next) as Instruction;
    assert.strictEqual(i6.opcode, 0x00);
});

test('parseExtensionOffset parses file & bus offsets and rejects invalid regions', () => {
    assert.deepStrictEqual(parseExtensionOffset(undefined), { fileOffset: DEFAULT_EXTENSION_OFFSET, busAddr: 0xB18000 });
    assert.deepStrictEqual(parseExtensionOffset('0x338123'), { fileOffset: 0x338123, busAddr: 0xB38123 });
    assert.deepStrictEqual(parseExtensionOffset('$B4:9000'), { fileOffset: 0x349000, busAddr: 0xB49000 });
    assert.deepStrictEqual(parseExtensionOffset('$F2:A000'), { fileOffset: 0x32A000, busAddr: 0xB2A000 });

    assert.throws(() => parseExtensionOffset('0x310000')); // lower half
    assert.throws(() => parseExtensionOffset('0x298000')); // inside 3 MB base
    assert.throws(() => parseExtensionOffset('0x408000')); // past 4 MB
});

test('ExtensionAllocator respects bank boundaries and skips $B0 OOB zone', () => {
    const alloc = new ExtensionAllocator(0x30E280);
    // 40 bytes at 0x30E280 would overlap BANK_B0_OOB_START (0x30E293), so it must jump to BANK_B0_OOB_END.
    const r1 = alloc.allocate(new Array(40).fill(0x4D));
    assert.strictEqual(r1.fileOffset, BANK_B0_OOB_END);
    assert.strictEqual(alloc.oobSkips, 1);

    // Near end of bank $B0 (0x30FFFC): 16 bytes cannot cross into $B1:0000; must skip to 0x318000.
    const bankAlloc = new ExtensionAllocator(0x30FFF0);
    const r2 = bankAlloc.allocate(new Array(32).fill(0x4D));
    assert.strictEqual(r2.fileOffset, 0x318000);
    assert.strictEqual(r2.busAddr, 0xB18000);
    assert.strictEqual(bankAlloc.bankSkips, 1);
});

test('synthetic ROM: extract mode relocates exits, preserves wide doorways, and skips shared/excluded 0x22', () => {
    const { rom, enterLoadAt, doorSites } = buildSyntheticRom();
    const res = runDoorRandomizer(rom, { offset: '0x328000', chaos: false });

    assert.strictEqual(res.image.length, MB4);
    assert.strictEqual(res.image[0xFFD7], 0x0C);
    assert.strictEqual(res.checksum.valid, true);
    const marker = readDerivedMarker(res.image);
    assert.strictEqual(marker?.kind, 'door-randomizer');
    assert.strictEqual(res.extensionStartOffset, 0x328000);
    assert.strictEqual(res.extensionStartBus, 0xB28000);

    // Rooms 0x10..0x16 should all extract cleanly (6 logical edges; 0x10 has 2 sites).
    assert.strictEqual(res.extracted.length, 6);
    assert.strictEqual(res.verifiedSites, 7);

    // Excluded enter-script load_map must remain 0x22 untouched.
    assert.strictEqual(res.image[fileOf(enterLoadAt)], 0x22);

    // Shared subroutine & shared-with-excluded must be skipped.
    assert.ok(res.skipped.some((s) => s.reason === 'shared_with_excluded'));
    assert.ok(res.skipped.some((s) => s.reason === 'shared_load_map_subroutine'));

    // Both sites of wide door 0x10 must be patched to 0x29 ... 0x00 and point to the SAME extension script.
    const patchedRom = new vm.ScriptRom(res.image) as ScriptRom;
    const c10a = vm.decodeAt(patchedRom, doorSites['10a']) as Instruction;
    const c10b = vm.decodeAt(patchedRom, doorSites['10b']) as Instruction;
    assert.strictEqual(c10a.opcode, 0x29);
    assert.strictEqual(c10b.opcode, 0x29);
    assert.strictEqual(c10a.target, c10b.target);
    assert.ok((c10a.target ?? 0) >= 0xB28000);
    assert.strictEqual(res.image[fileOf(doorSites['10a']) + 4], 0x00);

    // Inline HUT_HOUSE_TO_ENTER write in 0x12 should have been safely NOPed in place and moved to extension.
    assert.strictEqual(res.image[fileOf(doorSites['12_hut'])], 0x4D);
    const ex12 = res.extracted.find((e) => e.sourceMap === 0x12)!;
    assert.ok(ex12.noppedPreps.length >= 1);
    const c12 = vm.decodeAt(patchedRom, doorSites['12']) as Instruction;
    const extWalk = vm.walk(patchedRom, [c12.target!], false);
    assert.ok([...extWalk.instructions.values()].some((ins: Instruction) => {
        const f = vm.facts(ins);
        return f.k === 'write' && f.addr === 0x234B && f.value === 7;
    }));
});

test('synthetic ROM: Chaos Mode maintains 2-way bidirectional involution and cross-act hygiene', () => {
    const { rom, doorSites } = buildSyntheticRom();
    const res1 = runDoorRandomizer(rom, { chaos: true, seed: 42 });
    const res2 = runDoorRandomizer(rom, { chaos: true, seed: 42 });

    // Deterministic output for identical seed.
    assert.strictEqual(Buffer.compare(Buffer.from(res1.image), Buffer.from(res2.image)), 0);
    assert.ok(res1.wiring);
    assert.strictEqual(res1.wiring.coupledPairs.length, 2); // 4 paired doorways -> 2 randomized pairs
    assert.strictEqual(res1.wiring.oneWayLinks.length, 2);  // 2 one-way drops -> deranged with each other

    // Check every coupled pair (X, Y): entering X lands in Y.sourceMap, and leaving Y lands back in X.sourceMap!
    const patchedRom = new vm.ScriptRom(res1.image) as ScriptRom;
    const byId = new Map(res1.extracted.map((e) => [e.edgeId, e]));
    for (const pair of res1.wiring.coupledPairs) {
        const x = byId.get(pair.doorA)!;
        const y = byId.get(pair.doorB)!;
        // Must not keep vanilla pairing when >= 2 pairs exist.
        assert.notStrictEqual(x.pairedEdgeId, y.edgeId);

        const xCall = vm.decodeAt(patchedRom, x.callSites[0].changeMapAt) as Instruction;
        const yCall = vm.decodeAt(patchedRom, y.callSites[0].changeMapAt) as Instruction;
        const xWalk = vm.walk(patchedRom, [xCall.target!], false);
        const yWalk = vm.walk(patchedRom, [yCall.target!], false);

        const xLoad = [...xWalk.instructions.values()].map((i: Instruction) => vm.facts(i)).find((f) => f.k === 'changeMap');
        const yLoad = [...yWalk.instructions.values()].map((i: Instruction) => vm.facts(i)).find((f) => f.k === 'changeMap');
        assert.strictEqual(xLoad.map, y.sourceMap);
        assert.strictEqual(yLoad.map, x.sourceMap);
    }

    // One-way drops (0x14 -> 0x10 and 0x16 -> 0x11) must be deranged to each other's destination.
    const c14 = vm.decodeAt(patchedRom, doorSites['14']) as Instruction;
    const w14 = vm.walk(patchedRom, [c14.target!], false);
    const load14 = [...w14.instructions.values()].map((i: Instruction) => vm.facts(i)).find((f) => f.k === 'changeMap');
    assert.strictEqual(load14.map, 0x11);

    // Cross-act hygiene: extension scripts emit PACIFIED / MAP_PALETTE / music_volume when missing.
    assert.ok(res1.allocations.some((a) => a.hygieneBytesLength > 0));
    assert.strictEqual(res1.spoiler.length, 6);
});

test('cross-act hygiene writes the arrival\'s own walk-in direction, not 0', () => {
    // The door walk (docs/door-randomizer/door-walk.md §4.1): an arrival without its own
    // TRANSITION_ENTER_DIRECTION inherits the departure's; 0 strands the player on the return trigger.
    const room = { act: 'Antiqua', checksChangeMusic: false, invariants: { setsDogBreed: true, setsCurrency: true, setsPacified: true } } as never;
    const none = { hasEnterDir: false, hasChangeMusic: true, hasMusicVolume: true, hasMapPalette: true, hasDogForm: true, hasCurrency: true, hasPacified: true };
    assert.deepStrictEqual(buildCrossActHygiene(room, none, 3), encodeSaveWord(SAVE_WRAM.ENTER_DIR_ADDR, 3));
    assert.deepStrictEqual(buildCrossActHygiene(room, none, null), encodeSaveWord(SAVE_WRAM.ENTER_DIR_ADDR, 0));
    assert.deepStrictEqual(buildCrossActHygiene(room, { ...none, hasEnterDir: true }, 3), []);
});

test('door contract: exit part, entrance part, missing and stale commands, measured verdicts win', () => {
    // docs/door-randomizer/door-contract.md. Facts are stubbed per address; no ROM.
    const model = require('../../dist/games/evermore/script-model');
    const room = {
        mapId: 0x41, act: 'Prehistoria', actState: { dogForm: 2, currency: 0 }, checksInAnimation: true, checksChangeMusic: true, startsMusic: false,
        selectorCellsRead: ['9035'], invariants: { setsDogBreed: true, setsCurrency: false, setsPacified: true, setsMusicVolume: false },
    };
    const edge = { id: 7, sourceMap: 0x25, targetMap: 0x41, shufflePool: 'coupled_door', enterDirection: 4 };
    const ees = {
        exitScript: [
            { line: 0, addr: 0x100, indent: 0, text: 'TRANSITION_ENTER_DIRECTION = 4;', role: 'prep', note: 'from PREPARE' },
            { line: 1, addr: 0x200, indent: 0, text: 'load_map(X, 1, 2);', role: 'prep' },
        ],
        blockLines: [{ line: 0, addr: 0x300, indent: 0, text: 'call_id(PREPARE);', role: 'anim' }],
    };
    const facts: Record<number, unknown> = {
        0x100: { opcode: 0x17, fact: { k: 'write', area: 'save', addr: 0x238F, width: 2, value: 4, expr: null } },
        0x200: { opcode: 0x22, fact: { k: 'changeMap', map: 0x41, word: null, x: 1, y: 2 } },
        0x300: { opcode: 0xA3, fact: { k: 'call', target: null, global: 0x1B, trigger: null, args: 0, back: false } },
    };
    const c = model.buildDoorContract(edge, ees, room, null, (a: number) => facts[a] ?? null, (cell: string) => `cell ${cell}`);
    const st = (k: string) => c.items.find((i: { key: string }) => i.key === k)?.status;
    assert.strictEqual(st('in_animation'), 'missing', 'the room checks IN_ANIMATION, nothing sets it');
    assert.strictEqual(st('direction'), 'set');
    assert.strictEqual(st('music'), 'added', 'hygiene restarts the music');
    assert.strictEqual(st('dog_form'), 'na', 'the room sets its own dog');
    assert.strictEqual(st('currency'), 'added');
    assert.strictEqual(c.items.find((i: { key: string }) => i.key === 'selector').status, 'stale');
    assert.deepStrictEqual(c.entrancePart.map((l: { origin: string }) => l.origin).slice(-3), ['missing', 'prep', 'load']);
    assert.strictEqual(c.exitPart.length, 1);
    assert.ok(c.exitPart[0].note?.includes('copied into the entrance'));
    assert.strictEqual(c.compat, 'fixable');
    // The walk proved the entrance after every departure: stale reads no longer count, the missing command still does.
    const keep = { exit: { group: 'keep', reason: 'door', detail: '' }, walk: 'OK', entrance: { group: 'keep', reason: 'entrance', detail: '', ok: 9, runs: 9, musicWrong: 0 } };
    const proven = model.buildDoorContract(edge, ees, { ...room, checksInAnimation: false }, keep, (a: number) => facts[a] ?? null, String);
    assert.strictEqual(proven.compat, 'ok');
    const trapped = { ...keep, entrance: { ...keep.entrance, group: 'fix', reason: 'trapped landing: move it or walk in further', ok: 0 } };
    assert.strictEqual(model.buildDoorContract(edge, ees, room, trapped, (a: number) => facts[a] ?? null, String).compat, 'broken');
    assert.strictEqual(model.doorCompat({ ...edge, shufflePool: 'self_loop' }, [], null).compat, 'not_door');
});

test('door fixes: chaos commands per entrance, landing overrides, vanilla locks, the fix test decides', () => {
    // docs/door-randomizer/door-fixes.md. No ROM: rom null leaves the carry out.
    const model = require('../../dist/games/evermore/script-model');
    const room = { mapId: 0x41, act: 'Prehistoria', checksInAnimation: true, checksChangeMusic: false, startsMusic: true, invariants: null };
    const edge = { id: 7, sourceMap: 0x25, targetMap: 0x41, shufflePool: 'coupled_door', enterDirection: 0x0D, tileX: 10, tileY: 20, sourceKind: 'step-on' };
    const ent = (reason: string, extra = {}) => ({ exit: { group: 'keep', reason: 'door', detail: '' }, walk: 'OK', entrance: { group: 'fix', reason, detail: '', ok: 3, runs: 9, musicWrong: 0, ...extra } });
    const graph = { edges: [edge, { ...edge, id: 8, tileX: 30, tileY: 20, enterDirection: 2 }], rooms: [] };
    const verdicts = new Map([[8, { exit: null, walk: '', entrance: { group: 'keep', reason: 'entrance', detail: '', ok: 9, runs: 9, musicWrong: 0 } }]]);
    const ctx = { rom: null, graph, verdicts, cellName: (c: string) => `cell ${c}` };
    const plan = (v: unknown, prep = { inAnim: null, cells: new Set<string>() }) => model.planDoorFix(edge, room, prep, v, ctx);

    const a = plan(ent('Dog-only entrance'));
    assert.deepStrictEqual(a.ops.map((o: { kind: string }) => o.kind), ['flag', 'control'], 'IN_ANIMATION = 1, then player_control(dog)');
    assert.strictEqual(a.ops[1].who, 'dog');
    assert.deepStrictEqual(plan(ent('Boy-only entrance')).ops.map((o: { kind: string; value?: number }) => `${o.kind}${o.value ?? ''}`), ['flag1', 'flag0', 'control'], 'the Boy rejoins before he gets control');
    assert.strictEqual(plan(ent('x'), { inAnim: 1, cells: new Set() }).ops.length, 0, 'the prep sets IN_ANIMATION itself');

    const short = plan(ent('trapped landing: move it or walk in further', { free: { dir: 'UP', px: 21 } }));
    assert.deepStrictEqual([short.landing.tileX, short.landing.tileY, short.landing.enterDirection], [10, 20, 4], 'short walk-in 0x0D becomes the long north (4)');
    const moved = model.planDoorFix({ ...edge, enterDirection: 2 }, room, { inAnim: 1, cells: new Set() }, ent('trapped landing: move it or walk in further', { free: { dir: 'LEFT', px: 17 } }), ctx);
    assert.deepStrictEqual([moved.landing.tileX, moved.landing.tileY], [8, 20], 'one tile (2 units) toward the free way');
    assert.ok(moved.ops.some((o: { kind: string; addr?: number; value?: number }) => o.kind === 'word' && o.addr === 0x238F && o.value === 2), 'the walk-in is written after the prep');
    const borrowed = model.planDoorFix({ ...edge, enterDirection: 2 }, room, { inAnim: 1, cells: new Set() }, ent('lands on a trigger'), ctx);
    assert.deepStrictEqual([borrowed.landing.tileX, borrowed.landing.enterDirection], [30, 2], 'the proven landing of #8');
    const nowhere = model.planDoorFix({ ...edge, enterDirection: 2 }, room, { inAnim: 1, cells: new Set() }, ent('lands on a trigger'), { ...ctx, verdicts: new Map() });
    assert.ok(nowhere.vanilla, 'no safe landing in the room: kept vanilla');

    const scene = { exit: { group: 'keep', reason: 'door', detail: '' }, walk: '', entrance: { group: 'cutscene', reason: 'no control after arriving', detail: '', ok: 0, runs: 9, musicWrong: 0 } };
    assert.ok(plan(scene).vanilla);
    assert.strictEqual(model.doorCompat(edge, [], scene, plan(scene)).compat, 'vanilla');

    // Compat follows the fix test of the current plan: untested is fixable, passed is ok, a test of another
    // plan does not count, and a plan that failed with nothing left to try is kept vanilla.
    const v = ent('Dog-only entrance');
    assert.strictEqual(model.doorCompat(edge, [], v, plan(v)).compat, 'fixable');
    const passed = ent('Dog-only entrance', { fixed: { ok: 9, runs: 9, musicWrong: 0, fails: '', plan: plan(v).notes.join('; ') } });
    assert.strictEqual(model.doorCompat(edge, [], passed, plan(passed)).compat, 'ok');
    // A plan that passed every run is kept even when the verdicts moved on (no oscillation between rounds).
    const other = ent('Dog-only entrance', { fixed: { ok: 9, runs: 9, musicWrong: 0, fails: '', plan: 'IN_ANIMATION = 1' } });
    assert.strictEqual(plan(other).notes.join('; '), 'IN_ANIMATION = 1', 'the passed plan comes back');
    assert.strictEqual(model.doorCompat(edge, [], other, plan(other)).compat, 'ok');
    const later = ent('trapped landing: move it or walk in further', { free: { dir: 'UP', px: 21 }, fixed: { ok: 9, runs: 9, musicWrong: 0, fails: '', plan: 'IN_ANIMATION = 1; land at (30, 20) walking in 2: the landing of #8, 10 tiles away, which works after any exit' } });
    assert.deepStrictEqual([plan(later).landing.tileX, plan(later).landing.enterDirection], [30, 2], 'a passing later landing strategy is not replaced by the first one');
    const unknown = ent('Dog-only entrance', { fixed: { ok: 9, runs: 9, musicWrong: 0, fails: '', plan: 'IN_ANIMATION = 1; something else' } });
    assert.strictEqual(model.doorCompat(edge, [], unknown, plan(unknown)).compat, 'fixable', 'a passed plan that cannot be rebuilt does not count');
    const failed = ent('Dog-only entrance', { fixed: { ok: 7, runs: 9, musicWrong: 0, fails: 'NO_CONTROL after x', plan: plan(v).notes.join('; ') } });
    assert.strictEqual(model.doorCompat(edge, [], failed, plan(failed)).compat, 'vanilla');
    // Without a fix context the contract is the static one: IN_ANIMATION stays missing.
    assert.strictEqual(model.planDoorFix(edge, room, { inAnim: null, cells: new Set() }, null, null).ops.length, 1);
});

test('chaos wiring: kept-vanilla edges and their coupled partners keep their own arrivals', () => {
    const edges = [0, 1, 2, 3, 4, 5].map((id) => ({ id, bidirectional: true, pairedEdgeId: id ^ 1 }));
    const w = buildChaosWiring([0, 1, 2, 3, 4, 5], { edges } as never, 7, new Set([2]));
    assert.strictEqual(w.exitToArrivalEdge.get(2), 2);
    assert.strictEqual(w.exitToArrivalEdge.get(3), 3, 'the partner of a locked doorway stays vanilla too');
    assert.ok(!w.coupledPairs.some((p) => [2, 3].includes(p.doorA) || [2, 3].includes(p.doorB)));
});

test('detour room: a kept exit landing where a shuffled sibling branch lands follows that branch', () => {
    // 0x38's north trigger: #218 → raptors 0x5c (boss, kept) before the fight, #219 → village after;
    // 0x5c's exit #406 lands where #219 does. #219 is shuffled to #9's arrival.
    const e = (id: number, sourceMap: number, targetMap: number, tileX: number, tileY: number, trig: number, pairedEdgeId: number | null = null) =>
        ({ id, sourceMap, targetMap, tileX, tileY, sourceKind: 'step-on', triggerIndices: [trig], pairedEdgeId });
    const edges: Record<number, object> = {
        218: e(218, 0x38, 0x5c, 29, 51, 0), 219: e(219, 0x38, 0x25, 89, 115, 0),
        406: e(406, 0x5c, 0x25, 89, 115, 0), 407: e(407, 0x5c, 0x38, 98, 11, 1, 218),
        500: e(500, 0x10, 0x25, 89, 115, 3),
    };
    const graph = { edges: Object.assign([], edges) } as never;
    const ids = [218, 219, 406, 407, 500];
    const wiring = new Map([[218, 218], [219, 9], [406, 406], [407, 407], [500, 500]]);
    assert.deepStrictEqual([...detourFollowers(graph, ids, wiring)], [[406, 219]]);
    assert.strictEqual(detourFollowers(graph, ids, new Map([...wiring, [219, 219]])).size, 0, 'nothing to follow when the branch stays');
});

test('music: a connection keeping its song drops the restart and holds CHANGE_MUSIC after the prep', () => {
    const model = require('../../dist/games/evermore/script-model');
    const room = { act: 'Other', checksChangeMusic: true, invariants: { setsDogBreed: true, setsCurrency: true, setsPacified: true } };
    const w = { hasEnterDir: true, hasChangeMusic: false, hasMusicVolume: true, hasMapPalette: true, hasDogForm: true, hasCurrency: true, hasPacified: true };
    assert.deepStrictEqual(buildCrossActHygiene(room as never, w, 3), [...encodeMusicFadeOut(), ...encodeSaveWord(SAVE_WRAM.CHANGE_MUSIC_ADDR, 1)]);
    assert.deepStrictEqual(buildCrossActHygiene(room as never, w, 3, 'continue'), []);
    assert.deepStrictEqual(model.musicContinueOps(room).map((o: { addr: number; value: number }) => [o.addr, o.value]), [[0x238D, 0]]);
    assert.deepStrictEqual(model.musicContinueOps({ ...room, checksChangeMusic: false }), []);
});

test('arrival ops encode: IN_ANIMATION flag, player_control, word', () => {
    assert.deepStrictEqual(encodePlayerControl('dog'), [0x98, 0xD1]);
    assert.deepStrictEqual(encodePlayerControl('boy'), [0x98, 0xD0]);
    assert.deepStrictEqual(encodeArrivalOps([
        { kind: 'flag', addr: 0x22EB, bit: 5, value: 1, text: '', item: 'in_animation' },
        { kind: 'control', who: 'dog', text: '', item: 'character' },
    ] as never), [...encodeSaveFlag(0x22EB, 5, 1), 0x98, 0xD1]);
});

test('seed view: a connection is proven only by its exit walk and its arrival walked with exactly its workarounds', () => {
    const { proveConnection } = require('../../dist/games/evermore/door-randomizer');
    const exitOk = { exit: { group: 'keep', reason: 'door', detail: '' }, walk: 'OK', entrance: null };
    const arrival = (fixed: object | null, group = 'fix', reason = 'trapped landing') =>
        ({ exit: null, walk: 'OK', entrance: { group, reason, detail: '', ok: 9, runs: 9, musicWrong: 0, fixed } });
    const fix = { ops: [{ kind: 'flag', addr: 0x22EB, bit: 5, value: 1, text: 'IN_ANIMATION = True;', item: 'in_animation' }], landing: null, vanilla: null, notes: ['IN_ANIMATION = 1'] };
    assert.strictEqual(proveConnection(exitOk, arrival({ ok: 9, runs: 9, musicWrong: 0, fails: '', plan: 'IN_ANIMATION = 1' }), fix).proof, 'proven');
    assert.strictEqual(proveConnection(exitOk, arrival({ ok: 9, runs: 9, musicWrong: 0, fails: '', plan: 'another plan' }), fix).proof, 'untested', 'a test of another plan does not count');
    assert.strictEqual(proveConnection(exitOk, arrival({ ok: 7, runs: 9, musicWrong: 0, fails: 'dog', plan: 'IN_ANIMATION = 1' }), fix).proof, 'failed');
    assert.strictEqual(proveConnection(exitOk, arrival(null, 'keep', 'OK'), null).proof, 'proven', 'no workaround needed and walked');
    assert.strictEqual(proveConnection(exitOk, arrival(null), null).proof, 'failed', 'the walk saw the bare arrival fail');
    assert.strictEqual(proveConnection(null, arrival(null, 'keep', 'OK'), null).proof, 'unmeasured', 'an exit nobody walked proves nothing');
    assert.strictEqual(proveConnection(exitOk, null, null).proof, 'unmeasured');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
