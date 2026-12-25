// Emulator, Party tab: the rides of act 2, set off by either player: Crustacia's lift; the skeleton boat (one amulet), whose boatman sends the
// Dog's place away as he does the Dog in the game ($96:E168) and takes the Boy; the Windwalker, which only the player who boarded steers.
import assert from 'node:assert';
import { BOY, DOG, DOWN, LEFT, MASK, picture, place, poke, pokeByte, run, spot, word, y } from './harness.mts';
import { bothWalk, calm, enter, free, own, press, setFlag, TOGETHER, walk } from './play-bench.mts';

const AMULETS = 0x7e2517, HEADING = 0x7e14b0, VIEW = [0x7e14ac, 0x7e14ae];
for (const party of TOGETHER) for (const player of [1, 2]) {
    const me = own(player), other = own(3 - player), who = `${party}, player ${player}`;
    enter(party, 2, 0x68, 24, 21, () => setFlag(0x22df, 0x02)); // the lift is up
    place(me, 210, 168); place(other, 180, 168); run(60); place(me, 248, 168); walk(player, DOWN, 30); run(60);
    const top = y(BOY);
    for (let i = 0; i < 12 && !(free() && i > 3); i++) run(100);
    assert.ok(free() && y(BOY) > top + 40 && y(DOG) > top + 40, `${who}: both ride the lift down (${spot(BOY)}, ${spot(DOG)})`);
    bothWalk(`${who}, below the lift`);

    enter(party, 2, 0x0a, 14, 72); poke(AMULETS, 9);
    place(me, 60, 612); place(other, 120, 612); run(20); walk(player, LEFT); run(400);
    place(me, 640, 440); place(other, 700, 440); run(60); walk(player, LEFT, 80);
    let i = 0;
    if (player === 2) {
        for (; i < 6 || (i < 40 && !free()); i++) { calm(2); press(2, MASK.b, 40); }
        assert.ok(free() && word(AMULETS) === 9, `${who}: the boatman takes nothing from the Dog's place, and both are free again`);
        place(DOG, 760, 440); place(BOY, 700, 440); run(60); place(BOY, 640, 440); walk(1, LEFT, 80);
    }
    for (i = 0; i < 150 && !(i > 25 && free()); i++) { calm(2); press(1, MASK.b, 40); }
    assert.ok(free() && word(AMULETS) === 8, `${who}: one amulet for the boat (${word(AMULETS)} left)`);
    picture(`boat-${party}-${player}`);
    bothWalk(`${who}, after the boat`);
    console.log(`  ✓ ${who}: the lift and the skeleton boat take both along`);

    enter(party, 2, 0x04, 9, 25, () => { setFlag(0x22dc, 8); poke(0x7e237b, 2); poke(0x7e237d, 2); pokeByte(0x7e2355, 1); setFlag(0x22e5, 8, false); });
    place(me, 290, 230); place(other, 100, 250); run(20); walk(player, LEFT, 90); run(1300);
    picture(`windwalker-${party}-${player}`);
    const fly = (p: number): boolean => { const was = [HEADING, ...VIEW].map(word); walk(p, LEFT, 60); return [HEADING, ...VIEW].some((a, k) => word(a) !== was[k]); };
    assert.ok(Array.from({ length: 8 }, () => fly(player)).some(Boolean), `${who}: he steers the Windwalker`);
    run(120); walk(3 - player, 0); assert.ok(!fly(3 - player), 'the other one does not steer');
    console.log(`  ✓ ${who}: boards the Windwalker and steers it alone`);
}
