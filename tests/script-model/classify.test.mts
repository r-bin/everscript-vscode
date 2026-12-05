// Unit tests for src/games/evermore/script-model script classification (reason inference,
// guard & memory profiling, per-line usage, exit decomposition, wide doorway grouping,
// entrance deduplication, and enter-script invariants).
// Run: node tests/script-model/classify.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';
import type { Expression, Instruction, Operand, Term } from '../../src/games/evermore/script-vm';
import type {
    ScriptTriggerMeta, Step, TransitionGlobalInfo,
} from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');

let nextAddr = 0x948000;
function makeIns(opcode: number, operands: Operand[], target: number | null = null): Instruction {
    const addr = nextAddr;
    nextAddr += 4;
    const spec = vm.OPCODES.get(opcode);
    assert(spec, `missing opcode 0x${opcode.toString(16)}`);
    return { address: addr, opcode, spec, size: 4, operands, next: addr + 4, target, flow: spec.flow };
}

function expr(...terms: Term[]): Expression {
    return { address: 0x949000, size: 2, terms };
}
function term(subOp: number, value?: number): Term {
    const spec = vm.SUB_OPS.get(subOp);
    assert(spec, `missing subOp 0x${subOp.toString(16)}`);
    return value === undefined ? { subOp, spec } : { subOp, spec, value };
}
const opU8 = (v: number): Operand => ({ k: 'u8', value: v });
const opU16 = (v: number): Operand => ({ k: 'u16', value: v });
const opE = (...terms: Term[]): Operand => ({ k: 'E', expr: expr(...terms) });
const opR16 = (t: number): Operand => ({ k: 'r16', value: 0, target: t });

const toSteps = (list: Instruction[]): Step[] => list.map((ins) => ({ ins, fact: vm.facts(ins), depth: 0 }));
const meta = (kind: ScriptTriggerMeta['kind'], index = 0, mapId = 0x25, rect?: ScriptTriggerMeta['rect']): ScriptTriggerMeta => ({
    mapId, mapName: `Room 0x${mapId.toString(16)}`, kind, index, entry: 0x948000, ...(rect ? { rect } : {}),
});

// 1. Sniff spot (loot_sniff) with already-taken flag
{
    const flagWord = 0x1D4;
    const ins = [
        makeIns(0x08, [opE(term(0x05, flagWord)), opR16(0x948020)], 0x948020),
        makeIns(0x18, [opU16(0x2391 - vm.SAVE_AREA), opE(term(0x04, 0x0214))]),
        makeIns(0x17, [opU16(0x2395 - vm.SAVE_AREA), opU16(0x14)]),
        makeIns(0xA3, [opU8(0x39)]),
        makeIns(0x0C, [opU16(flagWord), opE(term(0x05, (0x22EA - vm.SAVE_AREA) * 8))]),
        makeIns(0x00, []),
    ];
    const p = model.classifyInstructions(meta('b-trigger', 0), ins, [toSteps(ins)]);
    assert.strictEqual(p.reason, 'loot_sniff');
    assert.strictEqual(p.confidence, 'high');
    assert(p.guards.alreadyTakenFlag !== null);
    assert(p.memory.saveWrites.some((w: { addr: number; role: string }) => w.addr === 0x2391 && w.role === 'loot'));
}

// 2. Gourd / chest (loot_container)
{
    const ins = [
        makeIns(0x08, [opE(term(0x05, 0x40A)), opR16(0x948020)], 0x948020),
        makeIns(0x18, [opU16(0x2391 - vm.SAVE_AREA), opE(term(0x04, 0x0203))]),
        makeIns(0x17, [opU16(0x2395 - vm.SAVE_AREA), opU16(0x0C)]),
        makeIns(0xA3, [opU8(0x3A)]),
        makeIns(0x0C, [opU16(0x40A), opE(term(0x05, (0x22EA - vm.SAVE_AREA) * 8))]),
        makeIns(0x00, []),
    ];
    const p = model.classifyInstructions(meta('b-trigger', 1), ins, [toSteps(ins)]);
    assert.strictEqual(p.reason, 'loot_container');
}

