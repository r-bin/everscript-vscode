// Ownership: puts two-players.asm into the party ROM: the tables the rules and the layouts become,
// the code in empty ROM, and the hooks into the game's routines. Pure: the caller reads the .asm.
// What each hook site does in the game, and the evidence: docs/2p/two-player-mode.md.

import { busU16 } from '../../../../platform';
import { padText } from '../../../../platform/snes/pads';
import { notePiece, noteSwitches } from '../../../../platform/snes/patch-journal';
import { assembleSource, EMPTY_ROM, fill, jml, jsl, nops, patch, selectBlocks, word } from './patch';
import { ACTS, BOY_COLOR_COUNT, BOY_FORM, BOY_RECOLORS, BUTTONS, VANILLA_DOG } from './setup';
import type { Action, Button, PartnerButton, PartySetup, Rule } from './setup';
import type { PartyAsm } from './rom';

const BOY = 0x4e89, DOG = 0x4f37;

/** The WRAM the mode keeps its state in: words from `state`, and a word per script slot. */
export const TWO_PLAYERS_RAM = { state: 0xae00, p2: 0xae0c, ctx: 0xae08, aiHoldsP2: 0xae0e, ai1: 0xae12, sceneLead: 0xae1a, talker: 0xae1c, latch: 0xae1e, slots: 0xb000 } as const;
/** Two boys: the second boy's own things (struct Second of two-players.asm). */
export const SECOND_RAM = { in: 0xae50, loaded: 0xae58, weapon: 0xae5c, ring: 0xae5e, bag: 0xae67, ammo: 0xae85, formulas: 0xae86, levels: 0xaf28, worn: 0xaf42, money: 0xaf48, end: 0xaf54 } as const;

/** What the control code asks for in the pad word, when the layouts are translated before it. */
const CANONICAL: Partial<Record<Action, number>> = { attack: 0x8000, run: 0x0080, ownRing: 0x4000, otherRing: 0x0040, sniff: 0x0020 };

/**
 * A hook in words, for the Asar export: why this place, when the game runs it, what the game did, what
 * happens now; `also` is added to that only in a build with one of its switches. Several sites with one label share the words.
 */
interface HookWords { why: string; when: string; before: string; after: string; also?: readonly [readonly Switch[], string] }
/** A site: its address, the bytes the US ROM has there, the bytes that replace them, and the switches (`SWITCHES`, `PARTS`)
 *  that put it in, any of them; none: always in. */
type Site = [bus: number, was: number[], label: string, now: (code: number) => number[], when?: Switch | readonly Switch[]];
/** Hooks that serve one goal, and why the goal needs them; the export tells them together. */
interface HookGroup { title: string; why: string; hooks: { words: HookWords; sites: Site[] }[] }

/** A site whose own operands change, with no jump to new code: its title, in place of a label. */
const IN_PLACE = "Reads the copy of the Dog's slot in work RAM";
/** Color 0 of that copy (SPRITE_COLORS_DOG is color 1). */
const SLOT_COPY = 0x6367;
const FLASH_READS = 'ldx.w #SPRITE_COLORS_DOG-2 : inx : inx : stx.b LONG_PTR : lda.w #WRAM>>16 : sta.b LONG_PTR+2';
const STATUS_READS = 'ldx.w #SPRITE_COLORS_DOG-2 : ldy.w #0 : lda.l WRAM,x';
/** What such a site becomes, by name. */
const NOW: Readonly<Record<number, string>> = { 0x8f9667: FLASH_READS, 0x8f96cf: FLASH_READS, 0x90c9cd: STATUS_READS, 0x90ca38: STATUS_READS };

/** The game's code at a hook site, by name (the export's `was:` line; it checks them against the ROM's bytes). */
const WAS: Readonly<Record<number, string>> = {
    0x8f9667: 'ldx.w DogStats.palette : inx : inx : stx.b LONG_PTR : lda.w #PALETTES>>16 : sta.b LONG_PTR+2',
    0x8f96cf: 'ldx.w DogStats.palette : inx : inx : stx.b LONG_PTR : lda.w #PALETTES>>16 : sta.b LONG_PTR+2',
    0x90c9cd: 'ldx.w DogStats.palette : ldy.w #0 : lda.l PALETTES,x',
    0x90ca38: 'ldx.w DogStats.palette : ldy.w #0 : lda.l PALETTES,x',
    0x8084a0: 'sta.w PAD_HELD : and.w PAD_UNUSED',
    0x8fb06d: 'ldy.w LEADER : lda.w Character.flags,y',
    0x8faf9c: 'jsl entity_screen_tile_projection',
    0x8cd05c: 'lda.w STEP_BOX : cmp.w ScriptSlot.box,y',
    0x8fad10: 'ldy.b ENTITY : lda.b SEARCH_ANY_BOX',
    0x8ea091: 'lda.w SCREEN_BRIGHTNESS : bit.w #INIDISP_FORCED_BLANK',
    0x8fac84: 'ldy.b ENTITY : lda.w Character.x,y',
    0x908e90: 'phb : phk : plb : jsl enable_nmi_auto_joypad',
    0x8ccf44: 'lda.w #SLOT_RUNS : sta.w ScriptSlot.state,x',
    0x8cd011: 'stx.b RUN_INDEX : sty.b SCRIPT_SLOT',
    0x8fc03e: 'lda.w Character.stats,x : tax : lda.l StatsBank.attack,x',
    0x8cd09c: 'lda.w $0000,y : sta.b SCRIPT_PC',
    0x8cd01b: 'ldx.b RUN_INDEX : inx : inx',
    0x8ceb3e: 'cmp.b ARG : bne script_eval_expression+$109 : lda.w #1',
    0x8cef34: 'lda.w LEADER : sta.b ARG',
    0x8cef3e: 'lda.w LEADER : beq expression_inactive_character+$B : eor.w #BOY : eor.w #DOG : sta.b ARG',
    0x909eb5: 'lda.w Character.x,x : ldy.w Character.y,x',
    0x8eae59: 'lda.w RING_FLAGS : bit.w #RING_NO_PARTNER : bne ring_menu_check_companion_toggle+$29',
    0x8ea766: 'lda.l RingItem.index,x : tax',
    0x8ea861: 'lda.l RingItem.index,x',
    0x8ead38: 'lda.l RingItem.index,x : tax',
    0x8ea201: 'lda.w RING_CALLER : sta.b ENTITY',
    0x8ce3cb: 'jsl save_menu_slot_picker_loop',
    0x8dd432: 'jsl save_menu_sram_slot_checksum_and_validator',
    0x8db4dd: 'jsl save_slot_load',
    0x91ad0a: 'jsl status_effect_apply',
    0x91b193: 'lda.l WRAM+FORMULA_LEVELS,x',
    0x91b3b1: 'lda.w FORMULA_LEVELS,x : asl a',
    0x919e1d: 'lda.w FORMULA_LEVELS,x : cmp.b EFFECT_LEVEL_LOW',
    0x8ea0ea: 'lda.l WRAM+Character.x,x',
    0x8ea341: 'lda.w RING_CALLER : cmp.w #BOY',
    0x8eae61: 'lda.w RING_CALLER : eor.w #BOY^DOG',
    0x8ea0f5: 'lda.l WRAM+Character.y,x',
    0x8e9a13: 'ldx.w WEAPON : cpx.b RING_WEAPON',
    0x8ea49a: 'ldx.w WEAPON : lda.l weapon_entries,x',
    0x8eb476: 'ldx.w WEAPON : cpx.b RING_WEAPON : beq ring_draw_items+$143 : jmp ring_draw_items+$190',
    0x8e91d0: 'cmp.w #WEAPON_BAZOOKA : bne ring_weapons_choose+$3C',
    0x8e9213: 'sep #$20 : sta.l WRAM+AMMO_SELECTED',
    0x8e9a74: 'lda.w AMMO_SELECTED : and.w #$00FF',
    0x8ea58b: 'ldx.w WEAPON : cpx.w #WEAPON_BAZOOKA',
    0x90831e: 'lda.w AMMO_SELECTED : and.w #$00FE',
    0x90dd58: 'lda.w BoyStats.attack : sta.w Projectile.power,y',
    0x8f97c0: 'lda.w DOG_ATTACK_LEVEL : cmp.w #KILLS_FULL',
    0x8f973e: 'ldx.w WEAPON : cpx.w #WEAPON_BAZOOKA',
    0x8f8262: 'ldx.w WEAPON : lda.w WEAPON_LEVELS+1,x',
    0x8fcee4: 'cmp.w DOG_CHARGE_MAX : bcc player_human_control_dog+$20 : lda.w DOG_CHARGE_MAX',
    0x8f84b4: 'lda.w #0 : ldx.w WORN_CHEST',
    0x8f8643: 'ldx.w WORN_COLLAR : beq companion_stats_scaling_and_form_rebuild+$E7',
    0x8e9250: 'lda.l ARMOR_RECORDS-2,x',
    0x8eb48d: 'lda.l ARMOR_RECORDS-2,x',
    0x8e8ff2: 'lda.l ARMOR_RECORDS-2,x',
    0x8f869c: 'tax : lda.b KILL_MONEY : clc',
    0x8cdb1b: 'lda.w #FREEZE_BOY : bra freeze_characters',
    0x8cdac5: 'lda.w #FREEZE_BOY : bra unfreeze_characters',
    0x8cef20: 'lda.w BOY_PTR : sta.b ARG',
    0x8fc17f: 'ldx.b ENTITY : txa : sta.w Character.target,y',
    0x919cf2: 'jsl dispatch_hit_reaction_and_knockback',
    0x8dbcad: 'jsl alchemy_ring_put',
    0x8cdf9c: 'jsl alchemy_menu_selection_loop',
    0x8cefbd: 'jsl shop_mode_catalog_loader',
    0x8cf001: 'jsl shop_inventory_menu_setup',
    0x8e92e0: 'jsl status_menu_boy_stats_screen_formatter',
    0x8da9a0: 'lda.w #0 : sta.w PAGE_TITLE+Window.left',
    0x8dafda: 'lda.w #DOG_PAGE_PICTURE : ldx.w #DOG_PAGE_PICTURE_AT',
    0x8da997: 'bit.w #PAD_Y|PAD_START : bne stats_page_boy_loop+$2A9',
    0x8d883e: 'lda.w DOG_MARKER : sta.b LONG_PTR',
    0x8d8931: 'lda.w #SPRITE_SEARCH&$FFFF : sta.b LONG_PTR',
    0x8d894e: 'lda.w #SPRITE_FIGHT&$FFFF : sta.b LONG_PTR',
    0x8d895d: 'lda.w #FIGHT_X : sta.b SPRITE_X',
    0x8d8664: 'lda.w RING_CALLER : cmp.w #DOG',
    0x8e93c9: 'jsl ring_menu_character_stats_card_render',
    0x8e941c: 'jsl menu_open_delay_frames_and_input_flush',
};

/** Any of the two boys' Own toggles: they keep Second, whose things are swapped into the game's places while he acts and saved with the save. */
const OWN_ANY: readonly Switch[] = ['OWN_THINGS'];

/** The reset at a room's start: for the scripts' pads and for the step-on areas. */
const ROOM_ENTER: readonly Switch[] = ['OWN_SCRIPTS'];   // P2_STEP_ON needs it

