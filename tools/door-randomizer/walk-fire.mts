// Firing one exit trigger for the door walk (walk-doors.mts): walk onto it from each side or press B
// in it, and when that fails, the cheats (tools/door-randomizer/README.md "Cheats"): teleport onto the
// trigger with the step-on gate forced, B with the interact gate skipped, or run the trigger by its id
// where the character stands. Also the trigger rects and a room's first-visit scene flags.

import { createRequire } from 'node:module';
import * as path from 'node:path';
import { SITE_ADDR } from './walk-harness.mts';
import { Emu, W, PAD, departureState } from './walk-emu.mts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const vmLib = require(path.join(ROOT, 'dist/games/evermore/script-vm'));
const SITE = 0x7e0000 + SITE_ADDR;

export type Rect = { x1: number; y1: number; x2: number; y2: number; id: number };

/** A room's trigger rects (absolute 16-px cells) as the world graph numbers them. */
export function triggerRects(rom: unknown, room: number): Map<string, Rect> {
    const rs = vmLib.roomScripts(rom, room);
    const out = new Map<string, Rect>();
    let s = 0, b = 0;
    for (const t of rs.triggers) {
        if (!(rom as { contains(a: number): boolean }).contains(t.script)) continue;
        out.set(t.kind === 'step' ? `step-on:${s++}` : `b-trigger:${b++}`, t);
    }
    return out;
}

export interface Departure { fired: 'probe' | 'vanilla' | 'none' | 'no_exit'; site: number | null; frames: number; how: string; state: Record<string, number> | null; room: number }

/** Walk (step-on) or press B (b-trigger) on the trigger; stop at the probe or a room change. */
export function fire(e: Emu, kind: string, r: Rect, who: 'boy' | 'dog' | null, teleportOnly = false, hold: () => void = () => {}): Departure {
    // Dog-only / Boy-only exits: switch the controlled character with Select first.
    const want = who === 'dog' ? W.DOG : who === 'boy' ? W.BOY : null;
    for (let f = 0; want !== null && e.active() !== want && f < 120; f++) e.step(f % 20 < 2 ? PAD.SELECT : 0);
    const s0 = e.save();
    const room0 = e.room();
    const ox = e.r16(W.ORIGIN_X), oy = e.r16(W.ORIGIN_Y);
    const cx = Math.floor((r.x1 + r.x2) / 2), cy = Math.floor((r.y1 + r.y2) / 2);
    const px = (c: number, o: number) => (c - o) * 16 + 8;
    type Try = { how: string; x: number; y: number; pads: number[]; teleport?: boolean; run?: boolean };
    const tries: Try[] = [];
    if (kind === 'step-on') {
        tries.push({ how: 'from north', x: px(cx, ox), y: px(r.y1 - 1, oy), pads: [PAD.DOWN] });
        tries.push({ how: 'from south', x: px(cx, ox), y: px(r.y2 + 1, oy), pads: [PAD.UP] });
        tries.push({ how: 'from west', x: px(r.x1 - 1, ox), y: px(cy, oy), pads: [PAD.RIGHT] });
        tries.push({ how: 'from east', x: px(r.x2 + 1, ox), y: px(cy, oy), pads: [PAD.LEFT] });
        tries.push({ how: 'inside', x: px(cx, ox), y: px(cy, oy), pads: [PAD.UP, PAD.DOWN, PAD.LEFT, PAD.RIGHT] });
        // The teleport cheat, when no walk-in fires it (a wall, a closed door or a scene in the way): stand
        // in the box and make the step-on gate fire (Emu.stepForcingStepOn). Centre first, then the corners.
        const cells = [[Math.floor((r.x1 + r.x2 - 1) / 2), Math.floor((r.y1 + r.y2 - 1) / 2)], [r.x1, r.y1], [r.x2 - 1, r.y2 - 1], [r.x1, r.y2 - 1], [r.x2 - 1, r.y1]];
        for (const [x, y] of cells.filter(([x, y], i) => cells.findIndex(([a, b]) => a === x && b === y) === i)) {
            tries.push({ how: `teleport to (${x}, ${y})`, x: px(x, ox), y: px(y, oy), pads: [], teleport: true });
        }
    } else {
        for (const [how, d] of [['B facing up', PAD.UP], ['B facing down', PAD.DOWN], ['B facing left', PAD.LEFT], ['B facing right', PAD.RIGHT]] as const) {
            tries.push({ how, x: px(cx, ox), y: px(cy, oy), pads: [d, PAD.B] });
        }
        // The teleport cheat for B: stand in the box, or one cell outside it facing in, and press B with the
        // bit-15 test skipped (Emu.stepForcingInteract).
        const sides = [['up', PAD.UP, cx, r.y2], ['down', PAD.DOWN, cx, r.y1 - 1], ['left', PAD.LEFT, r.x2, cy], ['right', PAD.RIGHT, r.x1 - 1, cy]] as const;
        for (const [name, d] of sides) tries.push({ how: `teleport into (${cx}, ${cy}), B facing ${name}`, x: px(cx, ox), y: px(cy, oy), pads: [d], teleport: true });
        for (const [name, d, x, y] of sides) tries.push({ how: `teleport to (${x}, ${y}), B facing ${name}`, x: px(x, ox), y: px(y, oy), pads: [d], teleport: true });
    }
    // The run cheat, last: trigger the record by its id where the character stands (Emu.stepRunningTrigger),
    // for triggers no placement reaches (a B box the engine refuses: Metroplex 0x48's terminals).
    const [sx, sy] = e.pos();
    tries.push({ how: `run trigger ${r.id} where the character stands`, x: sx, y: sy, pads: [], teleport: true, run: true });
    let stayed: Departure | null = null;
    let leftState: Uint8Array | null = null;
    // In a room without control a scene runs: walking would only watch it, so only the teleport is tried.
    for (const t of tries.filter((x) => !teleportOnly || x.teleport)) {
        e.load(s0);
        e.w16(SITE, 0);
        e.place(t.x, t.y);
        if (t.teleport && !t.run) e.placePartner();
        let hit = false;
        if (t.run) {
            for (let f = 0; f < 30 && !hit; f++) { hold(); e.stepRunningTrigger(r.id); hit = e.marked() || e.room() !== room0 || e.inAnim() === 1; if (e.r16(W.STEP_LATCH) === r.id) break; }
            if (!hit && e.r16(W.STEP_LATCH) !== r.id) continue;
        } else if (t.teleport && kind !== 'step-on') {
            // Face the box (two frames of the direction), then B with the interact gate skipped.
            e.step(t.pads[0]); e.step(t.pads[0]);
            for (let f = 0; f < 8 && !hit; f++) { hold(); e.stepForcingInteract(f < 2 ? PAD.B : 0); hit = e.marked() || e.room() !== room0 || e.inAnim() === 1; }
        } else if (t.teleport) {
            // Until a box latches ($2429 set): for some frames after the jump the gate skips the character (up to 7 measured).
            for (let f = 0; f < 30 && !hit; f++) { hold(); e.stepForcingStepOn(); hit = e.marked() || e.room() !== room0 || e.inAnim() === 1; if (e.r16(W.STEP_LATCH) !== 0xffff) break; }
            if (!hit && e.r16(W.STEP_LATCH) === 0xffff) continue; // no box latched: nothing to wait for
        } else e.step(0);
        for (const pad of t.teleport ? [] : t.pads) {
            for (let f = 0; f < (pad === PAD.B ? 6 : 20); f++) {
                e.step(pad === PAD.B ? (f < 2 ? PAD.B : 0) : pad);
                if (e.marked() || e.room() !== room0 || e.inAnim()) { hit = true; break; }
            }
            if (hit) break;
            if (pad !== PAD.B) e.run(2);
        }
        // Let the departure play: until the probe, or a room change (non-extracted exits).
        let f = 0;
        // Cheat tries get longer: their scripts walk both characters across the room first (0x48's terminals).
        for (; f < (t.teleport ? 1500 : 600) && !e.marked() && e.room() === room0; f++) e.step(f > 150 && f % 10 < 2 ? PAD.B : 0);
        if (e.marked()) return { fired: 'probe', site: e.r16(SITE) || null, frames: f, how: t.how, state: departureState(e), room: room0 };
        if (e.room() !== room0) {
            const left: Departure = { fired: 'vanilla', site: null, frames: f, how: t.how, state: null, room: e.room() };
            // A cheat that leaves without the probe set off another box (a story trigger over the same
            // cells, 0x0D's hall): keep it as a last resort and try the next cheat.
            if (!t.teleport) return left;
            if (!stayed || stayed.fired !== 'vanilla') { const s1 = e.save(); stayed = left; leftState = s1; }
            continue;
        }
        if (hit && !stayed) stayed = { fired: 'no_exit', site: null, frames: f, how: t.how, state: null, room: room0 };
    }
    // A last-resort room change resumes from where it left, so the caller judges that landing.
    if (stayed?.fired === 'vanilla' && leftState) { e.load(leftState); return stayed; }
    e.load(s0);
    return stayed ?? { fired: 'none', site: null, frames: 0, how: '', state: null, room: room0 };
}

