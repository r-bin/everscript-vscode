// Ownership: whether a door randomizer connection keeps the music playing or restarts it
// (docs/door-randomizer/open-problems.md P4). Vanilla knows the next room: a door between two rooms
// with one song neither fades nor restarts. Chaos mode decides per connection, from the room's song
// and the exit's departure. Pure; reads the ROM's scripts, caches per ROM.

import { facts, roomScripts, walk, type Instruction, type ScriptRom } from '../script-vm';
import { paths } from './paths';
import type { WorldEdge } from './world-graph-types';

/** `CHANGE_MUSIC` ($7E:238D) as a save-area offset: what an enter script tests before it starts its song. */
const CHANGE_MUSIC_OFFSET = 0x238D - 0x2258;
/** `music_fade_out`. */
const OPCODE_MUSIC_FADE = 0x59;

export type MusicPlan = 'continue' | 'restart';

const _songs = new WeakMap<ScriptRom, Map<number, number | null>>();
const _fades = new WeakMap<ScriptRom, Map<number, boolean>>();

/** Whether a branch tests CHANGE_MUSIC. */
function testsChangeMusic(ins: Instruction): boolean {
    if (ins.flow !== 'branch') return false;
    return ins.operands.some((o) => o.k === 'E' && o.expr?.terms?.some((t) => t.spec?.kind === 'read' && t.spec.area === 'save' && t.value === CHANGE_MUSIC_OFFSET));
}

/**
 * The song a room plays when it is entered with CHANGE_MUSIC set: the `music(id)` right behind the
 * enter script's CHANGE_MUSIC test (`if! (CHANGE_MUSIC) goto …; music(id);`). Null when the room has
 * none or more than one such song (a story or sub-room picks it): the connection then restarts.
 */
export function roomSong(rom: ScriptRom, mapId: number): number | null {
    let byRoom = _songs.get(rom);
    if (!byRoom) { byRoom = new Map(); _songs.set(rom, byRoom); }
    if (byRoom.has(mapId)) return byRoom.get(mapId)!;
    const songs = new Set<number>();
    let entry: number | null = null;
    try { entry = roomScripts(rom, mapId).enter; } catch { entry = null; }
    if (entry !== null && rom.contains(entry)) {
        const ins = walk(rom, [entry], true).instructions;
        for (const b of ins.values()) {
            if (!testsChangeMusic(b)) continue;
            // The fall-through of the test, up to the next branch or end.
            let at: number | null = b.next;
            for (let n = 0; at !== null && n < 4; n++) {
                const i = ins.get(at);
                if (!i) break;
                const f = facts(i);
                if (f.k === 'music') { songs.add(f.index); break; }
                if (i.flow === 'branch' || i.flow === 'end' || i.flow === 'jump') break;
                at = i.next;
            }
        }
    }
    const song = songs.size === 1 ? [...songs][0] : null;
    byRoom.set(mapId, song);
    return song;
}

/** Whether a script or a global it calls runs `music_fade_out`. */
function callFades(rom: ScriptRom, target: number): boolean {
    let byTarget = _fades.get(rom);
    if (!byTarget) { byTarget = new Map(); _fades.set(rom, byTarget); }
    const cached = byTarget.get(target);
    if (cached !== undefined) return cached;
    let fades = true;
    try { fades = [...walk(rom, [target], true).instructions.values()].some((i) => i.opcode === OPCODE_MUSIC_FADE); } catch { fades = true; }
    byTarget.set(target, fades);
    return fades;
}

/**
 * Whether the exit's departure fades the music out before its load_map (`FADE_OUT_STOP_MUSIC` and the
 * like) on any way to it. Unknown counts as fading: the arrival then restarts the song, as before.
 */
export function departureFades(rom: ScriptRom, edge: WorldEdge): boolean {
    if (!edge.scriptEntry || !rom.contains(edge.scriptEntry)) return true;
    try {
        const ps = paths(rom, edge.scriptEntry).paths;
        let reached = false;
        for (const path of ps) {
            const at = path.findIndex((s) => s.ins.address === edge.changeMapAt);
            if (at < 0) continue;
            reached = true;
            for (const { ins, fact } of path.slice(0, at)) {
                if (ins.opcode === OPCODE_MUSIC_FADE) return true;
                if (fact.k === 'call' && ins.target !== null && callFades(rom, ins.target)) return true;
            }
        }
        return !reached;
    } catch { return true; }
}

/**
 * One connection's music: `continue` when the room left and the room entered play the same song and the
 * departure does not fade it, so the arrival must not restart it; else `restart` (the hygiene's fade and
 * CHANGE_MUSIC = 1). `realMap` maps pseudo rooms (Dark Forest parts) to their ROM room.
 */
export function connectionMusic(rom: ScriptRom, exit: WorldEdge, targetMap: number, realMap: (m: number) => number = (m) => m): MusicPlan {
    const from = roomSong(rom, realMap(exit.sourceMap));
    const to = roomSong(rom, realMap(targetMap));
    return from !== null && from === to && !departureFades(rom, exit) ? 'continue' : 'restart';
}
