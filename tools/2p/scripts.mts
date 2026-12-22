// What tools/2p/compare.mts plays: one input script per thing a player does, for the Boy or the Dog. Each starts in an act's own
// room (party-tab `STARTS`) with its test kit. Add one here to compare another; steps are explained in play.mts.
import { createRequire } from 'node:module';
import type { Cond, Step } from './play.mts';

const require = createRequire(import.meta.url);
const { MASK } = require('../../dist/games/evermore/party-tab/model/rom') as { MASK: Record<string, number> };
export const BOY = 0x4e89, DOG = 0x4f37;
const UP = 0x0800, LEFT = 0x0200, RIGHT = 0x0100, DOWN = 0x0400;
/** The Boy's flags: $20 while a script holds him. */
const HELD = BOY + 0x10;
const ROOM = 0x0adb, SCRIPT_BUSY = 0x1436;
/** The open ring's buffer, 0 when none is open (direct page). */
export const RING_PTR = 0x95;
const RING = { weapons: 0x07a4, items: 0x07c8, alchemy: 0x07ec, options: 0x0810 };

/** The woman who walks about south-west on Nobilia's square: her entity. Where she is, is the dice's; `talk` puts her before the player. */
const WOMAN = 0x3e73;

export interface Actor { who: number; boy: boolean }
export interface Script { name: string; about: string; act: 1 | 2; steps: (a: Actor) => Step[] }

const is = (at: number, value: number, mask = 0xffff): Cond => ({ at, value, mask });
const isNot = (at: number, value: number, mask = 0xffff): Cond => ({ at, value, mask, not: true });
const press = (pad: number, then = 40, one = false): Step[] => [{ do: 'hold', pad, frames: 5, one }, { do: 'hold', pad: 0, frames: then }];
const ringOpens = (button: number): Step[] => [{ do: 'hold', pad: button, frames: 5 }, { do: 'until', is: isNot(RING_PTR, 0), max: 120 }, { do: 'hold', pad: 0, frames: 30 }];
const ringClosed: Step = { do: 'until', is: is(RING_PTR, 0), max: 400 };
/** The Boy's ring: his own button, or the partner's for who plays the Dog. That one the partner steers (pad 1), so the
 *  steps in it are `one` for the Dog. */
const boysRing = (a: Actor): Step[] => ringOpens(a.boy ? MASK.y : MASK.x);
/** The start's test kit makes the party unhurt and hidden from spells. */
const hurtable: Step[] = [BOY, DOG].map((who) => ({ do: 'write', at: who + 0x14, value: 0, mask: 0xffff } as Step)).concat([BOY, DOG].map((who) => ({ do: 'write', at: who + 0x10, value: 0, mask: 0x0002 } as Step)));