// 3. Clean exit door + 4-way decomposition with per-line phases
const globals = new Map<number, TransitionGlobalInfo>([
    [0x00, { id: 0x00, name: 'FADE_OUT_STOP_MUSIC', stopsMusic: true, startsMusic: false, setsInAnimation: false, enterDirection: null, fadesOut: false, isPrepareRoomChange: false }],
    [0x26, { id: 0x26, name: 'PREPARE_NORTH_OUTDOOR_INDOOR', stopsMusic: false, startsMusic: false, setsInAnimation: true, enterDirection: 2, fadesOut: true, isPrepareRoomChange: true }],
]);
{
    const ins = [
        makeIns(0x2A, [opE(term(0x52))]),
        makeIns(0x5C, [opE(term(0x33)), opE(term(0x31))]),
        makeIns(0x30, [opU8(0x46)]),
        makeIns(0xA7, [opU8(8)]),
        makeIns(0xA3, [opU8(0x26)]),
        makeIns(0x14, [opU16(0x234B - vm.SAVE_AREA), opE(term(0x31))]),
        makeIns(0x22, [opU8(202), opU8(83), opU16(0x7D)]),
    ];
    const m = meta('step-on', 4, 0x7B, { x1: 97, y1: 99, x2: 99, y2: 100 });
    const p = model.classifyInstructions(m, ins, [toSteps(ins)]);
    assert.strictEqual(p.reason, 'exit_door');
    const dec = model.decomposeExitPaths(m, [toSteps(ins)], globals);
    assert.strictEqual(dec.length, 1);
    assert.strictEqual(dec[0].splitClean, true);
    assert.strictEqual(dec[0].enterDirection, 2);
    assert.strictEqual(dec[0].selectorWrites[0].addr, 0x234B);
    assert.strictEqual(dec[0].selectorWrites[0].value, 1);
    assert(dec[0].sourcePreamble.length >= 4);
    assert.strictEqual(dec[0].departure.length, 1);
    assert.strictEqual(dec[0].destinationPrep.length, 2);
    assert.strictEqual(dec[0].linePhases.length, ins.length);
    assert.strictEqual(dec[0].linePhases.find((lp: { addr: number }) => lp.addr === ins[4].address)?.phase, 'departure');
    assert.strictEqual(dec[0].linePhases.find((lp: { addr: number }) => lp.addr === ins[5].address)?.phase, 'destination_prep');
    assert.strictEqual(dec[0].linePhases.find((lp: { addr: number }) => lp.addr === ins[6].address)?.phase, 'destination_prep');
}

// 4. Conditional exit, cutscene transition, special b-trigger exit
{
    const condExit = [
        makeIns(0x09, [opE(term(0x07, 0x234D - vm.SAVE_AREA), term(0x29), term(0x33), term(0x22)), opR16(0x948010)], 0x948010),
        makeIns(0x22, [opU8(77), opU8(110), opU16(0x69)]),
        makeIns(0x22, [opU8(63), opU8(74), opU16(0x69)]),
    ];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 1, 0x35), condExit, [toSteps(condExit)]).reason, 'exit_conditional');

    const cutTrans = [
        makeIns(0x81, []),
        makeIns(0x51, [opU16(0x06E1)]),
        makeIns(0x22, [opU8(7), opU8(77), opU16(0x41)]),
    ];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 9), cutTrans, [toSteps(cutTrans)]).reason, 'cutscene_transition');

    const ductExit = [
        makeIns(0x09, [opE(term(0x52), term(0x29), term(0x51), term(0x22)), opR16(0x948010)], 0x948010),
        makeIns(0x17, [opU16(0x24FD - vm.SAVE_AREA), opU16(3)]),
        makeIns(0x22, [opU8(15), opU8(17), opU16(0x48)]),
    ];
    const dp = model.classifyInstructions(meta('b-trigger', 0, 0x47), ductExit, [toSteps(ductExit)]);
    assert.strictEqual(dp.reason, 'exit_special');
    assert.strictEqual(dp.guards.characterGate, 'dog-only');
}

// 5. Remaining script reasons (enter, enter_redirect, shop, save, cutscene, dialog, puzzle, noop, other)
{
    const enterIns = [makeIns(0x08, [opE(term(0x05, (0x22EB - vm.SAVE_AREA) * 8 + 5)), opR16(0x948010)], 0x948010), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('enter', -1), enterIns, [toSteps(enterIns)]).reason, 'enter');

    const redirectIns = [makeIns(0x22, [opU8(10), opU8(10), opU16(0x01)])];
    assert.strictEqual(model.classifyInstructions(meta('enter', -1), redirectIns, [toSteps(redirectIns)]).reason, 'enter_redirect');

    const shopIns = [makeIns(0x8A, [opE(term(0x31))]), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('b-trigger', 2), shopIns, [toSteps(shopIns)]).reason, 'shop_or_trade');

    const saveIns = [makeIns(0x8C, [opU16(0)]), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('b-trigger', 3), saveIns, [toSteps(saveIns)]).reason, 'save_point');

    const cutIns = [makeIns(0x81, []), makeIns(0xBA, [opU8(1), opU8(5), opU8(5)]), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 5), cutIns, [toSteps(cutIns)]).reason, 'cutscene');

    const dlgIns = [makeIns(0x51, [opU16(0x100)]), makeIns(0x55, []), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('b-trigger', 4), dlgIns, [toSteps(dlgIns)]).reason, 'dialog');

    const puzIns = [makeIns(0x5C, [opE(term(0x31)), opE(term(0x32))]), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 6), puzIns, [toSteps(puzIns)]).reason, 'puzzle_or_switch');

    const noopIns = [makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 7), noopIns, [toSteps(noopIns)]).reason, 'noop');

    const otherIns = [makeIns(0x11, [opU16(0x2834 - vm.TEMP_AREA), opE(term(0x31))]), makeIns(0x00, [])];
    assert.strictEqual(model.classifyInstructions(meta('step-on', 8), otherIns, [toSteps(otherIns)]).reason, 'other');
}