const HOOK_GROUPS: readonly HookGroup[] = [
    {
        title: "Each player's buttons reach the game",
        why: 'The game reads pad 1 (pad 2 only when port 1 is empty) in about sixty places and nothing else. Instead of changing all of them, the two words '
            + 'they read (PAD_HELD held, PAD_UNUSED held, minus what an action used up) are filled with the pad of whoever acts right now (Two.ctx): the '
            + "player of the character being moved, the player who opened a menu or started a script. These hooks are "
            + 'where the pads come in and where the game decides who acts.',
        hooks: [
            { words: { why: 'Where the game starts its pad update, in the NMI.', when: 'Every frame, in the NMI, right after the console read the pads.',
                before: 'Pad 1 alone: the game updated its two words from it.', after: "Alone, nothing changes: the game updates its words as before. Both in: what the game used up is noted for who acted, and the words become player 1's own, so the game updates player 1's pad itself. While our code changes the words, carry set skips the update for that frame." },
              sites: [[0x80847a, [0xad, 0xc6, 0x0e, 0x4d, 0x04, 0x01], 'pads_in', (c) => [...jsl(c), 0xb0, 0x29]]] },
            { words: { why: 'Where the game stores the pad it read; its own last store follows.', when: 'Every frame, in the NMI, after pads_in.',
                before: 'Pad 1 became the game\'s words.', after: "Player 2's pad is read and kept apart. Both in: player 1's words are kept, and the game's words get the pad of whoever acts (both merged when nobody does)." },
              sites: [[0x8084a0, [0x8d, 0xc6, 0x0e, 0x2d, 0x04, 0x01], 'pads_out', (c) => [...jsl(c), ...nops(2)]]] },
            { words: { why: 'The field tick asks here, once a frame, for the button chords that switch characters.', when: 'Every frame on the field (not in menus or text).',
                before: 'Select switched between the Boy and the Dog.', after: "Player 2 takes the Dog on the first field frame with pads in both ports (player 1 plays the Boy). Then each AI button hands the own character to the AI and takes it back. The game's check runs only for a room's own Select script, so Select never switches characters.",
                also: [['SECOND_BOY_WEAPON'], " Also gives the second boy the Boy's weapon animations, and with SECOND_BOY_COLORS its colours."] },
              sites: [[0x8ee426, jsl(0x8cf121), 'field_pads', jsl]] },
            { words: { why: 'The start of a game session: a new game and a loaded save run it (the calls at $80:8C74 and $80:B3A0).', when: 'Starting or loading a game (and so after a game over, when the game goes back to a save).',
                before: 'The session was set up.', after: "Both are reset (player 2's character to the AI, player 1's own back) and the game's words are player 1's pad again; player 2 takes the Dog again on the first field frame.",
                also: [OWN_ANY, " The second boy's things are reset too, unless a save was just loaded (Second.loaded, second_load)."] },
              sites: [[0x808cc9, jsl(0x809685), 'session_start', jsl]] },
        ],
    },
    {
        title: 'Both characters are played',
        why: 'The game has one played character, the leader the camera follows, and gives the other to the companion AI. '
            + 'With two players both characters are played, each by its own pad.',
        hooks: [
            { words: { why: 'The choice "the leader gets the pad, the other the AI", once in the Boy\'s behaviour and once in the Dog\'s.', when: 'Every frame, for each character.',
                before: 'Only the leader was played; the partner followed the AI.', after: "A character a player plays is moved by that player's pad; one handed to the AI still follows it." },
              sites: [[0x8fd05e, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0x88, 0xcd], 'party_tick', (c) => [...jml(c), ...nops(4)]],
                  [0x8fd0a8, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0xcc, 0xce], 'party_tick', (c) => [...jml(c), ...nops(4)]]] },
        ],
    },
    {
        title: 'One talk or check at a time',
        why: 'B at a person, sign or pot starts a script. Scripts hand values to each other through shared words (the loot mailbox at $2391, '
            + 'and others), and one player can never start two such scripts at once; two players could, so a second one waits. '
            + 'With OWN_SCRIPTS both hooks also note who pressed B, for the script that starts.',
        hooks: [
            { words: { why: 'The routine that looks for what is in front of a character; the Boy\'s and the Dog\'s control code call it ($8F:CE49, $8F:CF7B).', when: 'A played character presses B.',
                before: 'What was in front started its script at once.', after: "It waits while the partner's own script holds the partner or a text is open." },
              sites: [[0x8fac84, [0xa4, 0x4c, 0xb9, 0x1a, 0x00], 'check_trigger', (c) => [...jml(c), ...nops(1)], ['OWN_SCRIPTS', 'ONE_AT_A_TIME']]] },
            { words: { why: 'The talk code starting the script of the character talked to.', when: 'A played character talks to someone.',
                before: 'The script started at once.', after: 'The same wait as for checking.' },
              sites: [[0x8fac5d, jsl(0x8cce4d), 'talk', jsl, ['OWN_SCRIPTS', 'ONE_AT_A_TIME']]] },
        ],
    },
    {
        title: 'A script remembers who started it',
        why: 'Each script slot keeps the player who started it: the wait for one talk or check at a time asks whose '
            + 'scripts run, and with OWN_SCRIPTS each script reads its own player\'s pad.',
        hooks: [
            { words: { why: 'Where the allocator marks a new script slot as running.', when: 'A script starts.',
                before: 'The slot was marked as running.', after: 'Also notes who acts now as the script\'s player, and which character pressed B for it; a script it calls or starts means the same one.' },
              sites: [[0x8ccf44, [0xa9, 0x02, 0x00, 0x9d, 0x03, 0x00], 'slot_new', (c) => [...jsl(c), ...nops(2)], ['OWN_SCRIPTS', 'ONE_AT_A_TIME']]] },
        ],
    },
    {
        title: 'A ring menu answers who opened it',
        why: 'A ring menu pauses the game and reads the pad words. Without this both pads would steer it.',
        hooks: [
            { words: { why: 'The routine that runs a ring menu the control code asked for (ring_menu_open); the game calls it from the two places that open one ($8E:E520, $8E:E53F).', when: 'A ring button was pressed and the menu opens (the game pauses).',
                before: 'Pad 1 steered the menu.', after: "Who asked for it steers it; the other pad is ignored until it closes. Then nobody acts again.",
                also: [OWN_ANY, " The things of the boy whose menu it is are in the game's places while it is open."] },
              sites: [[0x8ea091, [0xad, 0x06, 0x01, 0x89, 0x80, 0x00], 'ring_open', (c) => [...jml(c), ...nops(2)], 'OWN_RINGS']] },
        ],
    },
    {
        title: 'Player 2 charges like the leader',
        why: 'The weapon charge lets only the leader go past 100 %. With two players the other one is played too.',
        hooks: [
            { words: { why: 'The test "is this the leader?" in the weapon charge.', when: 'Every frame, while a character charges its attack.',
                before: 'Only the leader could charge past 100 % (the power levels of a held attack); the AI partner stopped there.', after: 'Every character a player moves charges like the leader; one the AI still steers stops at 100 %, as in the game.' },
              sites: [[0x8fcc77, [0xc0, 0x89, 0x4e, 0x90, 0x58, 0xcc, 0x42, 0x0f, 0xf0, 0x53], 'charge_limit', (c) => [...jsl(c), 0xb0, 0x57, ...nops(4)], 'CHARGE']] },
        ],
    },
    {
        title: 'A script answers its own player',
        why: 'A text, a chest or a scene runs for many frames. The buttons it waits for must be those of the player who '
            + 'started it, even while the other player walks on, so the pads are switched around each script\'s turn. '
            + 'Scripts also say "the active character", which in the game is always the leader. With two players it is '
            + 'player 1\'s character, with the exceptions listed at script_active: who walked into an area or pressed B, loot, doors, the pyramid '
            + 'and scenes that choose somebody.',
        hooks: [
            { words: { why: 'The scheduler, just before and just after one script\'s turn.', when: 'Every frame, for every running script.',
                before: 'Every script read pad 1.', after: 'During its turn a script reads its own player\'s pad; afterwards the pads are put back.',
                also: [OWN_ANY, " The first boy's things are back in the game's places after every turn."] },
              sites: [[0x8cd011, [0x86, 0x80, 0x84, 0x7e], 'slot_turn', jsl, 'OWN_SCRIPTS'], [0x8cd01b, [0xa6, 0x80, 0xe8, 0xe8], 'slot_done', jsl, 'OWN_SCRIPTS']] },
            { words: { why: 'The reset of the room\'s state: entering a room, the script command that loads one, and the room drawn again after a full-screen ring menu ($8E:9898).', when: 'A room starts or is drawn again.',
                before: "The room's state was reset.", after: 'Also: nobody acts, so the room\'s enter script answers to both pads; a player put into an area by the door waits until leaving it once, so nobody is thrown straight back.' },
              sites: [[0x908e90, [0x8b, 0x4b, 0xab, 0x22, 0x07, 0x85, 0x80], 'room_enter', (c) => [...jml(c), ...nops(3)], ROOM_ENTER]] },
            { words: { why: 'The script command that puts a character in control.', when: 'A scene hands control to the Boy or the Dog.',
                before: 'The leader changed: the camera moved and the palette flashed.', after: 'The camera moves there; the character it asked for is "active" while it leads (5 at script_active); the rest of the scene answers to both pads.' },
              sites: [[0x8ce5a5, [0xcd, 0x42, 0x0f, 0xf0, 0x04, ...jsl(0x8cf1a7)], 'script_control', (c) => [...jsl(c), ...nops(5)], 'OWN_SCRIPTS']] },
            { words: { why: 'The script values "active", "inactive" and "is the camera on the Dog".', when: 'A script reads one of them.',
                before: 'Each answered by the leader.', after: 'With two players: who walked into the area or pressed B that started the script; else player 1\'s character, or player 2\'s when a scene left player 1\'s out; the character a scene put in control while it leads; inside the loot scripts, who opened them; where a room has a script on Select (the pyramid), who started the script. Alone, the leader.' },
              sites: [[0x8cef34, [0xad, 0x42, 0x0f, 0x85, 0x02], 'operand_active', (c) => [...jsl(c), 0xea], 'OWN_SCRIPTS'],
                  [0x8cef3e, [0xad, 0x42, 0x0f, 0xf0, 0x06, 0x49, 0x89, 0x4e, 0x49, 0x37, 0x4f, 0x85, 0x02], 'operand_inactive', (c) => [...jsl(c), 0x80, 0x07, ...nops(7)], 'OWN_SCRIPTS'],
                  [0x8cef5e, [0xad, 0x42, 0x0f, 0xcd, 0x40, 0x0f], 'operand_on_dog', (c) => [...jsl(c), ...nops(2)], 'OWN_SCRIPTS']] },
            { words: { why: 'The script operator ==, where it compares its two values.', when: 'A script compares two values.',
                before: 'Equal or not.', after: "The same, but in a talk the second boy started the two characters' records count as each other: \"is the active character the Boy?\" is yes for him, and he gets a Boy's lines and lessons." },
              sites: [[0x8ceb3e, [0xc5, 0x02, 0xd0, 0x0a, 0xa9, 0x01, 0x00], 'script_equal', (c) => [...jsl(c), ...nops(3)], 'SECOND_BOY_TALKS']] },
            { words: { why: 'The script command that lets a character walk again.', when: 'A talk or scene ends.',
                before: 'The character it names was free.', after: "The same, but in a talk the second boy started his release frees the first boy too: the game's inns lead the Boy to bed and then free only who asked." },
              sites: [[0x8cdb15, jsl(0x8fcd4d), 'unfreeze_asker', jsl, 'SECOND_BOY_TALKS']] },
            { words: { why: 'The script commands animate and animate_and_wait, where they look an animation up by its number.', when: 'A scene lets a character sleep, fall, sit or jump.',
                before: "The animation asked for played.", after: "The same, but the second boy takes the Boy's pose where a scene names the Dog's: he slept, fell and sat as a dog in the Boy's colours, and a talk took him for the Dog meanwhile." },
              sites: [[0x8ce13c, [0xbf, 0x92, 0x3c, 0xc4], 'second_boy_poses', jsl, 'SECOND_BOY_TALKS']] },
        ],
    },
    {
        title: 'Doors and step-on areas work for both',
        why: 'Doors and many scenes are step-on areas: walking into one starts its script. The game asks only whether the '
            + 'leader is in one. With two players either may walk into it, and the script must then mean that player\'s '
            + 'character, wherever the camera is.',
        hooks: [
            { words: { why: 'The test for the leader in the step-on area search.', when: 'Every frame on the field.',
                before: 'Only the leader set off areas: its flags (CHAR_HELD), its cell (CELL_TRIGGER), then the search for its box, to its `plb : rtl` at leader_step_on_cell_test+$16 ($8F:B08E).', after: "Alone, step_on loads what the hook replaced and returns carry clear: the game's own test runs on. While both play, each played character sets off the areas it walks into, with its own \"which area am I in\" word, and the script belongs to its player. One the AI plays sets off none; with both the AI's, the leader does, as in the game. Carry set then branches to the rtl, past the game's test." },
              sites: [[0x8fb06d, [0xac, 0x42, 0x0f, 0xb9, 0x10, 0x00], 'step_on', (c) => [...jsl(c), 0xb0, 0x1b], 'P2_STEP_ON']] },
            { words: { why: 'The script command that loads a room, before the room is reset.', when: 'A door, or any script that changes the room.',
                before: 'The leader, who had opened the door, came out first and was "active" in the new room\'s script.', after: "The same: the one who opened it leads into the room; after player 2's door player 1's (with a camera button, whoever took the camera) leads again once no script holds the two (with !CAMERA_BOY; without it, from player 1's next door on)." },
              sites: [[0x8cdb9c, jsl(0x908e90), 'room_leader', jsl, 'P2_STEP_ON']] },
            { words: { why: 'A script that waits until its area is left (the desert\'s wind) compares that word here.', when: 'Every turn of such a script.',
                before: 'It waited until the leader left.', after: 'It waits until neither character is in the area.' },
              sites: [[0x8cd05c, [0xad, 0x29, 0x24, 0xd9, 0x05, 0x00], 'step_left', (c) => [...jsl(c), ...nops(2)], 'P2_STEP_ON']] },
            { words: { why: "The step-on search's own box test, where it has found a box and goes on to start the box's script.", when: 'Each search that finds a box (the B search shares this scanner; it never asks where a character stands, so it runs on as before).',
                before: "The box's script started (unless it was the latched one).", after: "The same, except while the patch asks the game's search where a character stands: then it notes the box and leaves the search, so each player's latch decides whether it starts." },
              sites: [[0x8fad10, [0xa4, 0x4c, 0xa5, 0x14], 'step_found', jsl, 'P2_STEP_ON']] },
        ],
    },
    {
        title: 'Nobody is stuck at the edge of a room',
        why: "A step must end at least 14 px inside the room's left and right edges (7 px at the top and bottom). An entrance puts the partner 16 px behind whoever walked "
            + "in. At the pyramid's east side that is outside this box, and there every step is refused. The AI gets away, tested against nothing on its trail.",
        hooks: [
            { words: { why: "The movement probe's test of a step against the room's edge and walls.", when: 'Every step tested against walls and other characters: the two of the party and most enemies (not the AI on its trail).',
                before: 'A step that ends outside the box was refused.', after: 'The same, but for the two characters a refused step that leads no further out is tested once more as if at the edge of the box, walls too; nobody walks out of the room. Alone, the game\'s answer stands.' },
              sites: [[0x8faf9c, jsl(0x909561), 'walk_from_edge', jsl, 'EDGE_WALK']] },
        ],
    },
    {
        title: "The partner's ring button inside an open menu",
        why: "In an open ring menu the partner's ring button (X) changes to the other character's menu. The rule for X "
            + '(PARTNER_RING) decides whether it may, and with "Partner steers" the menu goes to the partner\'s player.',
        hooks: [
            { words: { why: 'The test whether X may change the menu.', when: 'Every frame while a ring menu is open.',
                before: 'X changed the menu whenever the partner could have one.', after: 'While both play, only as PARTNER_RING allows for who acts.' },
              sites: [[0x8eae59, [0xad, 0xab, 0x05, 0x89, 0x01, 0x00, 0xd0, 0x21], 'ring_switch', (c) => [...jsl(c), ...nops(2), 0xd0, 0x21], 'PARTNER']] },
            { words: { why: 'Where the menu changes and the game uses up the press.', when: 'X changed the menu.',
                before: 'The press was used up; the same pad went on steering.', after: 'With 2 in PARTNER_RING the menu is handed to the partner\'s player.' },
              sites: [[0x8eae79, jsl(0x808597), 'ring_handed', jsl, 'PARTNER']] },
        ],
    },
    {
        title: "The camera stays on one player's character",
        why: "The camera follows the leader, and the game's AI plays only the other character, so handing a character to the AI would "
            + 'move the camera. This keeps it where it was: on player 1\'s character, or, with a camera button, on that of the player who took it last.',
        hooks: [
            { words: { why: "Where the field camera reads where the leader stands (the camera's second actor is untouched).", when: 'Every field frame that follows a character (no fixed scene camera).',
                before: "The leader's place.", after: "The place of the character that has the camera, also while the AI plays it; the leader's when a scene chose that one or left the first out.",
                also: [['CAMERA_BETWEEN'], " With CAMERA_BETWEEN: while both play, that place moved towards the other one's until both are in view."] },
              sites: [[0x909eb5, [0xbd, 0x1a, 0x00, 0xbc, 0x1c, 0x00], 'camera_target', (c) => [...jsl(c), ...nops(2)], 'CAMERA_BOY']] },
        ],
    },
    {
        title: 'The second boy casts and uses his own',
        why: "With two boys both have the Boy's rings, so the game takes the Boy as the caster of every formula and the user of every item: the "
            + 'routines read RING_CALLER. Before the three calls that start one, RING_CALLER names the boy whose menu it is; the next ring of the '
            + 'menu starts with the Boy in it again.',
        hooks: [
            { words: { why: "The alchemy, items and Call Bead rings' call of what was chosen (jsr (ALCHEMY_RING_ACTIONS,x) and its kin), just before it.", when: 'A formula, an item or a Call Bead is chosen.',
                before: 'The Boy cast or used it.', after: 'The boy whose menu it is does, and the target cursor starts on him.' },
              sites: [[0x8ea766, [0xbf, 0x06, 0x00, 0x8e, 0xaa], 'second_boy_casts', (c) => [...jsl(c), 0xea], 'SECOND_BOY_CASTS'],
                  [0x8ea861, [0xbf, 0x06, 0x00, 0x8e], 'second_boy_casts', jsl, 'SECOND_BOY_CASTS'],
                  [0x8ead38, [0xbf, 0x06, 0x00, 0x8e, 0xaa], 'second_boy_casts', (c) => [...jsl(c), 0xea], 'SECOND_BOY_CASTS']] },
            { words: { why: 'Where each ring of an open menu starts and takes its character (ring_menu_run: runs the open ring menu, a shop\'s too).', when: 'A menu opens or goes on to another ring.',
                before: 'RING_CALLER.', after: "The same; the second boy's menu goes on as a Boy's when nothing was cast." },
              sites: [[0x8ea201, [0xad, 0xa7, 0x05, 0x85, 0x4c], 'ring_comes_up', (c) => [...jsl(c), 0xea], 'SECOND_BOY_CASTS']] },
        ],
    },
    {
        title: "The second boy's menu is his own",
        why: "The game has a menu for the Boy and one for the Dog, each with its own request. With two boys the Dog's request opens the second boy's: ring_open "
            + "makes RING_CALLER the Boy (it chooses the rings and what their choices do) and notes whose menu it is (Two.ring_of), so his weapons, armour and "
            + 'formulas show whoever opened it and whoever steers it. What is left is the change by X inside an open menu, and where the menu is placed.',
        hooks: [
            { words: { why: "The test whether the other character is free, before X may change the menu.", when: 'Every frame while a ring menu is open.',
                before: 'The other one than RING_CALLER.', after: 'The other one than whose menu it is.' },
              sites: [[0x8eae61, [0xad, 0xa7, 0x05, 0x49, 0xbe, 0x01], 'menu_partner', (c) => [...jsl(c), ...nops(2)], 'SECOND_BOY_RING']] },
            { words: { why: "Where X, pressed inside an open menu, goes from the Boy's rings to the Dog's or back (ring_menu_run).", when: 'X changes the open menu.',
                before: "The Dog's rings after the Boy's.", after: "Between two boys the Boy's rings again, filled with the other boy's things; with a real Dog as before." },
              sites: [[0x8ea341, [0xad, 0xa7, 0x05, 0xc9, 0x89, 0x4e], 'menu_change', (c) => [...jsl(c), ...nops(2)], 'SECOND_BOY_RING']] },
            { words: { why: "The two reads of RING_CALLER's place an opening ring is drawn around; the game's own lines store them (ring_menu_run).", when: 'A ring opens.',
                before: 'Around the Boy.', after: "Around the boy whose menu it is, who is also the camera's second character while it is open." },
              sites: [[0x8ea0ea, [0xbf, 0x1a, 0x00, 0x7e], 'ring_x', jsl, 'SECOND_BOY_RING'], [0x8ea0f5, [0xbf, 0x1c, 0x00, 0x7e], 'ring_y', jsl, 'SECOND_BOY_RING']] },
        ],
    },
    {
        title: "A script the second boy's player started uses his things",
        why: "A script's commands name only the bag and the purse; the rest (ring, levels, armour) is six times the bytes, and only the menus a "
            + 'script opens read it: an alchemist and a shop. So those are swapped for the menu alone, not every frame of a long scene.',
        hooks: [
            { words: { why: "Where a script's turn comes to its next command; a turn that only waits ends before it.", when: 'A script runs commands.',
                before: 'It used the one bag and purse.', after: "They are his when his player started the script, until its turn ends (slot_done)." },
              sites: [[0x8cd09c, [0xb9, 0x00, 0x00, 0x85, 0x82], 'slot_runs', (c) => [...jsl(c), 0xea], OWN_ANY]] },
            { words: { why: "The script commands' calls of the alchemist's menu and of the two shop rings.", when: 'A script opens one of them.',
                before: "It showed the one Boy's things.", after: "All of the second boy's are in when his player started the script, until its turn ends." },
              sites: [[0x8cdf9c, jsl(0x8db98f), 'script_alchemist', jsl, OWN_ANY], [0x8cefbd, jsl(0x8e9fa8), 'script_shop', jsl, OWN_ANY], [0x8cf001, jsl(0x8e9ebe), 'script_stock', jsl, OWN_ANY]] },
        ],
    },
    {
        title: "The second boy's things are saved and loaded with the save",
        why: "The game keeps one of each: alchemy ring, formula and weapon levels, ingredients, consumables, weapon in hand, armour worn, purse. The second boy's own (Second) are swapped "
            + "into those places while his menu is open (ring_open) and while his player's script uses them (slot_runs, script_menu). A save slot keeps the game's places only, so the save must have the first boy's in them, and the second boy's own go into a block per slot "
            + 'in the battery RAM the game never uses (SECOND_SAVE_SRAM, past the four slots); the vanilla slot stays as it is, so saves load in both '
            + "directions. The block carries the slot's checksum word: a slot saved later without him does not match it, and he starts with nothing of his own.",
        hooks: [
            { words: { why: "The save script's call of the slot picker, which writes the game's places into the chosen save slot.", when: 'A save point opens the save menu.',
                before: 'The one set of things was saved.', after: "The first boy's are saved, whoever started the script; his things come back afterwards." },
              sites: [[0x8ce3cb, jsl(0x8dd303), 'save_first', jsl, OWN_ANY]] },
            { words: { why: 'The one call in the slot picker that writes a slot into battery RAM.', when: 'A slot is saved.',
                before: 'Only the slot was written.', after: "The second boy's block is written right after it, so switching off on the save screen loses nothing." },
              sites: [[0x8dd432, jsl(0x8db1d2), 'save_second', jsl, OWN_ANY]] },
            { words: { why: "The load path's one call of the routine that copies the chosen slot into WRAM; the session start runs after it.", when: 'A save is loaded from the title menu (after a game over too: the game starts over at the logo).',
                before: 'Only the one set of things came back.', after: "Then the second boy's block, if it belongs to that save, gives him his things; the session start keeps them." },
              sites: [[0x8db4dd, jsl(0x8db4fa), 'second_load', jsl, OWN_ANY]] },
        ],
    },
    {
        title: 'A formula sits on one boy\'s ring only',
        why: "With each boy's own alchemy ring, the alchemist's menu (opcode $63) puts formulas on the ring of the boy whose player started it "
            + '(it runs inside its script\'s turn). Its one call that adds a formula is where a formula already on the other boy\'s ring is refused.',
        hooks: [
            { words: { why: "The alchemist's menu's call that puts the chosen formula into the first empty slot of the ring.", when: 'A formula not on the ring is chosen in the menu.',
                before: 'It went on the one ring, unless the ring was full.', after: "It goes on the starter's ring, unless that is full or the other boy has it on his: then nothing changes, as with a full ring." },
              sites: [[0x8dbcad, [0x22, 0x90, 0xcc, 0x91], 'alchemy_put', jsl, 'OWN_ALCHEMY_RING']] },
        ],
    },
    {
        title: 'Each boy wears his own colours',
        why: "Both boys wear the same palettes in bank $90, one per kind of weapon (colours 1-11 the boy, 12-14 the weapon), and that bank has no room for "
            + "more. So the second boy's colours are put over the copy the game keeps in work RAM of the palette in his slot, and what reads his colours "
            + 'from the ROM later reads that copy.',
        hooks: [
            { words: { why: 'The end of load_sprite_palette, which every sprite palette goes through: the palette is in work RAM, its upload comes next.', when: 'A sprite palette is loaded: a room, a weapon, a new act, the end of an effect.',
                before: 'The palette went to the screen as the ROM has it.', after: "In the second boy's slot colours 1-11 are his act's (SECOND_COLORS); 12-14 stay the weapon's. Any other slot or palette: the game's." },
              sites: [[0x90cfb1, jsl(0x90cfb8), 'second_boy_colors', jsl, 'SECOND_BOY_PAINT']] },
            { words: { why: "The low-HP flash fades between red and the palette it reads from the ROM.", when: "The second boy leads with little HP: the flash begins, and fades back.",
                before: "It faded from and to the ROM's palette.", after: 'It fades from and to his colours.' },
              sites: [0x8f9667, 0x8f96cf].map((at): Site => [at, [0xae, 0x79, 0x0a, 0xe8, 0xe8, 0x86, 0x26, 0xa9, 0x90, 0x00, 0x85, 0x28], IN_PLACE, () => [0xa2, ...word(SLOT_COPY), 0xe8, 0xe8, 0x86, 0x26, 0xa9, 0x7e, 0x00, 0x85, 0x28], 'SECOND_BOY_PAINT']) },
            { words: { why: 'A status effect tints a copy of the palette, taken from the ROM.', when: 'Each step of a status effect on the second boy, and its end.',
                before: "The ROM's palette was copied.", after: 'His colours are copied, by the same loop.' },
              sites: [0x90c9cd, 0x90ca38].map((at): Site => [at, [0xae, 0x79, 0x0a, 0xa0, 0x00, 0x00, 0xbf, 0x00, 0x00, 0x90], IN_PLACE, () => [0xa2, ...word(SLOT_COPY), 0xa0, 0x00, 0x00, 0xbf, 0x00, 0x00, 0x7e], 'SECOND_BOY_PAINT']) },
        ],
    },
    {
        title: 'The second boy strikes with the weapon in his hand',
        why: "Every attack takes its power from the attacker's stats record in one routine, scale_damage_by_stamina, before the charge scales it. "
            + "The Boy's record holds his weapon's power; the Dog's, where the second boy lives, holds none. So for the Dog's character, while his place "
            + "shows the second boy, the weapon he holds is added there, as the game adds the Boy's.",
        hooks: [
            { words: { why: "scale_damage_by_stamina reads the attacker's attack (+$19 of its stats record).", when: 'Every strike, shot and contact hit, for any attacker.',
                before: "The Dog's attack, whatever the second boy holds.", after: "The Dog's attack plus the power of the weapon he holds (his own, or the first boy's he mirrors), a quarter more for the swords and the bone, as the Boy's. Unarmed and for anyone else: the game's." },
              sites: [[0x8fc03e, [0xbd, 0x60, 0x00, 0xaa, 0xbf, 0x19, 0x00, 0x8e], 'weapon_power', (c) => [...jsl(c), ...nops(4)], 'SECOND_BOY_WEAPON']] },
            { words: { why: "A shell's power is the Boy's attack, which holds the shell's while he has the Bazooka.", when: 'The Bazooka fires.',
                before: "The Boy's attack, whoever fired.", after: "The second boy's shell has its own power." },
              sites: [[0x90dd58, [0xad, 0x3f, 0x0a, 0x99, 0x28, 0x00], 'shell_power', (c) => [...jsl(c), ...nops(2)], 'SECOND_BOY_WEAPON']] },
        ],
    },
    {
        title: 'Each boy holds his own weapon',
        why: "The game keeps one weapon in hand (WEAPON) and reads it in its weapons ring in three places: where the cursor starts, the attack shown beside "
            + "the chosen weapon's, and the small face on the weapon in hand. The second boy's (Second.weapon) is read there instead in his "
            + "menu, both boys' weapons get a face, and the ring's choice goes to the boy whose menu it is; neither may take the other's weapon but the bone.",
        hooks: [
            { words: { why: 'The weapons ring builder (ring_weapons_build) puts its cursor on the weapon in hand.', when: 'The weapons ring opens.',
                before: "On the Boy's weapon.", after: "On the weapon of the boy whose menu it is." },
              sites: [[0x8e9a13, [0xae, 0xba, 0x0a, 0xe4, 0x12], 'ring_held_cmp', (c) => [...jsl(c), 0xea], 'OWN_WEAPON']] },
            { words: { why: "The weapons ring shows the held weapon's attack beside the chosen one's.", when: 'Every redraw of the weapons ring.',
                before: "The Boy's weapon's.", after: "The weapon's of the boy whose menu it is." },
              sites: [[0x8ea49a, [0xae, 0xba, 0x0a, 0xbf, 0x74, 0x38, 0xc4], 'ring_held_entry', (c) => [...jsl(c), ...nops(3)], 'OWN_WEAPON']] },
            { words: { why: 'The weapon skill screen picks its page (swords, axes, spears), cursor and picture by WEAPON, from its first call to its last.', when: 'Weapon Skill is chosen in the ring, and left.',
                before: "It showed the Boy's weapon.", after: "WEAPON is the weapon of the boy whose menu it is while the screen is open, and the first boy's again when it closes." },
              sites: [[0x8e93c9, jsl(0x8d896c), 'skill_open', jsl, 'OWN_WEAPON'], [0x8e941c, jsl(0x8ee56a), 'skill_close', jsl, 'OWN_WEAPON']] },
            { words: { why: "The ring's item drawing puts a small face on the weapon in hand.", when: 'Every frame the weapons ring is drawn, for each weapon.',
                before: "One face, on the Boy's weapon.", after: "A face on each boy's weapon: two, or one when both hold the bone." },
              sites: [[0x8eb476, [0xae, 0xba, 0x0a, 0xe4, 0x12, 0xf0, 0x03, 0x4c, 0xcd, 0xb4], 'ring_face', (c) => [...jsl(c), 0xf0, 0x04, 0x4c, 0xcd, 0xb4, 0xea], 'OWN_WEAPON']] },
            { words: { why: "The weapons ring's choice, before it asks for the Bazooka's ammunition or the weapon (WEAPON_REQUEST).", when: 'A weapon is chosen in the weapons ring.',
                before: 'The Boy took it.', after: "The other boy's weapon (but the bone) closes the ring with nothing changed, as the weapon in hand does; the second boy's player's choice becomes his weapon and the ring closes; the first boy's goes on as in the game. The Bazooka asks either for its ammunition." },
              sites: [[0x8e91d0, [0xc9, 0x1a, 0x00, 0xd0, 0x13], 'ring_pick', (c) => [...jml(c), 0xea], 'OWN_WEAPON']] },
            { words: { why: "The Bazooka's ammunition ring: its cursor, the attack it shows beside the chosen shell's, and its choice.", when: 'The Bazooka is chosen in the weapons ring.',
                before: "They used the one shell loaded (AMMO_SELECTED), and the choice equipped the Boy.", after: "They use the shell of the boy whose menu it is, and the choice equips him." },
              sites: [[0x8e9a74, [0xad, 0x49, 0x23, 0x29, 0xff, 0x00], 'ring_ammo', (c) => [...jsl(c), ...nops(2)], 'OWN_WEAPON'],
                  [0x8ea58b, [0xae, 0xba, 0x0a, 0xe0, 0x1a, 0x00], 'ring_held_ammo', (c) => [...jsl(c), 0x80, 0x0f], 'OWN_WEAPON'],
                  [0x8e9213, [0xe2, 0x20, 0x8f, 0x49, 0x23, 0x7e], 'ammo_pick', (c) => [...jml(c), ...nops(2)], 'OWN_WEAPON']] },
            { words: { why: 'A shot takes one shell from the bag.', when: 'An attack with the Bazooka starts.',
                before: 'The one loaded.', after: "The one the shooting boy loaded." },
              sites: [[0x90831e, [0xad, 0x49, 0x23, 0x29, 0xfe, 0x00], 'shell_used', (c) => [...jsl(c), ...nops(2)], 'OWN_WEAPON']] },
        ],
    },
    {
        title: "A formula runs at its caster's level",
        why: "A formula's power is settled in its caster's ring, but its script asks for the level again while it runs on the field (Heal, Cure and Revive have a "
            + "part for every level), and Regrowth and Slow Burn as long as they last. There the game's places hold the first boy's levels.",
        hooks: [
            { words: { why: "The effect scripts' branch on a formula's level.", when: 'A formula with parts per level runs.',
                before: 'It asked for the one level.', after: "It asks for the level of the boy who cast it." },
              sites: [[0x919e1d, [0xbd, 0x98, 0x2f, 0xc5, 0x16], 'effect_level', (c) => [...jsl(c), 0xea], 'OWN_FORMULA_LEVELS']] },
            { words: { why: "A formula puts a status on a character.", when: 'Regrowth, Slow Burn and the others land.',
                before: 'The status did not say who cast it.', after: "For Regrowth and Slow Burn the caster is noted beside it." },
              sites: [[0x91ad0a, [0x22, 0x32, 0xb6, 0x91], 'status_put', jsl, 'OWN_FORMULA_LEVELS']] },
            { words: { why: "The two statuses that ask for their formula's level while they last (Regrowth's tick lies in the entry of the Defend boost).", when: 'Regrowth heals, Slow Burn burns.',
                before: 'They asked for the one level.', after: "They ask for the level of the boy who cast them." },
              sites: [[0x91b193, [0xbf, 0x98, 0x2f, 0x7e], 'regrowth_level', jsl, 'OWN_FORMULA_LEVELS'], [0x91b3b1, [0xbd, 0x98, 0x2f, 0x0a], 'slow_burn_level', jsl, 'OWN_FORMULA_LEVELS']] },
        ],
    },
    {
        title: 'Each boy levels the weapons by his own kills',
        why: "A kill counts through the attacker's own routine: the Boy's raises the level of the weapon in his hand (WEAPON_LEVELS), the Dog's one level for "
            + "all he does (DOG_ATTACK_LEVEL). The second boy lives in the Dog's record, so his kills went there. They now run the Boy's routine with his own "
            + "levels (Second.levels) and weapon, and that level is what he may charge to.",
        hooks: [
            { words: { why: "The start of the Dog's routine that counts a kill.", when: "The Dog's character kills an enemy with a strike.",
                before: "It raised the Dog's attack level.", after: "The second boy's kill raises the weapon in his hand, with the game's own text at a level up; a real Dog's goes on as in the game." },
              sites: [[0x8f97c0, [0xad, 0x07, 0x0b, 0xc9, 0x00, 0x03], 'second_kill', (c) => [...jsl(c), ...nops(2)], 'OWN_LEVELS']] },
            { words: { why: "The start of the Boy's routine that counts a kill.", when: 'The Boy kills an enemy.',
                before: 'It raised the level of the weapon in his hand.', after: "The same, also while the second boy's script has his own levels in the game's place (player 2 reads a text and player 1 fights on)." },
              sites: [[0x8f973e, [0xae, 0xba, 0x0a, 0xe0, 0x1a, 0x00], 'first_kill', (c) => [...jsl(c), ...nops(2)], 'OWN_LEVELS']] },
            { words: { why: "Where the Boy takes a weapon in hand and its level sets how far he charges.", when: 'The Boy changes his weapon.',
                before: "WEAPON_LEVELS.", after: "The first boy's level, wherever it is at that moment." },
              sites: [[0x8f8262, [0xae, 0xba, 0x0a, 0xbd, 0xde, 0x0a], 'first_level', (c) => [...jsl(c), ...nops(2)], 'OWN_LEVELS']] },
            { words: { why: "Where the played Dog's charge stops at its attack level.", when: "Every frame of a charge past 100 %, for a Dog's character a player plays.",
                before: 'It stopped at the attack level the Dog has (DOG_CHARGE_MAX).', after: "The second boy's stops at the level of the weapon in his hand; a real Dog's as in the game." },
              sites: [[0x8fcee4, [0xcd, 0x9c, 0x0a, 0x90, 0x03, 0xad, 0x9c, 0x0a], 'level_charge', (c) => [...jsl(c), ...nops(4)], 'OWN_LEVELS']] },
            { words: { why: 'The Action screen: its drawing and its loop, the two calls of the ring item.', when: 'Action is chosen in the options ring.',
                before: "The lower row's charge levels were greyed out by the Dog's attack level.", after: "By the level of the weapon in the second boy's hand; the upper row by the first boy's, whoever opened it." },
              sites: [[0x8e947d, jsl(0x8d82f0), 'action_open', jsl, 'OWN_LEVELS'], [0x8e948a, jsl(0x8d862a), 'action_close', jsl, 'OWN_LEVELS']] },
        ],
    },
    {
        title: 'Each boy wears his own armour',
        why: "The game keeps one worn piece of each kind for the Boy, and the collar for the Dog. Whenever anything changes it rebuilds the defence of both. The second "
            + "boy's pieces (Second.worn) count in the Dog's rebuild, where he lives, and the first boy's in the Boy's, whichever of them has the game's places at that "
            + "moment. The pieces the party owns stay shared, so a piece on one boy is refused to the other, and a shop leaves each the one he wears.",
        hooks: [
            { words: { why: "The Boy's defence (boy_armour_defence_sum to boy_armour_defence_store): the sum of the three pieces.", when: "Anything that changes a character's strength: armour, a weapon, a level, a buff.",
                before: "The three worn words.", after: "The first boy's three pieces, wherever they are; the game's own sums are skipped." },
              sites: [[0x8f84b4, [0xa9, 0x00, 0x00, 0xae, 0xc0, 0x0a], 'first_armour', (c) => [...jsl(c), 0x80, 0x1b], 'OWN_ARMOUR']] },
            { words: { why: "The Dog's defence: the collar.", when: 'The same moments.',
                before: "The collar's.", after: "The second boy's three pieces; the collar's while he wears none, and for a real Dog." },
              sites: [[0x8f8643, [0xae, 0xbe, 0x0a, 0xf0, 0x1c], 'second_armour', (c) => [...jml(c), 0xea], 'OWN_ARMOUR']] },
            { words: { why: "The armour ring's choice, where it knows the piece.", when: 'A piece is chosen in the armour ring.',
                before: 'It was put on, or taken off.', after: "The same for the boy whose menu it is; a piece the other boy wears is refused unless they own two of it." },
              sites: [[0x8e9250, [0xbf, 0x94, 0x38, 0xc4], 'wear_piece', jml, 'OWN_ARMOUR']] },
            { words: { why: 'The small face on what is worn, in the armour ring.', when: 'Every frame the armour ring is drawn, for each piece.',
                before: 'On the worn pieces.', after: "On both boys' pieces." },
              sites: [[0x8eb48d, [0xbf, 0x94, 0x38, 0xc4], 'worn_face', jsl, 'OWN_ARMOUR']] },
            { words: { why: 'A shop buying a piece of armour: the test that keeps the last one if it is worn.', when: 'A piece is sold.',
                before: 'The last one was kept while worn.', after: 'One is kept for each boy who wears it.' },
              sites: [[0x8e8ff2, [0xbf, 0x94, 0x38, 0xc4], 'sell_piece', jml, 'OWN_ARMOUR']] },
        ],
    },
    {
        title: 'Each boy has his own purse',
        why: "The money is the one thing paid while no ring is open and no script runs: a dead enemy pays into the game's one purse. Who struck it last is "
            + "noted in the enemy's record, for weapons and formulas, so the money finds the killer's purse.",
        hooks: [
            { words: { why: "Where a dead enemy's money is added to the act's currency.", when: 'An enemy dies.',
                before: 'It went into the one purse.', after: "It goes into the purse of the boy who made the kill (KILLER_PAID), or both get it in full." },
              sites: [[0x8f869c, [0xaa, 0xa5, 0x02, 0x18], 'kill_money', jsl, 'OWN_MONEY']] },
            { words: { why: 'Where a strike or a shot notes who made it in the victim\'s record.', when: 'Every strike and shot that lands.',
                before: "The victim's target became its attacker, until its AI chose another, which may be before it dies.", after: 'The same, and also in a word of the record the game never uses (Character.struck_by).' },
              sites: [[0x8fc17f, [0xa6, 0x4c, 0x8a, 0x99, 0x24, 0x00], 'struck', (c) => [...jsl(c), ...nops(2)], 'KILLER_PAID']] },
            { words: { why: "Where a formula's damage lands on a target.", when: "Every target of a formula that does damage.",
                before: "The damage was noted, but not who cast it.", after: 'The same, and the caster is noted there too.' },
              sites: [[0x919cf2, jsl(0x8fc0d3), 'spell_hit', jsl, 'KILLER_PAID']] },
        ],
    },
    {
        title: "The second boy's death is a boy's",
        why: "The game is over when the Boy dies; the Dog's death only costs it a rest, after which it walks on without HP. The second boy lives in the Dog's record, "
            + "so without this he would get up like a Dog.",
        hooks: [
            { words: { why: "The death command's way for the two characters: it drops what the dead one had on him, then notes a dead Boy for the game over.", when: 'The Boy, the Dog or the second boy dies.',
                before: 'Only the Boy was noted.', after: "The second boy too; a real Dog or a creature in his place is not." },
              sites: [[0x908546, jsl(0x91bb27), 'second_boy_dies', jsl, 'SECOND_BOY_GAME_OVER']] },
        ],
    },
    {
        title: 'The second boy on the menu screens',
        why: 'The game draws one stats page for the Boy and another for the Dog, and an Action screen with a row for each, all with fixed words and pictures. '
            + "While the Dog's place shows the second boy these screens show a boy: the Boy's stats page with his records in the Boy's places while it is up, and a boy's "
            + "marker and words on the Action screen's lower row. A real Dog or a creature keeps the game's.",
        hooks: [
            { words: { why: "The Boy's ring's Player Status item draws the Boy's page here; both boys open the Boy's ring.", when: 'Player Status is chosen in the Boy\'s ring.',
                before: "The Boy's page.", after: 'The page of the boy whose menu it is.' },
              sites: [[0x8e92e0, jsl(0x8da0e9), 'stats_page_open', jsl, 'SECOND_BOY_SCREENS']] },
            { words: { why: "The entry of the Dog's page formatter; its callers are R on the Boy's page ($8D:A987) and the Dog's ring ($8E:9357).", when: "R on a stats page, or Player Status in the Dog's ring.",
                before: "The Dog's page.", after: "The other boy's page, drawn by the Boy's formatter. A real Dog's page as before." },
              sites: [[0x8da9a0, [0xa9, 0x00, 0x00, 0x8d, 0xa3, 0x04], 'stats_page_other', (c) => [...jml(c), ...nops(2)], 'SECOND_BOY_SCREENS']] },
            { words: { why: "The entry of the Dog's page loop, which follows its formatter.", when: "After the Dog's page was drawn.",
                before: "It drew the Dog's bars and collar.", after: "With a second boy the Boy's loop runs: a boy's bars, weapon and armour." },
              sites: [[0x8dafda, [0xa9, 0xab, 0xaa, 0xa2, 0x0a, 0x00], 'stats_page_loop', (c) => [...jml(c), ...nops(2)], 'SECOND_BOY_SCREENS']] },
            { words: { why: "The one way out of the Boy's page loop.", when: "Every frame on a boy's stats page.",
                before: 'Y or Start left the page.', after: "The same; if the second boy's page was up, each boy's records are put back first." },
              sites: [[0x8da997, [0x89, 0x00, 0x50, 0xd0, 0x03], 'stats_page_leave', (c) => [...jml(c), ...nops(1)], 'SECOND_BOY_SCREENS']] },
            { words: { why: "The Action screen's cursor starts on the row of the character whose ring is open.", when: 'The Action screen opens.',
                before: "On the Boy's row, or the Dog's from the Dog's ring.", after: "On the second boy's row when it was opened from his menu." },
              sites: [[0x8d8664, [0xad, 0xa7, 0x05, 0xc9, 0x37, 0x4f], 'action_row', (c) => [...jsl(c), ...nops(2)], 'SECOND_BOY_SCREENS']] },
            { words: { why: "The marker on the lower row, the picture the Dog's form names.", when: 'Every frame on the Action screen.',
                before: "The Dog's head, placed for its size.", after: "The second boy's marker is the Boy's picture (his form names it), as low in the row as the Boy's in his." },
              sites: [[0x8d883e, [0xad, 0x3e, 0x14, 0x85, 0x26], 'action_marker', (c) => [...jsl(c), ...nops(1)], 'SECOND_BOY_SCREENS']] },
            { words: { why: 'The two words under the lower row, and where the right one starts.', when: 'Every frame on the Action screen.',
                before: 'SEARCH and FIGHT.', after: "Under the second boy's row DEFENSIVE and AGGRESSIVE, as over the Boy's." },
              sites: [[0x8d8931, [0xa9, 0x8f, 0x3a, 0x85, 0x26], 'action_word_left', (c) => [...jsl(c), ...nops(1)], 'SECOND_BOY_SCREENS'],
                  [0x8d894e, [0xa9, 0xb3, 0x3a, 0x85, 0x26], 'action_word_right', (c) => [...jsl(c), ...nops(1)], 'SECOND_BOY_SCREENS'],
                  [0x8d895d, [0xa9, 0xa7, 0x00, 0x85, 0x02], 'action_word_x', (c) => [...jsl(c), ...nops(1)], 'SECOND_BOY_SCREENS']] },
        ],
    },
    {
        title: '"The Boy" is who loots, or who asked',
        why: 'Gourds, pots, chests, ingredients and what an enemy leaves end in four loot scripts. They ask "is the active character the Boy?" '
            + 'and hold the Boy still while the text shows. Who may loot is LOOT_RULE\'s '
            + 'answer; the one held is whoever opened it, whatever the AI buttons do meanwhile. '
            + 'Ten more scripts (BOY_SCRIPTS) ask the same and then name the Boy alone: with SECOND_BOY_TALKS that is the second boy when he asked.',
        hooks: [
            { words: { why: 'The script commands that freeze and unfreeze the Boy.', when: 'A loot script shows and closes its text; a lever, a find, a talk.',
                before: 'The Boy was held.', after: 'Whoever opened the container is held; in the BOY_SCRIPTS the second boy, if he asked.' },
              sites: [[0x8cdb1b, [0xa9, 0x01, 0x00, 0x80, 0x11], 'freeze_looter', (c) => [...jml(c), 0xea], ['LOOT', 'SECOND_BOY_TALKS']],
                  [0x8cdac5, [0xa9, 0x01, 0x00, 0x80, 0x11], 'unfreeze_looter', (c) => [...jml(c), 0xea], ['LOOT', 'SECOND_BOY_TALKS']]] },
            { words: { why: 'The script value "the Boy".', when: 'A loot script animates "the Boy" picking up; a lever, a find, a talk poses him.',
                before: 'The Boy bent down.', after: 'Whoever opened it does, when that one has the Boy\'s pictures (two boys); in the BOY_SCRIPTS the second boy, if he asked.' },
              sites: [[0x8cef20, [0xad, 0x3e, 0x0f, 0x85, 0x02], 'operand_boy', (c) => [...jsl(c), 0xea], ['LOOTER_BENDS_DOWN', 'SECOND_BOY_TALKS']]] },
        ],
    },
];

