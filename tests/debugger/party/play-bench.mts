// For the play-*.test.mts topics: enters any room with story flags set, finds the people in it and talks to them, on vanilla
// and on the two-player ROM. On top of harness.mts.
import assert from 'node:assert';
import { BOY, boot, byte, DOG, DOWN, LEFT, MASK, padsOf, place, poke, pokeByte, preset, PRESETS, RIGHT, ROOM, run, STARTS, UP, vanillaSetup, withRuleSet, word, x, y } from './harness.mts';

export const SCRIPT_BUSY = 0x7e1436, FIRST_ENTITY = 0x3ddf, NEXT = 0x5e, TALKS = 0x40, HELD = 0x20, LIFE = 0x2a;
/** The parties every scene is played with. */
export const PARTIES = {
    vanilla: () => vanillaSetup(),
    'Boy + Dog': () => withRuleSet(preset('coop'), 'vanilla'),
    'two boys': () => PRESETS.find((p: { id: string }) => p.id === 'boys').make(),
};
export type Party = keyof typeof PARTIES;

/** `IN_ANIMATION`, set by every door: the enter script leaves the party where the door put it, else in its own default place. */
const THROUGH_DOOR = 0x22eb;
/** A story flag: `mask` of the byte at `at`. */
export const setFlag = (at: number, mask: number, on = true): void => pokeByte(at, on ? byte(at) | mask : byte(at) & ~mask);
/** Boots `party` into `room` at (atX, atY), in tiles of 8 pixels, with act `act`'s kit; `story` sets what the enter script reads, until the room is up. */
export function enter(party: Party, act: number, room: number, atX: number, atY: number, story?: () => void, frames = 200): void {
    const own = STARTS[act];
    let there = 0;
    try {
        STARTS[act] = { room, x: atX, y: atY };
        boot(PARTIES[party](), act, undefined, () => { if (word(ROOM) === room) there++; if (there < 3) { setFlag(THROUGH_DOOR, 0x20); story?.(); } });
    } finally { STARTS[act] = own; }
    run(frames);
}
export const held = (who: number): boolean => (word(who + 0x10) & HELD) !== 0;
/** Every entity but the two characters. */
export function entities(): number[] {
    const out: number[] = [];
    for (let e = word(FIRST_ENTITY); e && e < 0x5d00 && out.length < 40; e = word(e + NEXT)) if (e !== BOY && e !== DOG) out.push(e);
    return out;
}
export const people = (): number[] => entities().filter((e) => word(e + 0x68) & TALKS);
export const press = (player: number, pad: number, wait = 45): void => { run(5, ...padsOf(player, pad)); run(wait); };
/** Player `player`'s character. */
export const own = (player: number): number => (player === 1 ? BOY : DOG);
/** Stands `player`'s character below or above `person`, facing it, and presses B; the other one waits at `aside`. False when no script starts. */
export function talk(player: number, person: number, aside: [number, number], reach = 24): boolean {
    const px = x(person), py = y(person);
    for (const [dy, facing] of [[reach, UP], [-22, DOWN]]) {
        const stand = (): void => { place(own(3 - player), ...aside); place(person, px, py); place(own(player), px, py + dy); };
        stand(); run(20); stand(); run(8, ...padsOf(player, facing)); place(person, px, py); press(player, MASK.b, 40);
        if (word(SCRIPT_BUSY)) return true;
    }
    return false;
}
/** `player` presses `pad` until `done`; false after `times`. */
export function until(done: () => boolean, player: number, pad: number, times = 30, wait = 60): boolean {
    for (let i = 0; i < times; i++) { if (done()) return true; press(player, pad, wait); }
    return done();
}
/** Whether `player`'s character walks under his pad. */
export const moves = (player: number, pad: number, frames = 30): boolean => {
    const who = own(player), from = [x(who), y(who)];
    run(frames, ...padsOf(player, pad));
    return Math.abs(x(who) - from[0]) + Math.abs(y(who) - from[1]) > 8;
};
/** `player` walks one way. */
export const walk = (player: number, pad: number, frames = 60): void => run(frames, ...padsOf(player, pad));
export const free = (): boolean => !held(BOY) && !held(DOG);
/** Bit 0: the Dog (the second boy) is out of the party, bit 1: the Boy is. */
export const out = (): number => byte(0x7e2261) & 3;
/** `frames` in which no enemy sees or kills the party. */
export function calm(frames: number): void {
    for (let i = 0; i < frames; i += 2) { for (const who of [BOY, DOG]) { poke(who + 0x10, word(who + 0x10) | 2); poke(who + LIFE, 200); } run(2); }
}
/** Each player walks his own character, some way the walls allow. */
export function bothWalk(scene: string): void {
    for (const player of [1, 2]) assert.ok([LEFT, RIGHT, UP, DOWN].some((d) => moves(player, d, 20)), `${scene}: player ${player} walks`);
}
/** The two-player parties. */
export const TOGETHER: Party[] = ['Boy + Dog', 'two boys'];
/** Nobody of the party dies. */
export const keepAlive = (): void => { for (const who of [BOY, DOG]) poke(who + LIFE, 400); };
export { assert };