// 6. Wide doorway grouping & entrance coordinate collision detection (0x48 Metroplex pattern)
{
    const mkExit = (src: number, idx: number, rect: ScriptTriggerMeta['rect'], target: number, x: number, y: number, sector?: number) => {
        const ins = [
            ...(sector !== undefined ? [makeIns(0x17, [opU16(0x24FD - vm.SAVE_AREA), opU16(sector)])] : []),
            makeIns(0x22, [opU8(x), opU8(y), opU16(target)]),
        ];
        return model.decomposeExitPaths(meta('step-on', idx, src, rect), [toSteps(ins)], globals);
    };
    const wideA = mkExit(0x25, 0, { x1: 10, y1: 10, x2: 11, y2: 11 }, 0x41, 7, 77);
    const wideB = mkExit(0x25, 1, { x1: 12, y1: 10, x2: 13, y2: 11 }, 0x41, 7, 77);
    const duct1 = mkExit(0x47, 0, { x1: 20, y1: 20, x2: 22, y2: 22 }, 0x48, 15, 17, 1);
    const duct2 = mkExit(0x43, 0, { x1: 30, y1: 30, x2: 32, y2: 32 }, 0x48, 15, 17, 2);

    const groups = model.groupWideDoorways([...wideA, ...wideB, ...duct1, ...duct2]);
    assert.strictEqual(groups.length, 3, 'adjacent wide doorway merges into 1 group');
    assert.deepStrictEqual(groups[0].triggerIndices, [0, 1]);

    const entrances = model.extractEntrances([...wideA, ...wideB, ...duct1, ...duct2]);
    assert.strictEqual(entrances.length, 3);
    assert.strictEqual(entrances[0].coordCollision, false);
    assert.strictEqual(entrances[1].coordCollision, true, 'identical (0x48, 15, 17) with different DUCT_ENTRANCE_SECTOR_ID flags collision');
    assert.strictEqual(entrances[2].coordCollision, true);
}

// 7. Enter script invariant audit
{
    const ins = [
        makeIns(0x08, [opE(term(0x05, (0x22EB - vm.SAVE_AREA) * 8 + 5)), opR16(0x948010)], 0x948010),
        makeIns(0x09, [opE(term(0x09, 0x238D - vm.SAVE_AREA)), opR16(0x948014)], 0x948014),
        makeIns(0x09, [opE(term(0x07, 0x234B - vm.SAVE_AREA), term(0x29), term(0x31), term(0x22)), opR16(0x948018)], 0x948018),
        makeIns(0x14, [opU16(0x2443 - vm.SAVE_AREA), opE(term(0x31))]),
        makeIns(0x86, [opE(term(0x32))]),
        makeIns(0x00, []),
    ];
    const p = model.classifyInstructions(meta('enter', -1, 0x51), ins, [toSteps(ins)]);
    const audit = model.auditEnterScript(p);
    assert.strictEqual(audit.checksInAnimation, true);
    assert.strictEqual(audit.checksChangeMusic, true);
    assert.strictEqual(audit.invariants.setsDogBreed, true);
    assert.strictEqual(audit.invariants.setsMusicVolume, true);
    assert.strictEqual(audit.invariants.setsCurrency, false);
    assert(audit.selectorsRead.length >= 1);
}

