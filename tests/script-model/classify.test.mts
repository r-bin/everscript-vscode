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
    assert.strictEqual(dirtySecs.length, 1);
    assert.strictEqual(dirtySecs[0].kind, 'exit_room');
    assert.strictEqual(dirtySecs[0].exit?.splitClean, false);
    assert.deepStrictEqual(dirtySecs[0].exit?.unknownAddrs, [dirtyExitIns[0].address]);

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

console.log('script-model classify: 9 test groups passed');