export const SCRIPTS: readonly Script[] = [
    { name: 'walk', about: 'walks a round, runs into a bush, swings once', act: 1, steps: (a) => [
        { do: 'walk', who: a.who, x: 200, y: 290, max: 300 }, { do: 'mark', name: 'west' },
        { do: 'walk', who: a.who, x: 280, y: 300, max: 300 }, { do: 'mark', name: 'east' },
        { do: 'hold', pad: RIGHT, frames: 120 }, { do: 'mark', name: 'against the bush' },
        ...press(MASK.b, 90), { do: 'mark', name: 'swung' }, { do: 'hold', pad: 0, frames: 60 }] },
    { name: 'ring', about: 'opens the own ring and closes it', act: 1, steps: () => [...ringOpens(MASK.y), ...press(RIGHT), ...press(MASK.y, 10), ringClosed, { do: 'hold', pad: 0, frames: 60 }] },
    { name: 'item', about: 'eats a petal from the items ring', act: 1, steps: (a) => [
        ...hurtable, { do: 'write', at: BOY + 0x2a, value: 5, mask: 0xffff },
        ...boysRing(a), { do: 'taps', one: !a.boy, pad: DOWN, is: is(RING_PTR, RING.items), max: 400 }, { do: 'mark', name: 'items ring' },
        ...press(MASK.b, 40, !a.boy), { do: 'mark', name: 'picked' }, ...press(MASK.b, 40, !a.boy), ringClosed, { do: 'hold', pad: 0, frames: 240 }, { do: 'mark', name: 'eaten' }] },
    { name: 'gourd', about: 'opens the gourd', act: 1, steps: (a) => [
        // Bushes stand on the way: the camera's character is put there first, then both, as tests/debugger/party/ does.
        ...[a.who, a.who].flatMap((who): Step[] => [{ do: 'place', who, x: 392, y: 215 }, { do: 'place', who: who === BOY ? DOG : BOY, x: 340, y: 215 }, { do: 'hold', pad: 0, frames: 80 }]),
        { do: 'place', who: a.who, x: 392, y: 215 }, { do: 'hold', pad: UP, frames: 40 }, { do: 'mark', name: 'at the gourd' },
        ...press(MASK.b, 30), { do: 'until', is: is(SCRIPT_BUSY, 0), max: 400 }, { do: 'hold', pad: 0, frames: 200 }, { do: 'mark', name: 'after' }] },
    { name: 'talk', about: 'talks to a woman on Nobilia\'s square and closes the text', act: 2, steps: (a) => [
        { do: 'walk', who: a.who, x: 100, y: 200, max: 400 }, { do: 'walk', who: a.who, x: 136, y: 200, max: 200 }, { do: 'place', who: WOMAN, x: 136, y: 222 }, { do: 'hold', pad: DOWN, frames: 10 }, { do: 'mark', name: 'in front of her' },
        ...press(MASK.b, 60), { do: 'mark', name: 'text' }, { do: 'taps', pad: MASK.b, is: is(SCRIPT_BUSY, 0), max: 600 }, { do: 'hold', pad: 0, frames: 60 }] },
    { name: 'heal', about: 'casts Heal on the Boy', act: 1, steps: (a) => [
        ...hurtable, { do: 'write', at: BOY + 0x2a, value: 5, mask: 0xffff },
        ...boysRing(a), { do: 'taps', one: !a.boy, pad: UP, is: is(RING_PTR, RING.alchemy), max: 400 }, { do: 'mark', name: 'alchemy ring' },
        ...press(MASK.b, 30, !a.boy), { do: 'mark', name: 'target' }, ...press(MASK.b, 30, !a.boy), ringClosed, { do: 'hold', pad: 0, frames: 300 }, { do: 'mark', name: 'healed' }] },
    { name: 'door', about: 'walks through the west door of Nobilia\'s square and waits in the next room', act: 2, steps: () => [
        { do: 'until', pad: LEFT, is: isNot(ROOM, 0x08), max: 300 }, { do: 'hold', pad: 0, frames: 400 }, { do: 'mark', name: 'arrived' }, { do: 'hold', pad: RIGHT, frames: 60 }] },
    { name: 'scene', about: 'walks north into the raptors\' scene and turns its page', act: 1, steps: () => [
        { do: 'until', pad: UP, is: isNot(SCRIPT_BUSY, 0), max: 600 }, { do: 'hold', pad: 0, frames: 90 }, { do: 'mark', name: 'text' },
        { do: 'taps', pad: MASK.b, is: is(SCRIPT_BUSY, 0), max: 400 }, { do: 'hold', pad: 0, frames: 200 }, { do: 'mark', name: 'after' }] },
    { name: 'hit', about: 'the raptors\' scene, then stands still until a raptor hits somebody', act: 1, steps: () => [
        ...hurtable, { do: 'until', pad: UP, is: isNot(SCRIPT_BUSY, 0), max: 600 }, { do: 'taps', pad: MASK.b, is: is(HELD, 0, 0x20), max: 900 }, { do: 'mark', name: 'free' },
        { do: 'until', is: isNot(BOY + 0x2a, 30), max: 1500 }, { do: 'hold', pad: 0, frames: 120 }, { do: 'mark', name: 'hit' }] },
];