const maskOf = (pad: Record<Button, Action>, action: Action, mask: Record<Button, number>): number =>
    BUTTONS.reduce((m, b) => (pad[b] === action ? m | mask[b] : m), 0);

/** Does the Dog's slot look like the Boy in every act? Then it can play the Boy's looting. */
const looksLikeBoy = (forms: readonly string[]): boolean => forms.every((f) => f === BOY_FORM || BOY_RECOLORS.includes(f));

/**
 * The words the code reads. Characters by whose they are: player 1's Boy and Dog, player 2's Boy and
 * Dog. A "Boy" in the Dog's place counts as a Boy for the rule by role.
 */
export function ruleTables(setup: PartySetup, mask: Record<Button, number>): Record<string, number[]> {
    const [one, two] = setup.members;
    const twoBoys = one.role === 'boy' && two.role === 'boy';
    const dogs = setup.members.slice(0, 2).filter((m) => m.role === 'dog');
    // Two boys: the Dog's request is the second boy's menu (SECOND_BOY_RING), and each opens his own whatever the rule.
    const boyRing = one.rings.some((r) => r !== 'armor' && r !== 'beads') || one.role === 'dog' ? 2 : 0;
    const dogRing = dogs.length && !dogs[0].rings.includes('options') ? 0 : 4;
    const { rings, partner } = setup.rules;
    const opensBoys = (player: number, dog: boolean): boolean => (rings === 'role' || twoBoys ? !dog : rings === 'player' ? !player : true);
    const ringRule = (player: number, dog: boolean): number[] => {
        const own = opensBoys(player, dog);
        return [own ? boyRing : dogRing, own ? dogRing : boyRing];
    };
    const PARTNER: Record<PartnerButton, (player: number, dog: boolean) => number> = {
        handOver: () => 2,
        steer: () => 1,
        boyOnly: (player, dog) => Number(!twoBoys && !opensBoys(player, dog)),
        nothing: () => 0,
    };
    const loots = (rule: Rule, player: number, dog: boolean): number =>
        (rule === 'role' ? !dog || twoBoys : rule === 'player' ? !player : true) ? BOY : DOG;
    const who: [number, boolean][] = [[0, false], [0, true], [1, false], [1, true]];
    const pads = [one.buttons, two.buttons];
    const layout = pads.map((pad) => BUTTONS.map((b) => [mask[b], CANONICAL[pad[b]] ?? 0]));
    return {
        // Select and Start mean nothing to the control code, and R is as good as L there.
        LAYOUT_CHANGED: layout.map((l) => Number(l.some(([from, to]) => to !== (from === 0x2000 || from === 0x1000 ? 0 : from === 0x10 ? 0x20 : from)))),
        LAYOUT: layout.flat(2),
        RING_RULE: who.flatMap(([p, dog]) => ringRule(p, dog)),
        // While both play: 0 nothing, 1 who pressed steers, 2 the partner steers.
        PARTNER_RING: who.map(([p, dog]) => PARTNER[partner](p, dog)),
        LOOT_RULE: who.map(([p, dog]) => loots(setup.rules.loot, p, dog)),
        CAMERA_BUTTON: pads.map((pad) => maskOf(pad, 'camera', mask)),
        // Hands the own character to the AI and takes it back, so each pad always has one: Select, the game's own button
        // for switching characters, when the setup gave none.
        AI_BUTTON: pads.map((pad) => maskOf(pad, 'ai', mask) || mask.select),
    };
}

