// Unit: the header every Evermore Asar patch shares (play-start/asar/evermore.asm) says what the builders use:
// the free spaces and the party records the tabs assemble against. A value changed on one side only fails here.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { evermoreHeader, evermoreRamNameAt } = require('../../dist/games/evermore/play-start/asar');
const { EMPTY_ROM, FOURTH_MB } = require('../../dist/games/evermore/party-tab/model/patch');
const { CHEAT_MENU_AT, HOLDS_AT } = require('../../dist/games/evermore/play-start');
const { TWO_PLAYERS_RAM } = require('../../dist/games/evermore/party-tab/model/two-players');

test('the header\'s layout is the builders\' layout', () => {
    const v: Map<string, number> = evermoreHeader().values;
    assert.strictEqual(v.get('Dog.ai_state'), 0x4f37 + 0x78, 'a character record by its fields');
    assert.strictEqual(v.get('Character.waypoint'), 0x6a);
    assert.strictEqual(v.get('PAD_START'), 0x1000, 'the SNES names come first');
    assert.strictEqual(v.get('EMPTY_81'), EMPTY_ROM.start);
    assert.strictEqual(v.get('EMPTY_81_END'), EMPTY_ROM.end);
    assert.strictEqual(v.get('EMPTY_FILL'), EMPTY_ROM.filler);
    assert.strictEqual(v.get('FOURTH_MB'), FOURTH_MB.start);
    assert.ok(CHEAT_MENU_AT >= FOURTH_MB.start && HOLDS_AT > CHEAT_MENU_AT, 'the play extras live in the 4th MB');
    assert.ok(v.get('OUR_RAM')! <= TWO_PLAYERS_RAM.state && TWO_PLAYERS_RAM.ai1 + 2 <= v.get('OUR_RAM_END')!, 'our WRAM covers the two-player words');
    assert.strictEqual(v.get('OUR_SLOT_RAM'), TWO_PLAYERS_RAM.slots);
});

test('RAM names for comments: the header\'s first', () => {
    assert.strictEqual(evermoreRamNameAt(0x0f42), 'LEADER');
    assert.strictEqual(evermoreRamNameAt(0x4e89), 'BOY');
    assert.strictEqual(evermoreRamNameAt(0x0ec6), 'PAD_HELD');
    assert.strictEqual(evermoreRamNameAt(0x4e99), 'Boy.flags', "the Boy's and the Dog's fields by the struct");
    assert.strictEqual(evermoreRamNameAt(0x0100), 'FRAME_COUNTER');
    assert.strictEqual(evermoreRamNameAt(0x0102), 'FRAME_COUNTER_2', 'the rest from the MEMORY enum');
    assert.strictEqual(evermoreRamNameAt(0x00ff), undefined);
});