// 8. Per-instruction usage classification & reason-to-role mapping
{
    const gBranch = makeIns(0x09, [opE(term(0x52), term(0x29), term(0x51), term(0x22)), opR16(0x948010)], 0x948010);
    assert.strictEqual(model.classifyInstruction(gBranch).category, 'guard');
    assert(model.classifyInstruction(gBranch).detail.includes('dog-only'));

    const depCall = makeIns(0xA3, [opU8(0x26)]);
    assert.strictEqual(model.classifyInstruction(depCall, { kind: 'step-on', globals }).category, 'departure');

    const invWrite = makeIns(0x14, [opU16(0x2443 - vm.SAVE_AREA), opE(term(0x31))]);
    assert.strictEqual(model.classifyInstruction(invWrite, { kind: 'enter' }).category, 'invariant');

    const camWrite = makeIns(0x1B, [opU16(0x23E9 - vm.SAVE_AREA), opU16(0x23EB - vm.SAVE_AREA), opU8(0), opU8(0)]);
    assert.strictEqual(model.classifyInstruction(camWrite, { kind: 'enter' }).category, 'camera');

    const lootWrite = makeIns(0x18, [opU16(0x2391 - vm.SAVE_AREA), opE(term(0x04, 0x0203))]);
    assert.strictEqual(model.classifyInstruction(lootWrite).category, 'loot');

    const sniffCall = makeIns(0xA3, [opU8(0x39)]);
    assert.strictEqual(model.classifyInstruction(sniffCall).category, 'loot');

    const objMut = makeIns(0x5C, [opE(term(0x31)), opE(term(0x32))]);
    assert.strictEqual(model.classifyInstruction(objMut).category, 'object');

    const spawnOp = makeIns(0xBA, [opU8(1), opU8(5), opU8(5)]);
    assert.strictEqual(model.classifyInstruction(spawnOp).category, 'spawn');

    const dlgOp = makeIns(0x51, [opU16(0x100)]);
    assert.strictEqual(model.classifyInstruction(dlgOp).category, 'dialog');

    const shopOp = makeIns(0x8A, [opE(term(0x31))]);
    assert.strictEqual(model.classifyInstruction(shopOp).category, 'shop');

    const saveOp = makeIns(0x8C, [opU16(0)]);
    assert.strictEqual(model.classifyInstruction(saveOp).category, 'save');

    assert.strictEqual(model.reasonToRole('loot_sniff'), 'sniff');
    assert.strictEqual(model.reasonToRole('loot_container'), 'loot');
    assert.strictEqual(model.reasonToRole('exit_conditional'), 'exit');
    assert.strictEqual(model.reasonToRole('dialog'), 'dialog');
    assert.strictEqual(model.reasonToRole('shop_or_trade'), 'shop');
    assert.strictEqual(model.reasonToRole('noop'), null);
}

// 9. Block segmentation (room_init grouping, cutscene + exit_room split, unknown pre-op tracking, loot block)
{
    const enterIns = [
        makeIns(0x14, [opU16(0x2443 - vm.SAVE_AREA), opE(term(0x31))]),
        makeIns(0x1B, [opU16(0x23E9 - vm.SAVE_AREA), opU16(0x23EB - vm.SAVE_AREA), opU8(0), opU8(0)]),
        makeIns(0x14, [opU16(0x23BF - vm.SAVE_AREA), opE(term(0x31))]),
        makeIns(0x86, [opE(term(0x32))]),
        makeIns(0x00, []),
    ];
    const enterSecs = model.segmentInstructions(enterIns, { kind: 'enter' });
    assert.strictEqual(enterSecs.length, 1, 'enter script room init collapses into 1 single room_init block');
    assert.strictEqual(enterSecs[0].kind, 'room_init');
    assert.strictEqual(enterSecs[0].instructionCount, enterIns.length);

    const cutExitIns = [
        makeIns(0x81, []),
        makeIns(0x51, [opU16(0x06E1)]),
        makeIns(0xA3, [opU8(0x26)]),
        makeIns(0x14, [opU16(0x234B - vm.SAVE_AREA), opE(term(0x31))]),
        makeIns(0x22, [opU8(7), opU8(77), opU16(0x41)]),
        makeIns(0x00, []),
    ];
    const exitPaths = model.decomposeExitPaths(meta('step-on', 0, 0x25), [toSteps(cutExitIns)], globals);
    const cutExitSecs = model.segmentInstructions(cutExitIns, { kind: 'step-on', globals, exitPaths });
    assert.strictEqual(cutExitSecs.length, 2, 'cutscene + exit_room split into 2 blocks');
    assert.strictEqual(cutExitSecs[0].kind, 'cutscene');
    assert.strictEqual(cutExitSecs[1].kind, 'exit_room');
    assert.strictEqual(cutExitSecs[1].startLine, 2);
    assert.strictEqual(cutExitSecs[1].endLine, 5);
    assert.strictEqual(cutExitSecs[1].exit?.splitClean, true);

    const dirtyExitIns = [
        makeIns(0x14, [opU16(0x22EF - vm.SAVE_AREA), opE(term(0x30))]),
        makeIns(0x22, [opU8(7), opU8(77), opU16(0x41)]),
    ];
    const dirtyPaths = model.decomposeExitPaths(meta('step-on', 1, 0x25), [toSteps(dirtyExitIns)], globals);
    const dirtySecs = model.segmentInstructions(dirtyExitIns, { kind: 'step-on', globals, exitPaths: dirtyPaths });
    assert.strictEqual(dirtySecs.length, 1, 'unknown pre-op stays outside minimal exit_room block without emitting puzzle block');
    assert.strictEqual(dirtySecs[0].kind, 'exit_room');
    assert.strictEqual(dirtySecs[0].startLine, 1);
    assert.strictEqual(dirtySecs[0].depth, 0);
    assert.strictEqual(dirtySecs[0].exit?.splitClean, false);
    assert.deepStrictEqual(dirtySecs[0].exit?.unknownAddrs, [dirtyExitIns[0].address]);
    const dirtyExtracted = model.extractExitLogic(dirtySecs);
    assert.strictEqual(dirtyExtracted.length, 1);
    assert.deepStrictEqual(dirtyExtracted[0].exitLines, [1]);
    assert.deepStrictEqual(dirtyExtracted[0].exitAddrs, [dirtyExitIns[1].address]);

    const sniffIns = [
        makeIns(0x08, [opE(term(0x05, 0x1D4)), opR16(0x948020)], 0x948020),
        makeIns(0x18, [opU16(0x2391 - vm.SAVE_AREA), opE(term(0x04, 0x0214))]),
        makeIns(0x17, [opU16(0x2395 - vm.SAVE_AREA), opU16(0x14)]),
        makeIns(0xA3, [opU8(0x39)]),
        makeIns(0x0C, [opU16(0x1D4), opE(term(0x05, (0x22EA - vm.SAVE_AREA) * 8))]),
        makeIns(0x00, []),
    ];
    const lootSecs = model.segmentInstructions(sniffIns, { kind: 'b-trigger' });
    assert.strictEqual(lootSecs.length, 1, 'loot script collapses into 1 loot block');
    assert.strictEqual(lootSecs[0].kind, 'loot');
}