/**
 * The core's switches: in every two-player build, and each a setting of the Asar export a reader may turn off
 * (`if !NAME` in two-players.asm). What is left without one still plays; what each leaves to the game, in `about`.
 */
export const SWITCHES = [
    { id: 'CHARGE', about: "player 2's character charges past 100 % as the leader does; one the AI plays stops at 100 % (0: only the leader charges past)" },
    { id: 'OWN_RINGS', about: 'a ring menu answers only the pad that opened it (0: both pads steer it)' },
    { id: 'OWN_SCRIPTS', about: 'a text, chest or scene answers the pad that started it; who is active to it: the list at script_active (0: both pads, the leader)' },
    { id: 'ONE_AT_A_TIME', about: "a check or talk waits while the partner's own script holds the partner (0: both start at once and may mix up the words scripts share)" },
    { id: 'P2_STEP_ON', about: "player 2's character opens doors and sets off step-on areas too; one the AI plays sets off none while the other is played (0: only the leader, as in the game; needs !OWN_SCRIPTS)" },
    { id: 'EDGE_WALK', about: "a character an entrance put too near the room's edge can walk from there (0: it is stuck until the AI or a scene moves it, as at the pyramid's east side)" },
] as const;
/** The parts of two-players.asm (its other `if` blocks) a setup runs; everything else stays out of the ROM and its export. */
export const PARTS = ['SECOND_BOY_GAME_OVER', 'RINGS', 'LAYOUT', 'LEASH', 'CAMERA', 'CAMERA_BOY', 'CAMERA_BETWEEN', 'PARTNER', 'LOOT', 'LOOTER_BENDS_DOWN', 'FIRST_IS_DOG', 'SECOND_BOY_WEAPON', 'SECOND_BOY_COLORS', 'SECOND_BOY_PAINT', 'SECOND_BOY_CASTS', 'SECOND_BOY_TALKS', 'SECOND_BOY_RING', 'OWN_THINGS', 'OWN_ALCHEMY_RING', 'OWN_FORMULA_LEVELS', 'OWN_INGREDIENTS', 'OWN_CONSUMABLES', 'OWN_WEAPON', 'OWN_LEVELS', 'OWN_ARMOUR', 'OWN_MONEY', 'KILLER_PAID', 'SECOND_BOY_SCREENS', 'LOOT_HANDOVER'] as const;
export type Part = typeof PARTS[number];
/** A part the setup asked for, as a switch of the Asar export: what it adds, and what 0 leaves. */
export const PART_ABOUT: Readonly<Record<Part, string>> = {
    RINGS: "the ring buttons open the menus RING_RULE names (0: the game's: each its own, the partner's)",
    LAYOUT: "a pad's own button layout (LAYOUT) (0: the game's buttons on both pads)",
    LEASH: 'a player who leaves the screen is walked back by the AI (0: walks on unseen)',
    CAMERA: 'a button gives the own character the camera until the other player takes it, also while the AI has it (CAMERA_BUTTON) (0: it stays with player 1; needs !CAMERA_BOY)',
    CAMERA_BOY: "the camera stays on the Boy (player 1's), also while the AI walks him; who has the camera leads again whenever both play (0: it follows the leader)",
    CAMERA_BETWEEN: "while both play, the camera keeps both in view, who has it first when they are too far apart (0: on that one alone; needs !CAMERA_BOY)",
    PARTNER: "the partner's ring button as PARTNER_RING says (0: who pressed it steers; needs !OWN_RINGS)",
    LOOT: 'who may loot as LOOT_RULE says (0: whoever plays the Boy, as in the game; needs !OWN_SCRIPTS)',
    LOOT_HANDOVER: "player 1's AI button on the frame after B at a container makes the other character the looter, as the game's Select does (0: who opened it loots; needs !OWN_SCRIPTS)",
    LOOTER_BENDS_DOWN: 'the looter bends down when it looks like the Boy (needs !LOOT)',
    FIRST_IS_DOG: 'player 1 plays the Dog, player 2 the Boy (0: player 1 the Boy, player 2 the Dog)',
    SECOND_BOY_WEAPON: "second boy holds the Boy's weapon and power (0: form sword with Dog attack)",
    SECOND_BOY_COLORS: "wears the weapon's colours (0: unarmed; needs !SECOND_BOY_WEAPON)",
    SECOND_BOY_PAINT: "wears his own colours, SECOND_COLORS (0: the first boy's; needs !SECOND_BOY_COLORS)",
    SECOND_BOY_CASTS: 'spells/items cast by the opening menu boy (0: first boy; needs !SECOND_BOY_RING)',
    SECOND_BOY_TALKS: 'second boy gets Boy talks, lessons and poses (0: Dog; needs !OWN_SCRIPTS)',
    SECOND_BOY_RING: "second boy's menu is a Boy's with his things (0: Dog's; needs !OWN_RINGS)",
    OWN_THINGS: 'per-boy data in Second, saved beside SRAM slot (0: shared, cascades !OWN_*; needs !OWN_RINGS, !OWN_SCRIPTS)',
    OWN_ALCHEMY_RING: 'per-boy alchemy ring, one formula on one ring (0: shared; needs !OWN_THINGS)',
    OWN_FORMULA_LEVELS: 'per-boy formula levels; known stays shared (0: shared; needs !OWN_THINGS)',
    OWN_INGREDIENTS: 'per-boy ingredients bag (0: shared; needs !OWN_THINGS)',
    OWN_CONSUMABLES: 'per-boy consumables bag (0: shared; needs !OWN_THINGS)',
    OWN_LEVELS: 'per-boy weapon levels and charge max (0: Dog attack level; needs !OWN_THINGS, !SECOND_BOY_WEAPON)',
    OWN_ARMOUR: 'per-boy armour/helm/glove; collar if none (0: shared; needs !OWN_THINGS)',
    OWN_MONEY: 'per-boy purse (0: shared; needs !OWN_THINGS)',
    KILLER_PAID: 'kill money goes to the killer (0: both purses in full; needs !OWN_MONEY)',
    OWN_WEAPON: 'per-boy weapon and Bazooka shell; bone shared (0: mirrors P1; needs !OWN_THINGS, !SECOND_BOY_WEAPON)',
    SECOND_BOY_GAME_OVER: 'second boy at 0 HP ends the game (0: revives like Dog)',
    SECOND_BOY_SCREENS: 'stats/skill/Action show second boy as a boy (0: Dog screens; needs !OWN_RINGS, !SECOND_BOY_WEAPON)',
};
type Switch = Part | typeof SWITCHES[number]['id'];
/** A sentence of the export's header; with switches, only a build that has one of them says it. */
type Told = string | readonly [readonly Switch[], string];
/** The parts that make a boy of whoever lives in the Dog's place. */
const SECOND_BOY: readonly Switch[] = PARTS.filter((p) => p.startsWith('SECOND_BOY_') || p.startsWith('OWN_'));
/** What the mode always does while it is in: the core, no switch (the export's header names each). */
const ALWAYS: readonly Told[] = [
    [SECOND_BOY, "Two boys: the second lives in the Dog's record, with the Boy's pictures there (!DOG_IS_A_BOY), so all the game does for the Dog it does for him. The !SECOND_BOY_ and !OWN_ switches make a boy of him; they do nothing while the Dog's place shows a real Dog or a creature."],
    [['SECOND_BOY_RING'], "His menu (!SECOND_BOY_RING, !SECOND_BOY_CASTS): a Boy's rings around him, with his things, whoever opens or steers it."],
    [OWN_ANY, "His things (!OWN_THINGS and what it lists): the game keeps one place for each, so his are swapped in while his menu is open or a script his player started uses them, and out again after it."],
    [['SECOND_BOY_WEAPON'], "His fighting: his weapon and its colours (!SECOND_BOY_WEAPON, !SECOND_BOY_COLORS, !OWN_WEAPON), his levels (!OWN_LEVELS, !OWN_FORMULA_LEVELS), his armour (!OWN_ARMOUR), and a purse his kills pay into (!OWN_MONEY, !KILLER_PAID)."],
    [['SECOND_BOY_PAINT'], "His look: colours of his own, chosen per act; his weapon keeps its colours (!SECOND_BOY_PAINT)."],
    [OWN_ANY, "His save: a block beside the game's slot, which stays as it is, so saves load in this ROM and in the unchanged one."],
    [['SECOND_BOY_SCREENS'], "His screens: stats, weapon skills and Action show a boy (!SECOND_BOY_SCREENS), and people talk to one (!SECOND_BOY_TALKS)."],
    [OWN_ANY, "Shared by both boys: the formulas known, the weapons and armour owned, charms, trade goods, key items and the story."],
    "Player 1 plays the Boy and player 2 the character in the Dog's place, each with the own pad, from the first field frame on. Nobody switches characters: the game's Select matcher runs only for a room's own Select script, and only before anyone joined (after that the players' Select runs that script, room_select).",
    "Each AI button (!AI_BUTTON_P1, !AI_BUTTON_P2) hands the own character to the AI, which follows the other as the game's partner does, and takes it back; both may be the AI's, then nobody plays. It never depends on what the other player does, and does nothing while a script holds the character or a scene left it out (where a room has a Select script, it runs that then). It counts once it is the only button down, as the game's Select. A charge begun by the other pad stops when a character changes hands.",
    "With player 1's character handed over, player 2's leads if it can; if it cannot (left out, or held by a scene), the AI walks player 1's as the leader on its own trail. !CAMERA_BOY says where the camera is meanwhile.",
    [['CAMERA'], "The camera button (!CAMERA_BUTTON_P1, !CAMERA_BUTTON_P2) gives the own character the camera until the other player's, also while the AI plays it; player 1 has it first. Not while a script holds the character. While both play, that character leads too: the palette flashes and the old leader's charge ends, as with the game's Select. One that is out, or player 2's without HP, leaves the camera to the other one meanwhile."],
    [['CAMERA_BETWEEN'], "While both play, the camera keeps both in view as far as the screen allows (!CAMERA_BETWEEN)."],
    "A check or talk waits while the partner's script holds the partner or a text is open (!ONE_AT_A_TIME): the game's scripts pass values through shared words.",
    "A ring menu answers only the pad that opened it (!OWN_RINGS), player 2's character charges past 100 % (!CHARGE), opens doors and sets off step-on areas (!P2_STEP_ON). Whoever an entrance put too near the room's edge can walk from there, never further out (!EDGE_WALK).",
    [['LOOT'], "LOOT_RULE says who may loot (!LOOT), with one pad too; who loots is shown bending down (!LOOTER_BENDS_DOWN), and who opened a container is its looter, unless an AI button comes in between (!LOOT_HANDOVER)."],
    [['SECOND_BOY_GAME_OVER'], "The second boy's death ends the game, as the first one's (!SECOND_BOY_GAME_OVER)."],
    "Scripts see one player's game (!OWN_SCRIPTS): `active` is who walked into the area or pressed B that started the script, else player 1's character; `inactive` is the other. The exceptions (loot, scenes, doors, the pyramid) are listed at script_active.",
    "A character a scene left out (PARTY_UNAVAILABLE: Ivor's Dog maze, the pyramid's split floors) never has the camera and sets off no step-on area. With only player 2's character in, pad 1 steers nothing; handed to the AI then, it keeps the camera and stands until player 2 takes it back. When player 1's comes back, it leads again, unless player 2 took the camera.",
];
/** What the mode leaves open (docs/2p/two-player-mode.md, "What player 2 does not have" and "Not checked"). */
const LIMITS: readonly Told[] = [
    "Not played: a whole game in one go, the ends of the fights with Verminator, Mungola and Carltron, and the Windwalker's landing.",
    "`camera_on_dog` answers by `active`, not by the camera: it may say \"not on the Dog\" while the camera is on the Dog (without !CAMERA_BOY, or after player 2's camera button).",
    'The players are not saved: a new or a loaded game starts with both playing.',
    [OWN_ANY, "The second boy's things are saved beside the slot (SRAM $7800-$7FFF), written with it. Played: both save, power off, load, a game over, a new game after it, the vanilla game loading and saving the same battery RAM, a damaged block."],
    'One text, sign or ring menu at a time; a ring menu pauses both players, as in the game. While a text is open the AI buttons are not read.',
    "While the camera stays on a character handed to the AI, the other player's (the leader) may walk off the screen until the AI catches up. A room opens centred on the leader: an entrance that places the two apart would pan once to the one with the camera (not seen).",
    [['CAMERA'], "The camera button (!CAMERA) is read while it is held: not while a text is open or a script holds the character, but one still held after that counts, and while player 1 holds it player 2's waits. If it is an AI button too, both happen. Without !OWN_SCRIPTS a scene's choice of who leads does not move the camera. A scene that holds both characters keeps the camera on whoever had it, unless it puts the other one in control; what it shows elsewhere can run off the screen."],
    [['CAMERA_BETWEEN'], "Not played with !CAMERA_BETWEEN: rides, bosses, rooms whose scripts change the camera's window."],
    [['SECOND_BOY_PAINT'], "Where a script sets the Boy's palette (a dark room) both boys wear that one. While a spell has its own palette in the second boy's slot, a flash or a status tint starts from the spell's colours."],
    "After player 2 hands the own character to the AI, a script player 2 started answers pad 1.",
    "While the AI has player 2's character, a scene that gives control to it (player_control, opcode $98) is ignored, unless player 1's is left out. One that gives control to player 1's while the AI has it leaves it to the AI, leading, until its AI button takes it back.",
    "A room's own Select script (SELECT_SCRIPT: the pyramid's floors) runs for either player's Select while one character is on another floor or stopped, as in the game; while both walk free, Select is the AI button.",
    "With all 20 script slots taken the next script is written past the last one, over the formulas' progress and levels, as in the game (a glitch, kept). Never seen full in play.",
    [['OWN_FORMULA_LEVELS'], "In a turn of a script the second boy's player started, that glitch hits the first boy's formula levels unless a menu is open (slot_runs swaps only PURSE_THINGS)."],
    "With one pad plugged in, player 2 takes nothing: the AI plays that character (no switching). Pad 2 pulled out while player 2 plays reads as no buttons. With pad 1 pulled out the game takes pad 2 for pad 1, as it always does: it then steers player 1's character.",
    [OWN_ANY, "With one pad the second boy still has his own things, weapon and purse; talks and shops use the first boy's, so the money of his kills waits until player 2 is in."],
];
/** The part that reads each rule table: the table goes in with it. */
const TABLE_PART: Readonly<Record<string, Part>> = { LAYOUT_CHANGED: 'LAYOUT', LAYOUT: 'LAYOUT', RING_RULE: 'RINGS', PARTNER_RING: 'PARTNER', LOOT_RULE: 'LOOT', CAMERA_BUTTON: 'CAMERA', SECOND_COLORS_BY_FORM: 'SECOND_BOY_PAINT', SECOND_COLORS: 'SECOND_BOY_PAINT' };
/** RING_RULE as the game has it: each ring button opens its own character's ring, the partner's the partner's. */
const GAME_RINGS = [2, 4, 4, 2, 2, 4, 4, 2];