export interface SceneFlag { addr: number; bit: number }

/**
 * The flags a room's enter script tests as `if! (!flag) goto`, the first-visit idiom: unset, the script
 * falls into a scene (0x11: $22DF bit 6, 0x5A: $2258 bit 0). Setting them all enters the room as if its
 * scenes had played. Not followed into calls; IN_ANIMATION ($22EB bit 5) is the walk-in, not a scene.
 */
export function sceneFlags(rom: unknown, room: number): SceneFlag[] {
    const start = vmLib.roomScripts(rom, room).enter as number;
    const out = new Map<string, SceneFlag>();
    const seen = new Set<number>();
    const todo = [start];
    while (todo.length && seen.size < 400) {
        const pc = todo.pop()!;
        if (seen.has(pc) || !(rom as { contains(a: number): boolean }).contains(pc)) continue;
        seen.add(pc);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let ins: any;
        try { ins = vmLib.decodeAt(rom, pc); } catch { continue; }
        if (ins.opcode === 0x00) continue;
        const terms = ins.operands?.[0]?.expr?.terms;
        if (ins.spec?.name === 'jump_if_false' && terms?.length === 2 && terms[0].spec?.kind === 'flag' && terms[0].spec?.area === 'save' && terms[1].spec?.name === '!') {
            const v = terms[0].value as number;
            const f = { addr: (vmLib.SAVE_AREA as number) + (v >> 3), bit: v & 7 };
            if (!(f.addr === 0x22eb && f.bit === 5)) out.set(`${f.addr}:${f.bit}`, f);
        }
        if (typeof ins.target === 'number') todo.push(ins.target);
        if (typeof ins.next === 'number' && ins.flow !== 'jump') todo.push(ins.next);
    }
    return [...out.values()];
}