// 10. High-level room_init absorbs objects & spawns; only major blocks (debug) nest
{
    const debugFlagId = (0x22EB - vm.SAVE_AREA) * 8 + 3;
    const mixedEnter = [
        makeIns(0x14, [opU16(0x2443 - vm.SAVE_AREA), opE(term(0x31))]), // 0: CHANGE_DOGGO (init)
        makeIns(0x09, [opE(term(0x05, debugFlagId)), opR16(0x948020)], 0x948020), // 1: DEBUG branch
        makeIns(0x5C, [opE(term(0x33)), opE(term(0x31))]), // 2: object[3] = 1 (absorbed into room_init)
        makeIns(0x1B, [opU16(0x23E9 - vm.SAVE_AREA), opU16(0x23EB - vm.SAVE_AREA), opU8(0), opU8(0)]), // 3: camera bounds (init)
        makeIns(0xBA, [opU8(1), opU8(5), opU8(5)]), // 4: spawn (absorbed into room_init)
        makeIns(0x14, [opU16(0x23BF - vm.SAVE_AREA), opE(term(0x31))]), // 5: PACIFIED (init)
        makeIns(0x86, [opE(term(0x32))]), // 6: music_volume (init)
        makeIns(0x00, []), // 7: return
    ];
    assert.strictEqual(model.isDebugBranch(mixedEnter[1]), true);
    const secs = model.segmentInstructions(mixedEnter, { kind: 'enter' });
    const init = secs[0];
    assert.strictEqual(init.kind, 'room_init');
    assert.strictEqual(init.depth, 0);
    assert.strictEqual(init.startLine, 0);
    assert.strictEqual(init.endLine, 7);
    assert.deepStrictEqual(init.ownLines, [0, 2, 3, 4, 5, 6, 7]);
    assert.strictEqual(init.ownInstructionCount, 7);
    assert.deepStrictEqual(init.init?.contains, ['debug']);
    const kids = secs.filter((s: { parentId?: number }) => s.parentId === init.id);
    assert.deepStrictEqual(kids.map((k: { kind: string; depth: number; startLine: number }) => [k.kind, k.depth, k.startLine]), [
        ['debug', 1, 1],
    ]);
    assert.deepStrictEqual(model.sectionsAtLine(secs, 1).map((s: { kind: string }) => s.kind), ['room_init', 'debug']);
    assert.deepStrictEqual(model.sectionsAtLine(secs, 2).map((s: { kind: string }) => s.kind), ['room_init']);
    assert.deepStrictEqual(model.sectionsAtLine(secs, 4).map((s: { kind: string }) => s.kind), ['room_init']);
}