const toldTo = (told: readonly Told[], on: ReadonlySet<string>): string[] =>
    told.flatMap((t) => (typeof t === 'string' ? [t] : t[0].some((s) => on.has(s)) ? [t[1]] : []));

export function partsOf(setup: PartySetup, mask: Record<Button, number>): Set<Part> {
    const t = ruleTables(setup, mask), [one, two] = setup.members;
    const twoBoys = one.role === 'boy' && two.role === 'boy', dogs = setup.members.slice(0, 2).filter((m) => m.role === 'dog');
    // By role, as in the game, each character loots for itself, and the Dog never does.
    const loot = t.LOOT_RULE.some((who, k) => who !== (k % 2 ? DOG : BOY));
    // With both in their own body the weapon's palette is right for either; colours chosen for one boy must not reach the other.
    const bothHimself = twoBoys && [one, two].every((m) => m.forms.every((f) => f === BOY_FORM));
    const on: [Part, boolean][] = [
        ['RINGS', t.RING_RULE.some((w, k) => w !== GAME_RINGS[k])],
        ['LAYOUT', t.LAYOUT_CHANGED.some(Boolean)],
        ['LEASH', setup.leash],
        ['LOOT_HANDOVER', setup.lootHandOver],
        ['CAMERA', t.CAMERA_BUTTON.some(Boolean)],
        ['CAMERA_BOY', setup.camera !== 'auto' || t.CAMERA_BUTTON.some(Boolean)],
        ['CAMERA_BETWEEN', setup.camera === 'both'],
        ['PARTNER', setup.rules.partner !== 'steer'],
        ['LOOT', loot],
        ['LOOTER_BENDS_DOWN', loot && looksLikeBoy((twoBoys ? two : dogs[0] ?? two).forms)],
        ['FIRST_IS_DOG', one.role === 'dog' && two.role === 'boy'],
        ['SECOND_BOY_WEAPON', twoBoys && looksLikeBoy(two.forms)],
        ['SECOND_BOY_CASTS', twoBoys && looksLikeBoy(two.forms)],
        ['SECOND_BOY_TALKS', twoBoys && looksLikeBoy(two.forms)],
        ['SECOND_BOY_RING', twoBoys && looksLikeBoy(two.forms)],
        ['OWN_THINGS', twoBoys && looksLikeBoy(two.forms) && setup.own.length > 0],
        ['OWN_ALCHEMY_RING', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('ring')],
        ['OWN_FORMULA_LEVELS', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('formulaLevels')],
        ['OWN_INGREDIENTS', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('ingredients')],
        ['OWN_CONSUMABLES', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('consumables')],
        ['OWN_LEVELS', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('levels')],
        ['OWN_ARMOUR', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('armour')],
        ['OWN_MONEY', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('money')],
        ['KILLER_PAID', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('money') && setup.killMoney === 'killer'],
        ['OWN_WEAPON', twoBoys && looksLikeBoy(two.forms) && setup.own.includes('weapon')],
        ['SECOND_BOY_SCREENS', twoBoys && looksLikeBoy(two.forms)],
        ['SECOND_BOY_GAME_OVER', twoBoys && looksLikeBoy(two.forms) && setup.secondDown === 'gameOver'],
        ['SECOND_BOY_COLORS', bothHimself],
        ['SECOND_BOY_PAINT', bothHimself && (!!setup.boyColors || setup.dogColors.some(Boolean))],
    ];
    return new Set(on.filter(([, yes]) => yes).map(([part]) => part));
}

