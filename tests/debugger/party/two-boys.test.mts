// Emulator, Party tab: two boys: one weapon and its colours for both, each casts his own Heal, each one's ring opens around him.
import assert from 'node:assert';
import { BOY, castHeal, DOG, joined, LEFT, picture, poke, preset, RIGHT, RING_OWNER, run, start, toggle, UP, word, x } from './harness.mts';

// Two boys (SECOND_BOY_WEAPON, SECOND_BOY_COLORS, SECOND_BOY_CASTS): the second, in the Dog's records, holds the Boy's weapon and wears its colours; a formula is
// cast by the boy whose player steers the ring. Stats records: the Boy's $0A26, the Dog's $0A70 (+$09 palette, +$32-+$40 animations, +$48 dodge).
const arms = (stats: number) => [0x09, ...Array.from({ length: 8 }, (_, i) => 0x32 + 2 * i), 0x48].map((f) => word(stats + f));
start(preset('boys'), 1);
joined();
for (const w of [2, 0x0a, 0x12, 0x1a]) {
    poke(0x2441, w); run(30);
    assert.deepStrictEqual(arms(0x0a70), arms(0x0a26), `weapon ${w}: the second boy's animations and colours are the Boy's`);
}
assert.deepStrictEqual(castHeal(2, preset('boys')), [2, DOG, true], "player 2's Heal: the second boy casts it, on the Boy");
assert.deepStrictEqual(castHeal(1, preset('boys')), [1, BOY, true], "player 1's: the Boy casts it");
console.log('  ✓ two players: two boys, one weapon, each casts his own');

// The Boy's ring opened by the second boy's player opens around him (SECOND_BOY_RING): its origin and the camera's second character.
const ORIGIN_X = 0x7e0615, CAMERA_SECOND = 0x7e143a;
start(preset('boys'), 1);
joined();
run(60, LEFT | UP, LEFT | UP); run(10, LEFT, RIGHT); run(60);
assert.ok(Math.abs(x(DOG) - x(BOY)) > 24, 'the boys stand apart');
for (const [player, who] of [[2, DOG], [1, BOY]] as const) {
    toggle(player, true);
    picture(`ring-of-player-${player}`);
    assert.deepStrictEqual([word(ORIGIN_X), word(CAMERA_SECOND), word(RING_OWNER)], [x(who), who, BOY], `player ${player}'s ring opens around his boy and stays the Boy's ring`);
    toggle(player, false);
}
console.log("  ✓ two players: two boys, each boy's ring opens around him");