// 11. Minimal exit_room blocks (only next-room prep + load_map, keeping door object/audio separate)
{
    // Pattern A (0x0d): handshake at line 0, unrelated object[5]=1 + sound at lines 1..2, departure + load_map at lines 3..5
    const exitA = [
        makeIns(0x0C, [opU16((0x22EC - vm.SAVE_AREA) * 8 + 4), opE(term(0x31))]), // 0: CASTLE_DOORWAY_ARRIVAL = 1
        makeIns(0x5C, [opE(term(0x35)), opE(term(0x31))]), // 1: object[5] = 1
        makeIns(0x30, [opU8(0x46)]), // 2: sound(DOOR)
        makeIns(0xA3, [opU8(0x00)]), // 3: call_id(FADE_OUT_STOP_MUSIC)
        makeIns(0xA3, [opU8(0x26)]), // 4: call_id(PREPARE_...)
        makeIns(0x22, [opU8(27), opU8(85), opU16(0x5D)]), // 5: load_map
    ];
    const metaA = meta('step-on', 3, 0x0D);
    const pathsA = model.decomposeExitPaths(metaA, [toSteps(exitA)], globals);
    const secsA = model.segmentInstructions(exitA, { kind: 'step-on', globals, exitPaths: pathsA });
    const exitSecA = secsA.find((s: { kind: string }) => s.kind === 'exit_room');
    assert(exitSecA, 'has minimal exit_room block');
    assert.deepStrictEqual(exitSecA.lines, [3, 4, 5], 'minimal exit_room claims only departure + load_map');
    const extA = model.extractExitLogic(secsA);
    assert.strictEqual(extA.length, 1);
    assert.deepStrictEqual(extA[0].exitLines, [3, 4, 5]);
    assert.deepStrictEqual(extA[0].departureLines, [3, 4]);
    assert.deepStrictEqual(extA[0].destinationPrepLines, [5]);

    // Pattern B (0x7b step#4): freeze(active()) + object[3] = 1 + yield + sound + sleep + PREPARE + HUT_HOUSE_TO_ENTER + load_map
    const exitB = [
        makeIns(0x2A, [opE(term(0x52))]), // 0: freeze(active())
        makeIns(0x5C, [opE(term(0x33)), opE(term(0x31))]), // 1: object[3] = 1
        makeIns(0x38, []), // 2: yield()
        makeIns(0x30, [opU8(0x46)]), // 3: sound(DOOR)
        makeIns(0xA7, [opU8(8)]), // 4: sleep(8)
        makeIns(0xA3, [opU8(0x26)]), // 5: call_id(PREPARE_...)
        makeIns(0x14, [opU16(0x234B - vm.SAVE_AREA), opE(term(0x31))]), // 6: HUT_HOUSE_TO_ENTER = 1
        makeIns(0x22, [opU8(202), opU8(83), opU16(0x7D)]), // 7: load_map
    ];
    const metaB = meta('step-on', 4, 0x7B);
    const pathsB = model.decomposeExitPaths(metaB, [toSteps(exitB)], globals);
    const secsB = model.segmentInstructions(exitB, { kind: 'step-on', globals, exitPaths: pathsB });
    assert.strictEqual(secsB.length, 1, '0x7b step:4 keeps source door animation unmarked and emits only minimal exit_room');
    assert.strictEqual(secsB[0].kind, 'exit_room');
    assert.deepStrictEqual(secsB[0].lines, [5, 6, 7]);
    const extB = model.extractExitLogic(secsB);
    assert.deepStrictEqual(extB[0].exitLines, [5, 6, 7]);
}

// 12. Cutscene + dialog coalescing & bare freeze does not trigger bogus cutscene
{
    const sceneIns = [
        makeIns(0x81, []),
        makeIns(0x51, [opU16(0x0100)]),
        makeIns(0x55, []),
        makeIns(0x6C, [opE(term(0x52)), opU8(1), opU8(2)]),
        makeIns(0x00, []),
    ];
    const sceneSecs = model.segmentInstructions(sceneIns, { kind: 'step-on' });
    assert.strictEqual(sceneSecs.length, 1, 'cutscene + dialog coalesce into 1 cutscene block');
    assert.strictEqual(sceneSecs[0].kind, 'cutscene');

    const freezeObj = [
        makeIns(0x2A, [opE(term(0x52))]),
        makeIns(0x5C, [opE(term(0x31)), opE(term(0x31))]),
        makeIns(0x00, []),
    ];
    const puzSecs = model.segmentInstructions(freezeObj, { kind: 'b-trigger' });
    assert.strictEqual(puzSecs.length, 0, 'bare freeze + object emits neither cutscene nor fallback puzzle block');
}