/**
 * The second boy's colours 1-11: by Dog form (twice its number) where its act's row starts in `SECOND_COLORS`, bit 15 for none (the palette
 * as loaded). An act without a choice keeps the game's colours, which are written out when player 1's went over the palettes; `own` are those.
 */
function secondColors(setup: PartySetup, own: readonly number[]): Record<string, number[]> {
    const rows: string[] = [], byForm: number[] = Array(7).fill(0xffff);
    ACTS.forEach((_, a) => {
        const list = setup.dogColors[a]?.slice(0, BOY_COLOR_COUNT) ?? (setup.boyColors ? own : null);
        if (!list) return;
        const key = list.join();
        if (!rows.includes(key)) rows.push(key);
        const form = Number(VANILLA_DOG[a].slice(4)), at = rows.indexOf(key) * 2 * BOY_COLOR_COUNT;
        byForm[form / 2] = at;
        if (form === 2) byForm[2] = at; // the wolf with the stick is Act 1's too
    });
    return { SECOND_COLORS_BY_FORM: byForm, SECOND_COLORS: rows.flatMap((r) => r.split(',').map(Number)) };
}

/** What each of `ruleTables` holds, for the Asar export. "By character": player 1's Boy, Dog, player 2's Boy, Dog. */
const TABLE_WHY: Record<string, string> = {
    LAYOUT_CHANGED: 'Per pad: 1 when its buttons differ from the game\'s, so the code translates them.',
    LAYOUT: 'Per pad, per button: its mask in the pad word, and the action\'s mask the control code expects.',
    RING_RULE: 'By character: the ring request its own ring button makes, then its partner\'s (RING_BOY, RING_DOG, 0 none).',
    PARTNER_RING: 'By character, while both play: 0 nothing, 1 who pressed steers, 2 the partner steers.',
    LOOT_RULE: 'By character, the answer to the loot scripts\' "is it the Boy?": BOY, it may loot; DOG, it finds nothing.',
    CAMERA_BUTTON: 'Per pad: the mask of the button that gives the own character the camera (0: none).',
    SECOND_COLORS_BY_FORM: "By DOG_FORM_INDEX (the act): where the second boy's colours start in SECOND_COLORS, in bytes (a row is 22); $FFFF: the palette as loaded.",
    SECOND_COLORS: "The second boy's colours 1-11, a row of eleven for each choice. In the game's palettes 1 is the lightest, 2-3 the skin, 4-5 the browns, 6-8 the blues, 9-11 the hair.",
    AI_BUTTON: 'Per pad: the mask of the button that hands the own character to the AI and takes it back.',
};

