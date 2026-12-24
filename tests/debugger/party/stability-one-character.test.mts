// Emulator: the scenes where only the Boy or only the Dog is in ($7E:2261 bits 1 and 0), entered through the game's own
// scripts and doors, on vanilla and on the two-player ROM (Boy + Dog, two boys). docs/2p/one-character-scenes.md lists them all.
//   act 2: Dog only in the palace grounds ($0B) -> its door -> the palace scene ($4D) -> Boy only on the shore ($4F);
//   the colosseum ($1D): the fight alone, then the Dog comes back; the pyramid ($06, $56): each on a floor of its own.
//   npm run govern -- -- node tests/debugger/party/stability-one-character.test.mts   (about a minute)
import assert from 'node:assert';
import { acting, AI1, BOY, BOY_ONLY, boot, boyAndDog, byte, DOG, DOG_ONLY, DOWN, flag, LEADER, LEFT, loadMap, MASK, out, P2, picture, place, poke, RIGHT, ROOM, run, spot, twoBoys, UP, vanilla, withEntry, word, wordIs } from './stability-scenes.mts';

const PALACE = 0x0b, PALACE_HALL = 0x4d, SHORE = 0x4f, COLOSSEUM = 0x1d, PYRAMID = 0x06, PYRAMID_TOP = 0x56;
const NONE_OUT = 0, DOG_OUT = 1, BOY_OUT = 2, HELD = 0x20, VIGOR_ALCHEMIST = 0x244d, WEAPON_REQUEST = 0x2441;
const held = (who: number): boolean => (word(who + 0x10) & HELD) !== 0;
const moved = (who: number, f: () => void): boolean => { const [x, y] = spot(who); f(); const [x2, y2] = spot(who); return Math.abs(x2 - x) + Math.abs(y2 - y) > 8; };
/** Waits where enemies walk about: they hurt nobody meanwhile (invisible to them, flag bit 1), so no one is knocked away or dies. */
const wait = (frames: number): void => { for (let i = 0; i < frames; i += 2) { for (const who of [BOY, DOG]) { poke(who + 0x10, word(who + 0x10) | 2); poke(who + 0x2a, 30); } run(2); } };
/** Puts everybody but the two far away: an enemy that walks about may stand in the way to a door. */
const clearTheWay = (): void => { for (let e = word(0x3ddf), n = 0; e && e < 0x5d00 && n < 40; e = word(e + 0x5e), n++) if (e !== BOY && e !== DOG) place(e, 300, 300); };
/** Presses B on both pads until `done`. */
const talkUntil = (done: () => boolean, what: string, times = 200): void => { for (let i = 0; i < times; i++) { if (done()) return; run(5, MASK.b, MASK.b); run(45); } assert.fail(what); };