// 13. Dialog ops (OPEN_MESSAGE_BOX, DIALOGUE_SELECTION, dialogue_next), Windwalker handshakes & leading glue
{
    const wwChoiceExit = [
        makeIns(0xA3, [opU8(0x00)]),                                      // 0: call_id(FADE_OUT_STOP_MUSIC)
        makeIns(0x81, []),                                                // 1: cutscene_lock()
        makeIns(0xA3, [opU8(0x02)]),                                      // 2: call_id(OPEN_MESSAGE_BOX)
        makeIns(0x51, [opU16(0x16B9)]),                                   // 3: text(...)
        makeIns(0x18, [opU16(0x2545 - vm.SAVE_AREA), opE(term(0x30))]),   // 4: DIALOGUE_SELECTION = 0
        makeIns(0x55, []),                                                // 5: text_end()
        makeIns(0x80, []),                                                // 6: dialogue_next()
        makeIns(0x18, [opU16(0x237D - vm.SAVE_AREA), opE(term(0x32))]),   // 7: WINDWALKER_LOCATION_HELPER = 2
        makeIns(0x22, [opU8(29), opU8(25), opU16(0x04)]),                 // 8: load_map(0x04)
    ];
    const m = meta('step-on', 1, 0x04);
    const ep = model.decomposeExitPaths(m, [toSteps(wwChoiceExit)], globals);
    assert.strictEqual(ep[0].splitClean, true, 'dialog helpers + WINDWALKER_LOCATION_HELPER leave clean door split');
    assert.strictEqual(ep[0].selectorWrites[0].addr, 0x237D);
    const secs = model.segmentInstructions(wwChoiceExit, { kind: 'step-on', globals, exitPaths: ep });
    assert.strictEqual(secs.length, 2, 'clean cutscene -> exit_room with zero bogus puzzle blocks');
    assert.strictEqual(secs[0].kind, 'cutscene');
    assert.strictEqual(secs[0].startLine, 0, 'leading FADE_OUT_STOP_MUSIC attaches to cutscene instead of puzzle');
    assert.strictEqual(secs[1].kind, 'exit_room');
    assert.strictEqual(secs[1].startLine, 7, 'WINDWALKER_LOCATION_HELPER starts the exit_room block');
    const ext = model.extractExitLogic(secs);
    assert.deepStrictEqual(ext[0].destinationPrepLines, [7, 8]);
}

// 14. Scripted camera pans + wait/unfreeze form top-level Cutscene outside room_init
{
    const camCutscene = [
        makeIns(0x86, [opE(term(0x04, 100))]),                                             // 0: music_volume(39%) (room_init)
        makeIns(0x6D, [opE(term(0x52)), opU8(0xFC), opU8(0)]),                            // 1: walk_by(script_owner(), -4, 0)
        makeIns(0x18, [opU16(0x242F - vm.SAVE_AREA), opE(term(0x04, 16))]),               // 2: CAMERA_PAN_SPEED = 16
        makeIns(0x1B, [opU16(0x242B - vm.SAVE_AREA), opU16(0x242D - vm.SAVE_AREA), opU8(0), opU8(32)]), // 3: (CAMERA_PAN_X, CAMERA_PAN_Y) = (0, 32)
        makeIns(0x2E, [opE(term(0x52))]),                                                 // 4: wait(active())
        makeIns(0x2B, [opE(term(0x52))]),                                                 // 5: unfreeze(active())
        makeIns(0x18, [opU16(0x242B - vm.SAVE_AREA), opE(term(0x04, 0xFFFF))]),           // 6: CAMERA_PAN_X = -1
        makeIns(0x18, [opU16(0x242F - vm.SAVE_AREA), opE(term(0x04, 128))]),              // 7: CAMERA_PAN_SPEED = 128
        makeIns(0x00, []),                                                                // 8: return
    ];
    const secs = model.segmentInstructions(camCutscene, { kind: 'enter' });
    assert.strictEqual(secs.length, 2, 'room_init + top-level cutscene block');
    assert.strictEqual(secs[0].kind, 'room_init');
    assert.strictEqual(secs[1].kind, 'cutscene');
    assert.strictEqual(secs[1].depth, 0);
    assert.strictEqual(secs[1].parentId, undefined);
    assert.strictEqual(secs[1].startLine, 1);
    assert.strictEqual(secs[1].endLine, 7);
    assert.strictEqual(secs[1].instructionCount, 7);
}