/** The characters the tables run by: player 1's Boy, Dog, player 2's Boy, Dog. */
const BY_CHARACTER = ["player 1's Boy", "player 1's Dog", "player 2's Boy", "player 2's Dog"];
const PARTNER_WORDS = ['nothing', 'who pressed steers', 'the partner steers'];
const PARTNER_NAMES = ['PARTNER_NONE', 'PARTNER_WHO_PRESSED', 'PARTNER_STEERS'];
const RING_WORDS: Record<number, string> = { 0: '0', 2: 'RING_BOY', 4: 'RING_DOG' };
const LOOTER: Record<number, string> = { 0x4e89: 'BOY', 0x4f37: 'DOG' };
/** A table of `ruleTables` as Asar rows, by name (include/snes.asm, evermore.asm): one row a pad or a character. */
function tableLines(name: string, words: readonly number[]): string[] | undefined {
    const row = (dw: string, why: string) => `    ${`dw ${dw}`.padEnd(36)}; ${why}`;
    const pads = ['player 1', 'player 2'];
    const ring = (w: number) => RING_WORDS[w] ?? String(w);
    switch (name) {
        case 'LAYOUT_CHANGED': return words.map((w, k) => row(String(w), `${pads[k]}: ${w ? 'buttons of its own' : "the game's buttons"}`));
        case 'LAYOUT': return words.flatMap((w, k) => (k % 2 ? [] : [row(`${padText(w)}, ${padText(words[k + 1])}`, `${pads[k >> 4]}: this button does what that one does in the game`)]));
        case 'RING_RULE': return BY_CHARACTER.map((who, k) => row(`${ring(words[2 * k])}, ${ring(words[2 * k + 1])}`, `${who}: its own ring button, its partner's`));
        case 'PARTNER_RING': {
            const labels = words.length === 2 ? [BY_CHARACTER[0], BY_CHARACTER[3]] : BY_CHARACTER;
            return labels.map((who, k) => row(PARTNER_NAMES[words[k]] ?? String(words[k]), `${who}: ${PARTNER_WORDS[words[k]] ?? '?'}`));
        }
        case 'LOOT_RULE': {
            const labels = words.length === 2 ? [BY_CHARACTER[0], BY_CHARACTER[3]] : BY_CHARACTER;
            return labels.map((who, k) => row(LOOTER[words[k]] ?? `$${words[k].toString(16).toUpperCase()}`, `${who}: may it loot?`));
        }
        case 'SECOND_COLORS_BY_FORM': return words.map((w, k) => row(w === 0xffff ? '$FFFF' : String(w), FORM_ACTS[k]));
        case 'CAMERA_BUTTON': case 'AI_BUTTON': return words.map((w, k) => row(padText(w), pads[k]));
        default: return undefined;
    }
}