const roms: [string, Uint8Array, two: boolean][] = [['vanilla', vanilla, false], ['Boy + Dog', boyAndDog(), true], ['two boys', twoBoys(), true]];
for (const [name, rom, two] of roms) {
    // The Dog's pad: player 2's, or in the one-player game the only one.
    const dog = (frames: number, pad: number): void => (two ? run(frames, 0, pad) : run(frames, pad));

    // Act 2, Dog only.
    boot(withEntry(rom, ...DOG_ONLY));
    assert.deepStrictEqual([word(ROOM), out(), word(LEADER)], [PALACE, BOY_OUT, DOG], `${name}: the palace grounds, only the Dog in, who leads`);
    assert.ok(moved(DOG, () => dog(40, LEFT)) && moved(DOG, () => dog(40, RIGHT)), `${name}: its player walks it`);
    if (two) {
        assert.strictEqual(word(P2), DOG, `${name}: player 2 has it`);
        assert.ok(!moved(DOG, () => run(40, LEFT)) && !moved(BOY, () => run(10, DOWN)), `${name}: player 1 moves nobody`);
        run(6, MASK.y); run(80);
        assert.strictEqual(acting(), 0, `${name}: player 1 opens no ring`);
        run(6, 0, MASK.y); run(80);
        assert.strictEqual(acting(), 4, `${name}: player 2 opens a ring`);
        picture(`dog-only-ring-${name}`);
        run(6, 0, MASK.y); run(80);
        assert.strictEqual(acting(), 0, `${name}: and closes it`);
        assert.ok(moved(DOG, () => dog(40, LEFT)), `${name}: and walks on`);
    }
    place(DOG, 688, 292); run(60);                          // in front of the palace door
    dog(60, UP);
    assert.strictEqual(word(ROOM), PALACE_HALL, `${name}: the Dog goes through the door`);
    for (let i = 0; i < 25 && word(ROOM) === PALACE_HALL; i++) run(200);   // the scene plays by itself
    assert.deepStrictEqual([word(ROOM), out(), word(LEADER)], [SHORE, DOG_OUT, BOY], `${name}: the scene ends on the shore, only the Boy in, who leads`);
    console.log(`  ✓ ${name}: act 2, the Dog alone, then the Boy alone`);

    // Boy only.
    boot(withEntry(rom, ...BOY_ONLY));
    for (let i = 0; i < 60; i++) { run(5, MASK.b); run(30); }
    for (let i = 0; i < 6 && held(BOY); i++) { run(6, MASK.y); run(150); }  // the alchemist's menu closes with Y
    assert.ok(!held(BOY), `${name}: the Boy is let go`);
    poke(BOY + 0x2a, 900);                                   // the shore's enemies do not kill him meanwhile
    assert.ok(moved(BOY, () => run(40, LEFT)), `${name}: player 1 walks him`);
    if (two) {
        assert.ok(!moved(BOY, () => run(40, 0, RIGHT)) && !moved(DOG, () => run(10, 0, DOWN)), `${name}: player 2 moves nobody`);
        run(6, 0, MASK.y); run(80);
        assert.strictEqual(acting(), 0, `${name}: player 2 opens no ring`);
        run(6, 0, MASK.select); run(60);
        assert.deepStrictEqual([word(P2), word(LEADER)], [DOG, BOY], `${name}: player 2's Select does nothing`);
        run(6, MASK.y); run(80);
        assert.strictEqual(acting(), 2, `${name}: player 1 opens his ring`);
        run(6, MASK.y); run(80);
    }
    wait(200);                                              // a hit may have caught him meanwhile
    assert.ok(moved(BOY, () => run(40, RIGHT)), `${name}: the Boy goes on`);
    console.log(`  ✓ ${name}: the Boy alone`);

    // The colosseum: the Boy fights alone; won, the Dog is back.
    // A last blow on the wrong frame leaves the Boy in his reaction while the script walks him: the game's own glitch
    // (vanilla: 8 of 40 starts, docs/2p/one-character-scenes.md), so the fight may be tried at another frame.
    for (const start of [7, 13, 29]) {
        boot(withEntry(rom, wordIs(WEAPON_REQUEST, 2), loadMap(COLOSSEUM, 32, 7)), 700);
        assert.strictEqual(out(), DOG_OUT, `${name}: the colosseum, only the Boy in`);
        talkUntil(() => !held(BOY), `${name}: the fight begins`);
        run(start);
        const vigor = word(VIGOR_ALCHEMIST) + 0x8e;              // the entity spawned after the announcer
        for (let i = 0, waited = 0; i < 300 && waited < 100 && word(ROOM) === COLOSSEUM; i++) {
            if (held(BOY)) { waited++; run(5, MASK.b, MASK.b); run(45); continue; }      // a scene: its texts
            waited = 0;
            poke(BOY + 0x10, word(BOY + 0x10) | 2); poke(BOY + 0x2a, 900);     // the Boy takes no damage
            if (word(vigor + 0x2a) > 1) poke(vigor + 0x2a, 1);
            const [x, y] = spot(vigor); place(BOY, x, y + 22);
            run(4, UP); run(4, MASK.b); run(50);
        }
        if (word(ROOM) !== COLOSSEUM) break;
    }
    assert.notStrictEqual(word(ROOM), COLOSSEUM, `${name}: the fight is won and the party goes on`);
    assert.strictEqual(out(), NONE_OUT, `${name}: both are in again`);
    talkUntil(() => word(ROOM) !== PALACE_HALL && !held(BOY), `${name}: the scene after it ends`);
    run(200);
    if (two) assert.ok(moved(BOY, () => run(40, DOWN)) && moved(DOG, () => run(40, 0, DOWN)), `${name}: each player walks the own character again`);
    console.log(`  ✓ ${name}: the fight alone, and both back`);

    // The pyramid: the Boy goes to the top floor alone.
    const floor = (who: number): number => byte(who === BOY ? 0x2357 : 0x2358);
    boot(withEntry(rom, wordIs(WEAPON_REQUEST, 2), flag(0x22eb, 5), loadMap(PYRAMID, 94, 78)), 1200);
    assert.deepStrictEqual([word(ROOM), out(), word(LEADER)], [PYRAMID_TOP, DOG_OUT, BOY], `${name}: the top floor, the Dog left outside`);
    poke(0x2381, 800); poke(0x2383, 672);                   // where it stood (the game notes it at a Select, two players' ROM always): beside the door
    run(6, MASK.select); run(300);
    assert.deepStrictEqual([word(ROOM), out(), word(LEADER)], [PYRAMID, BOY_OUT, DOG], `${name}: Select goes to the Dog, outside`);
    if (!two) { run(6, MASK.select); run(300); assert.deepStrictEqual([word(ROOM), out()], [PYRAMID_TOP, DOG_OUT], 'vanilla: and back'); continue; }
    assert.deepStrictEqual([word(P2), word(AI1)], [DOG, 0], `${name}: nobody went to the AI`);
    assert.deepStrictEqual(spot(DOG), [800, 672], `${name}: the Dog is where it was left`);
    run(6, 0, MASK.select); wait(300);
    assert.deepStrictEqual([word(ROOM), out(), word(LEADER)], [PYRAMID_TOP, DOG_OUT, BOY], `${name}: player 2's Select goes back to the Boy`);
    // The Boy comes out to the Dog: as in the game the one found there stands stopped until Select, which either player may press.
    run(70, LEFT); run(90, DOWN); wait(250);
    assert.deepStrictEqual([word(ROOM), out(), held(BOY), held(DOG)], [PYRAMID, NONE_OUT, false, true], `${name}: the Boy is outside too, the Dog stands`);
    assert.ok(moved(BOY, () => run(30, RIGHT)) && !moved(DOG, () => run(30, 0, LEFT)), `${name}: only he walks`);
    run(6, 0, MASK.select); wait(100);
    assert.deepStrictEqual([held(BOY), held(DOG), word(LEADER), word(P2), word(AI1)], [true, false, DOG, DOG, 0], `${name}: player 2's Select: the Dog's turn, nobody goes to the AI`);
    assert.ok(!moved(BOY, () => run(30, LEFT)) && moved(DOG, () => run(30, 0, LEFT)), `${name}: now only the Dog walks`);
    // Player 2's goes in: its own floor changes, not the Boy's.
    place(BOY, 800, 672); place(DOG, 752, 672); wait(30); clearTheWay();
    run(60, 0, UP); wait(300);
    assert.deepStrictEqual([word(ROOM), out(), floor(BOY), floor(DOG)], [PYRAMID_TOP, BOY_OUT, 0, 2], `${name}: the one who walked into the door went up`);
    run(6, MASK.select); wait(300);
    assert.deepStrictEqual([word(ROOM), out()], [PYRAMID, DOG_OUT], `${name}: player 1's Select brings the Boy's floor`);
    place(BOY, 752, 672); wait(30); clearTheWay(); run(60, UP); wait(300);
    assert.deepStrictEqual([word(ROOM), out(), floor(BOY), floor(DOG)], [PYRAMID_TOP, NONE_OUT, 2, 2], `${name}: he follows`);
    picture(`pyramid-both-${name}`);
    console.log(`  ✓ ${name}: the pyramid's floors`);
}
console.log('One character in: the scenes play as the game plays them');