// 15. mode7_scene (0x99) does not duplicate exit_room, and boss attach_script creates top-level boss block
{
    const m7Exit = [
        makeIns(0x99, [opU8(21), opU8(0), opU8(0), opU8(0), opU8(0), opU8(0)]),
        makeIns(0x18, [opU16(0x238F - vm.SAVE_AREA), opE(term(0x30))]),
        makeIns(0x22, [opU8(29), opU8(25), opU16(0x3A)]),
    ];
    const m7Paths = model.decomposeExitPaths(meta('enter', -1, 0x36), [toSteps(m7Exit)], globals);
    const m7Secs = model.segmentInstructions(m7Exit, { kind: 'enter', globals, exitPaths: m7Paths });
    assert.strictEqual(m7Secs.filter((s: { kind: string }) => s.kind === 'exit_room').length, 1, 'mode7_scene + load_map produces only 1 exit_room');

    const bossEnter = [
        makeIns(0x14, [opU16(0x2443 - vm.SAVE_AREA), opE(term(0x31))]), // 0: CHANGE_DOGGO (room_init)
        makeIns(0xBA, [opU8(1), opU8(24), opU8(19)]),                   // 1: spawn boss
        makeIns(0x3F, [opE(term(0x55)), opU16(0x0200), opU16(0x17B0)]), // 2: attach_script(last_entity(), DEATH, ...)
        makeIns(0x00, []),
    ];
    const bossSecs = model.segmentInstructions(bossEnter, { kind: 'enter' });
    assert.strictEqual(bossSecs.length, 2, 'room_init + top-level boss block');
    assert.strictEqual(bossSecs[0].kind, 'room_init');
    assert.strictEqual(bossSecs[1].kind, 'boss');
    assert.strictEqual(bossSecs[1].depth, 0);
    assert.strictEqual(bossSecs[1].parentId, undefined);
}

// 16. No fallback puzzle blocks before exits or on plain loops
{
    const volBeforeExit = [
        makeIns(0x86, [opE(term(0x04, 0xFF))]),           // 0: music_volume(100%)
        makeIns(0xA3, [opU8(0x00)]),                       // 1: call_id(FADE_OUT_STOP_MUSIC)
        makeIns(0xA3, [opU8(0x26)]),                       // 2: call_id(PREPARE_...)
        makeIns(0x22, [opU8(19), opU8(21), opU16(0x33)]),  // 3: load_map(STRONGHEART_EXTERIOR)
    ];
    const volPaths = model.decomposeExitPaths(meta('step-on', 0, 0x34), [toSteps(volBeforeExit)], globals);
    const volSecs = model.segmentInstructions(volBeforeExit, { kind: 'step-on', globals, exitPaths: volPaths });
    assert.strictEqual(volSecs.length, 1, 'music_volume before exit stays unmarked without Switch / puzzle');
    assert.strictEqual(volSecs[0].kind, 'exit_room');
    assert.strictEqual(volSecs[0].startLine, 1);

    const m7FullExit = [
        makeIns(0x14, [opU16(0x22E5 - vm.SAVE_AREA), opE(term(0x31))]),   // 0: WW_LANDING = 1
        makeIns(0x14, [opU16(0x22EF - vm.SAVE_AREA), opE(term(0x31))]),   // 1: unknown state write
        makeIns(0x99, [opU8(21), opU8(0), opU8(0), opU8(0), opU8(0), opU8(0)]), // 2: mode7_scene
        makeIns(0x18, [opU16(0x238F - vm.SAVE_AREA), opE(term(0x30))]),   // 3: TRANSITION_ENTER_DIRECTION = 0
        makeIns(0x22, [opU8(29), opU8(25), opU16(0x3A)]),                 // 4: load_map(FIREPIT_NOBILIA)
    ];
    const m7FullPaths = model.decomposeExitPaths(meta('step-on', 1, 0x36), [toSteps(m7FullExit)], globals);
    const m7FullSecs = model.segmentInstructions(m7FullExit, { kind: 'step-on', globals, exitPaths: m7FullPaths });
    assert.strictEqual(m7FullSecs.length, 1, 'mode7_scene + unknown pre-op stays unmarked before minimal exit_room');
    assert.strictEqual(m7FullSecs[0].kind, 'exit_room');
    assert.deepStrictEqual(m7FullSecs[0].lines, [3, 4]);

    const plainLoopMerged = {
        lines: [
            { addressSnes: -1, opcode: 0x08, summary: 'while (signed ACTIVE_CHAR_Y < signed TRANSIT_ORIGIN_Y) {', indent: 0, in: -1, thread: 0 },
            { addressSnes: -1, opcode: 0x38, summary: 'yield();', indent: 1, in: -1, thread: 0 },
            { addressSnes: -1, opcode: 0x00, summary: '}', indent: 0, in: -1, thread: 0, brace: true },
        ],
        blocks: [],
        slices: [],
    };
    const loopSecs = model.segmentMergedScript(null as never, plainLoopMerged as never, { kind: 'step-on' });
    assert.strictEqual(loopSecs.length, 1);
    assert.strictEqual(loopSecs[0].kind, 'loop');
    assert.strictEqual(loopSecs[0].title, 'Loop');
}

console.log('script-model classify: 16 test groups passed');