/** The acts by DOG_FORM_INDEX / 2. */
const FORM_ACTS = Array.from({ length: 7 }, (_, k) => (k ? `form ${2 * k}: ${k === 2 ? `${ACTS[1].name}, with the stick` : ACTS[VANILLA_DOG.indexOf(`dog:${2 * k}`)]?.name}` : 'no form yet'));

/** The rows of `ruleTables` that are the player's own choices, as settings an Asar export puts at the top. */
const CHOSEN: Record<string, (words: readonly number[]) => { name: string; value: string; why: string; who: string }[]> = {
    PARTNER_RING: (words) => {
        const labels = words.length === 2 ? [BY_CHARACTER[0], BY_CHARACTER[3]] : BY_CHARACTER;
        const keys = words.length === 2 ? [CHARACTER_KEYS[0], CHARACTER_KEYS[3]] : CHARACTER_KEYS;
        return labels.map((who, k) => ({ name: `PARTNER_RING_${keys[k]}`, value: PARTNER_NAMES[words[k]] ?? String(words[k]),
            why: `${who}: the partner button: PARTNER_NONE (0), PARTNER_WHO_PRESSED (1), PARTNER_STEERS (2)`, who }));
    },
    LOOT_RULE: (words) => {
        const labels = words.length === 2 ? [BY_CHARACTER[0], BY_CHARACTER[3]] : BY_CHARACTER;
        const keys = words.length === 2 ? [CHARACTER_KEYS[0], CHARACTER_KEYS[3]] : CHARACTER_KEYS;
        return labels.map((who, k) => ({ name: `LOOT_RULE_${keys[k]}`, value: LOOTER[words[k]] ?? `$${words[k].toString(16).toUpperCase()}`,
            why: `${who}: may it loot? BOY: yes; DOG: no, it finds nothing`, who }));
    },
    CAMERA_BUTTON: (words) => words.map((w, k) => ({ name: `CAMERA_BUTTON_P${k + 1}`, value: padText(w), why: `Player ${k + 1}: the button that gives the own character the camera (0: none)`, who: `player ${k + 1}` })),
    AI_BUTTON: (words) => words.map((w, k) => ({ name: `AI_BUTTON_P${k + 1}`, value: padText(w), why: `Player ${k + 1}: the button that hands the own character to the AI and takes it back`, who: `player ${k + 1}` })),
};
const CHARACTER_KEYS = ['P1_BOY', 'P1_DOG', 'P2_BOY', 'P2_DOG'];
/** The rows of BY_CHARACTER nobody reaches: a player always has the same character (FIRST_IS_DOG swaps the two). */
const UNREACHED: Readonly<Record<number, string>> = { 1: "not used: player 1 plays the Boy", 2: "not used: player 2 plays the Dog's place" };
/** `tableLines`, with each chosen row as its setting (`dw !AI_BUTTON_P1`). */
function chosenLines(name: string, words: readonly number[], swapped: boolean): { lines?: string[]; choices?: { name: string; value: string; why: string; who: string }[] } {
    const all = tableLines(name, words), choices = CHOSEN[name]?.(words);
    // With FIRST_IS_DOG among the switches a reader may turn it off, so every row counts.
    const dead = (k: number) => (swapped || words.length === 2 || /^(LAYOUT|SECOND_)/.test(name) ? undefined : UNREACHED[k]);
    const lines = all?.map((l, k) => (dead(k) ? `${l.slice(0, l.indexOf(';'))}; ${dead(k)}` : l));
    if (!lines || !choices || lines.length !== choices.length) return { lines };
    return { lines: choices.map((c, k) => (dead(k) ? lines[k] : `    ${`dw !${c.name}`.padEnd(36)}; ${c.who}`)), choices: choices.filter((_, k) => !dead(k)) };
}

/** What the switches need, a line each (`assert !RINGS >= !PARTNER, "..."`), taken out of the export's source: it stands under the settings. */
function needsOf(text: string, on: ReadonlySet<string>): { needs: string[]; code: string } {
    const lines = text.split('\n'), needs: string[] = [], code: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        const on = /^if (!\w+(?: \|\| !\w+)*)$/.exec(lines[i])?.[1];
        let j = i + 1;
        while (on && /^assert !\w+, /.test(lines[j] ?? '')) j++;
        if (on && j > i + 1 && lines[j] === 'endif') { needs.push(...lines.slice(i + 1, j).map((l) => l.replace(/^assert (!\w+), /, `assert $1 >= ${on}, `))); i = j; }
        else if (/^assert !\w+ >= !\w+, /.test(lines[i])) needs.push(lines[i]);
        else {
            // A list of comments by switch reads as a list: its `if`s say nothing the lines do not.
            for (j = i + 1; on !== undefined && /^;/.test(lines[j] ?? ''); j++);
            if (on !== undefined && j > i + 1 && lines[j] === 'endif') { code.push(...lines.slice(i + 1, j)); i = j; } else code.push(lines[i]);
        }
    }
    // Turning off OWN_THINGS turns off its child switches so `!OWN_THINGS = 0` alone still assembles; drop the now-redundant asserts.
    const ownChildren = ['OWN_ALCHEMY_RING', 'OWN_FORMULA_LEVELS', 'OWN_INGREDIENTS', 'OWN_CONSUMABLES', 'OWN_LEVELS', 'OWN_ARMOUR', 'OWN_MONEY', 'KILLER_PAID', 'OWN_WEAPON'] as const;
    const cascade = ownChildren.filter((c) => on.has(c));
    if (on.has('OWN_THINGS') && cascade.length) {
        const filtered = needs.filter((l) => !/^assert !OWN_THINGS >= !/.test(l));
        filtered.unshift('; !OWN_THINGS is the master switch for the !OWN_* / !KILLER_PAID group: turning it off turns them all off together', 'if !OWN_THINGS == 0', ...cascade.map((c) => `    !${c} = 0`), 'endif');
        return { needs: filtered, code: code.join('\n') };
    }
    return { needs, code: code.join('\n') };
}

/** Writes the two-player mode into `rom` at `start`, up to `end` (the empty ROM by default; hook sites untouched so far); returns the
 *  first address after it. Throws, and changes nothing but the switches noted, when it does not fit. */
export function putTwoPlayers(rom: Uint8Array, setup: PartySetup, mask: Record<Button, number>, asm: PartyAsm, start: number, end: number = EMPTY_ROM.end): number {
    const symbols = new Map<string, number>([...asm.shared, ['PARTNER_NONE', 0], ['PARTNER_WHO_PRESSED', 1], ['PARTNER_STEERS', 2]]), data: number[] = [];
    const parts = partsOf(setup, mask), on = new Set<string>([...parts, ...SWITCHES.map((s) => s.id)]);
    const text = selectBlocks(asm.twoPlayers, on), uncommented = text.replace(/;.*$/gm, '');
    const { needs, code: told } = needsOf(selectBlocks(asm.twoPlayers, on, true), on);
    // One looter for all: handing over changes nothing then.
    const idle = (id: Part) => (id === 'LOOT_HANDOVER' && parts.has('LOOT') && new Set(ruleTables(setup, mask).LOOT_RULE).size === 1 ? '; idle while every row of LOOT_RULE is the same' : '');
    noteSwitches([...SWITCHES, ...PARTS.filter((p) => parts.has(p)).map((id) => ({ id, about: PART_ABOUT[id] + idle(id) }))],
        toldTo(ALWAYS, on), toldTo(LIMITS, on), needs);
    // Only the tables the kept code reads; without FIRST_IS_DOG, PARTNER_RING and LOOT_RULE only hold [player 1's Boy, player 2's Dog].
    const own = Array.from({ length: BOY_COLOR_COUNT }, (_, i) => busU16(rom, 0x900000 + asm.shared.get('PALETTE_BOY')! + 2 * (i + 1)));
    const tables = Object.entries({ ...ruleTables(setup, mask), ...(parts.has('SECOND_BOY_PAINT') ? secondColors(setup, own) : {}) })
        .filter(([name]) => new RegExp(`(?<![!\\w])${name}\\b`).test(uncommented))
        .map(([name, words]) => [name, (name === 'PARTNER_RING' || name === 'LOOT_RULE') && !parts.has('FIRST_IS_DOG') ? [words[0], words[3]] : words] as const);
    for (const [name, words] of tables) {
        symbols.set(name, start + data.length);
        data.push(...words.flatMap(word));
    }
    const { code, source } = assembleSource('two-players.asm', text, start + data.length, symbols, asm.game, asm.library);
    const after = fill(rom, start, [...data, ...code], 'The two-player code', end);
    for (const [name, words] of tables)
        notePiece({ kind: 'data', at: symbols.get(name)!, bytes: words.flatMap(word), label: name, width: 2, title: `Two players: ${name}`, why: TABLE_WHY[name], ...(name === 'SECOND_COLORS' ? { format: 'colors' as const } : {}),
            ...(name === 'PARTNER_RING' ? { choiceConstants: ['PARTNER_NONE = 0', 'PARTNER_WHO_PRESSED = 1', 'PARTNER_STEERS = 2'] } : {}),
            ...chosenLines(name, words, parts.has('FIRST_IS_DOG')), condition: TABLE_PART[name] && `!${TABLE_PART[name]}` });
    // The export reads the source with the switches it has still in it, so a reader can turn each off.
    notePiece({ kind: 'code', at: start + data.length, bytes: code, title: 'Two players: the code',
        why: tables.length ? `The code reads the table${tables.length > 1 ? 's' : ''} above (${tables.map(([n]) => n).join(', ')}).` : undefined,
        source: { ...source, text: told } });
    for (const { title, why: goal, hooks } of HOOK_GROUPS) for (const { words, sites } of hooks) for (const [bus, was, label, now, when] of sites) {
        const any = when === undefined ? [] : typeof when === 'string' ? [when] : when;
        if (any.length && !any.some((s) => on.has(s))) continue;
        patch(rom, bus, was, now(symbols.get(label)!));
        // Every hook site runs with A, X and Y 16 bits (two-players.asm).
        notePiece({ kind: 'hook', at: bus, bytes: now(symbols.get(label)!), title: NOW[bus] ? label : `To ${label}`, mx: 0, lines: NOW[bus]?.split(' : ').map((l) => '    ' + l), group: { title, why: goal },
            why: words.why, when: words.when, before: words.before, after: words.after + (words.also?.[0].some((s) => on.has(s)) ? words.also[1] : ''), was: WAS[bus],
            condition: any.length ? any.filter((s) => on.has(s)).map((s) => `!${s}`).join(' || ') : undefined });
    }
    return after;
}
