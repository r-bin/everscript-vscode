; Secret of Evermore (US): its work RAM by our own names, for Everscript's Asar patches. Addresses only: what a
; word holds and which values mean what is in evermore.asm. Every patch the extension exports includes this file, and
; the tabs assemble their code against it. Writes nothing.
; Words are given in bank $7E without the bank ($0EC6 is $7E:0EC6): the game runs with the data bank at $7E or $80
; (which mirrors $0000-$1FFF), so `lda.w PAD_HELD` reads them; from any bank `lda.l WRAM+PAD_HELD`.
; Evidence: the knowledge entries (soe://ram/<address>) and the comments in our patches' sources.

WRAM = $7E0000
WRAM_BANK = $7E             ; for mvn / mvp
DB_WRAM = $7E7E             ; pea DB_WRAM : plb : plb sets the data bank to WRAM's, where the game's words are
WRAM_7F = $7F0000           ; the second bank of work RAM (buffers)

; ---- Direct page: the engine's registers (knowledge DIRECT_PAGE_BLOCK) -------------------------------
ARG = $02                   ; a routine's first argument or result (a script operand's value)
ARG2 = $04
ARG3 = $06
ARG4 = $08
TEXT_PTR = $22              ; a 24-bit pointer to text a routine prints or writes ($22 address, $24 bank)
CGRAM_TO = $2E              ; the first color cgram_palette_dma_enqueue_or_immediate writes, from LONG_PTR (X = bytes)
LONG_PTR = $26              ; a 24-bit pointer the engine reads tables and DMA sources through ($26 address, $28 bank)
DMA_TARGET = $2E            ; a DMA's destination: a VRAM word address, or a CGRAM color
; The same registers, as some routines read them:
BOX_X = ARG                 ; window_box_frame_render: column, row, width and height, in tiles
BOX_Y = ARG2
BOX_W = ARG3
BOX_H = ARG4
SPRITE_X = ARG              ; direct_sprite_draw_oam: screen position and attributes (the record at LONG_PTR)
SPRITE_Y = ARG2
SPRITE_ATTR = ARG3          ; OAM_TOP|(palette<<1) ...
; A 24-bit pointer in the direct page (TEXT_PTR, LONG_PTR) set to an address: its word, then its bank. A 16 bits.
macro long_ptr(ptr, address)
    lda.w #(<address>)&$FFFF : sta.b <ptr> : lda.w #(<address>)>>16 : sta.b <ptr>+2
endmacro
; A window frame drawn into the menus' map: column, row, width and height, in tiles. A 16 bits; rep #$30 after it, as after any game routine.
macro box_frame(x, y, w, h)
    lda.w #<x> : sta.b BOX_X : lda.w #<y> : sta.b BOX_Y : lda.w #<w> : sta.b BOX_W : lda.w #<h> : sta.b BOX_H
    jsl window_box_frame_render
endmacro
; A sprite record drawn at x, y with attributes, through sprite_draw (%sprite_draw_routine, evermore.asm). A/X/Y 16 bits.
macro sprite_draw(attr, record, x, y)
    lda.w #<attr> : sta.b SPRITE_ATTR : lda.w #(<record>)&$FFFF : sta.b LONG_PTR
    ldx.w #<x> : ldy.w #<y> : lda.w #(<record>)>>16 : jsr.w sprite_draw
endmacro
NUMBER = ARG                ; format_32bit_integer_to_decimal_ascii: a 32-bit number, low word first (to TEXT_PTR)
POINT_X = $46               ; a point a search tests, in trigger cells
POINT_Y = $48
SEARCH_ANY_BOX = $14        ; step_on_trigger_search: not 0 starts the box found even when it is the latched one (cleared at its start)
PROBE_X = $46               ; probe_metatile_collision: where ENTITY wants to step
PROBE_Y = $48               ; ... directly after PROBE_X
ENTITY = $4C                ; the entity a routine works on (the trigger search, the waypoint code)
ENTITY_ARG = $4E
SCRIPT_SLOT = $7E           ; the running script's slot (an address in SCRIPT_SLOTS)
RUN_INDEX = $80             ; where the scheduler is in its run list
SCRIPT_PC = $82             ; the next byte of the running script, 24 bits ($82 address, $84 bank)

RING_WEAPON = $12           ; the weapon of the ring slot the weapons ring builds or draws (ring_weapons_build; ring_draw_items)

; ---- Pads (the game reads pad 1 only) ----------------------------------------------------------------
PAD_UNUSED = $0104          ; pad 1's held buttons minus those an action already used up (joypad_acknowledge_or_clear_buttons)
SCREEN_BRIGHTNESS = $0106   ; the INIDISP shadow the NMI writes to $2100: brightness 0-15, bit 7 forced blank
PAD_HELD = $0EC6            ; pad 1 as read this frame
REPEAT_DELAY = $0347        ; a held direction repeats after this many frames (joypad_button_typematic_repeat),
REPEAT_RATE = $0349         ; ... then every this many
FRAME_COUNTER = $0100       ; counts the frames

; ---- The screen -------------------------------------------------------------------------------------
ALCHEMY_BROWSING = $0B27    ; not 0: formula icons keep their colors even with too few ingredients (ALCHEMY_RING_BROWSE_MODE)
FADE = $0B83                ; FADE_TO|brightness: each frame the engine steps SCREEN_BRIGHTNESS one toward it (knowledge AUDIO_TARGET_VOLUME)
WINDOW_MAP = $7FC800        ; the frame layer's map, 32 × 32 words, which the window code draws into and uploads
NUMBER_TEXT = $2FF4         ; the game's buffer for a number printed as text (CURRENCY_FORMATTED_STRING_BUF)
WINDOWS = $034D             ; the game's text windows: Window records, the first three WINDOW_SIZE apart (WINDOW_DESCRIPTOR_n)
WINDOW_SIZE = 44
PAGE_TITLE = $0499          ; the stats pages' title window (a Window)
WINDOW_0 = WINDOWS          ; the first three
WINDOW_1 = WINDOWS+WINDOW_SIZE
WINDOW_2 = WINDOWS+(2*WINDOW_SIZE)
; A text window (dialogue_format_and_append_line prints into one, Y = its address). Fields as the cheat menu and the
; game's option screens use them; the ones named by offset are set as those screens set them, their meaning unknown.
struct Window 0
    .x: skip 2              ; where the next letter goes, in pixels from the left margin
    .y: skip 2
    .space: skip 2          ; the width of a space
    .mode_06: skip 2
    .mode_08: skip 2
    .left: skip 2           ; margins, in pixels
    .top: skip 2
    skip 4
    .flags: skip 2          ; WINDOW_* bits (evermore.asm)
    .row: skip 2            ; its place on screen, in tiles
    .column: skip 2
    .pixels: skip 2         ; its letters' pixel buffer, in bank $7F
    .vram: skip 2           ; where they are uploaded, a VRAM word address
    .width: skip 2          ; in tiles
    .height: skip 2
    .pixel_height: skip 2   ; height·8
    skip 2
    .field_24: skip 2
    .fill: skip 2           ; the pixels of an empty tile (WINDOW_CLEAR)
    .field_28: skip 2
    .opening: skip 2        ; 1: it opens at once
endstruct
; An animation record (16 bytes; anim_vm_tick starts one, anim_record_draw_sprite_to_oam draws it).
struct AnimRecord 0
    skip 6
    .picture: skip 3        ; the frame drawn now
    skip 3
    .attributes: skip 2     ; palette bits added to the sprite's attributes
endstruct
ANIM_RECORDS = $06A3        ; the ring menus' records: item icons, the category strip (RING_ICON_SLOTS)
ANIM_RECORD_SIZE = 16

; ---- The party ---------------------------------------------------------------------------------------
LEADER = $0F42              ; the character the camera and the doors follow (BOY or DOG)
FALLEN = $143C              ; the character whose death ends the game (the Boy); the next field frame plays the game over and puts $FFFF here
CAMERA_SECOND = $143A       ; a second character the camera keeps in frame after LEADER, 0 for none (CAMERA_SECONDARY_ACTOR_PTR)
BOY_PTR = $0F3E             ; BOY, kept where scripts read "the Boy"
DOG_PTR = $0F40             ; DOG, kept where scripts read "the Dog" (`camera_on_dog` compares with it)
BOY = $4E89                 ; the Boy's character record (Boy.hp ...)
DOG = $4F37                 ; the Dog's, $AE after it
FIRST_CHARACTER = $3DE5     ; the first of the others' records, $8E bytes each (ENTITY_DYNAMIC_POOL)
OTHER = BOY^DOG             ; eor a character with it to get the other one
PARTY_UNAVAILABLE = $2261   ; a scene left a character out: its bits in evermore.asm (knowledge CHARM_FLAGS bits 0-1, the party split)

; A character record (knowledge ENTITY_PLAYER_BOY; the Dog's has the same layout). Character.x is the field's
; offset, for `lda.w Character.x,y` with Y = the record; Boy.x and Dog.x are the fields themselves.
macro character_record(name, at)
    struct <name> <at>
        skip $06
        .picture: skip 3    ; the picture drawn now: its address, then its bank
        .picture2: skip 3   ; a second one drawn with it (a shadow, a weapon), 0 for none
        .palette: skip 2
        skip $02
        .flags: skip 2      ; CHAR_* bits (evermore.asm)
        .flags2: skip 2     ; CHAR2_* bits
        .protection: skip 2 ; PROTECT_* bits (low byte)
        .action: skip 2     ; ACT_* bits: what the character does now
        .z_level: skip 2
        .x: skip 2          ; in room pixels
        .y: skip 2
        .z: skip 2
        .speed: skip 2
        .facing: skip 2     ; an even value under FACE_MASK (evermore.asm); diagonals between
        .target: skip 2     ; whom an enemy goes for: who struck it, until its AI chooses anew
        skip $04
        .hp: skip 2
        skip $02
        .stamina: skip 2    ; the attack's charge
        skip $0C
        .cell_flags: skip 2 ; the collision cell it stands on (CELL_* bits)
        skip $22
        .stats: skip 2      ; its stats record, in bank $8E (the Boy's and the Dog's in the WRAM mirror: BoyStats, DogStats)
        skip $08
        .waypoint: skip 2   ; the waypoint the AI walks to, negative for none
        skip $06
        .struck_by: skip 2  ; unused word in the game's character record (cleared at spawn, copied with the record)
        skip $04
        .ai_state: skip 2   ; the companion AI's state (AI_*)
        skip $16
        .ring_place: skip 2 ; 2·(the ring of its flow its menu was left on), where it opens again
        skip $02
        .xp_required: skip 2
        skip $02
        .trail_anchor: skip 2 ; its place on the leader's trail, negative for none
        skip $06
        .boost_attack: skip 2 ; temporary stat boosts
        .boost_defend: skip 2
        .boost_evade: skip 2
        .boost_hit: skip 2
    endstruct
endmacro
%character_record(Character, 0)
%character_record(Boy, BOY)
%character_record(Dog, DOG)
XP_REQUIRED_SIZE = 4        ; Character.xp_required and the word after it

; ---- Stats and equipment ----------------------------------------------------------------------------
; A character's stats record ($4A bytes; knowledge CharacterStats): the Boy's at $0A26, the Dog's right after it.
; boy_load_weapon fills the Boy's look from the weapon in hand, dog_load_form the Dog's from its form.
macro character_stats(name, at)
    struct <name> <at>
        skip $09
        .palette: skip 2    ; its sprite palette, in bank $90
        skip $08
        .range: skip 2      ; how near the AI goes before it strikes (the Boy's weapon's, the Dog's form's)
        skip $04
        .attack: skip 2     ; read by every attack (scale_damage_by_stamina); the Boy's holds his weapon's power
        .defence: skip 2    ; a quarter of it is taken off a hit (physical_damage_into_pending_0x76)
        skip $15
        .anims: skip $0E    ; animation ids: stand, walk, run, the four attacks
        .knockback: skip 2  ; ... and the knockback, the word after .anims
        .anims_end:
        skip $06
        .dodge: skip 2      ; the dodge animation
        .end:
    endstruct
endmacro
%character_stats(CharacterStats, 0)
%character_stats(StatsBank, $8E0000) ; any character's record by its address in X: bank $8E (the Boy's and the Dog's through the WRAM mirror)
BOY_STATS = $0A26
DOG_STATS = $0A70
STATS_SIZE = DOG_STATS-BOY_STATS
%character_stats(BoyStats, BOY_STATS)
%character_stats(DogStats, DOG_STATS)
assert CharacterStats.attack == $19 && CharacterStats.anims == $32 && Character.stats == $60, "the records' fields (character_records)"
assert DogStats.palette-BoyStats.palette == $4A && BoyStats.end-BoyStats.palette <= $4A-$09, "the stats records are $4A apart"
SPRITE_PALETTES = $1278     ; a word per sprite slot: the palette load_sprite_palette loads into it (X = the slot's offset)
SPRITE_SLOT_BOY = $0C       ; the Boy's offset in it (boy_load_weapon)
SPRITE_SLOT_DOG = $0E       ; the Dog's (dog_load_form)
SPRITE_COLORS_DOG = $6369   ; colors 1-15 of the Dog's slot as load_sprite_palette copied them; what restores his colors reads them here
CGRAM_COLORS_DOG = $F1      ; color 1 of the Dog's slot in CGRAM
; The Atlas glitch overflows the attack (+$19) and the defence (+$1B) of both: scale_damage_by_stamina reads the one,
; physical_damage_into_pending_0x76 the other
BAZOOKA_BASE_ATTACK_POWER = $1468 ; the Boy's attack with the Bazooka: scale_damage_by_stamina reads it instead of his record's
BOY_MAX_HP = $0A35          ; the Boy's stats; the Dog's lie $4A after them
BOY_XP = $0A49              ; 24 bits
BOY_LEVEL = $0A50
BOY_CHARGE_MAX = $0A52      ; what the Boy may charge to: $0400 a level of his weapon, set when he takes it and as it levels up
DOG_MAX_HP = $0A7F
DOG_XP = $0A93
DOG_LEVEL = $0A9A
DOG_CHARGE_MAX = $0A9C      ; four times the Dog's attack level ($0400 a level), set by its level-up ($8F:97DF)
BOY_NAME = $2210            ; the names the player gave, zero-ended (saved)
DOG_NAME = $2234
NAME_SIZE = DOG_NAME-BOY_NAME
DOG_MARKER = $143E          ; the sprite record that marks the Dog's setting on the Action screen: its form's (dog_load_form)
WEAPON = $0ABA              ; the Boy's weapon in hand: 2·weapon (WEAPON_BAZOOKA ...)
AMMO_SELECTED = $2349       ; the Bazooka's shell, a byte: 0 Thunder Ball, 2 Particle Bomb, 4 Cryo-Blast
WORN_COLLAR = $0ABE         ; the armour worn: its record (ARMOR_RECORDS), 0 for none
WORN_CHEST = $0AC0
WORN_HELM = $0AC2
WORN_GLOVE = $0AC4
WORN_SIZE = WORN_GLOVE+2-WORN_CHEST ; chest, helmet and glove: a word each
MONEY = $0AC6               ; 24 bits a currency: talons, jewels, gold coins, credits
MONEY_SIZE = 12             ; ... four of them
WEAPON_LEVELS = $0ADD       ; a word per weapon, by 2·weapon: the level in the high byte, its progress in the low one
WEAPON_LEVELS_SIZE = 26     ; ... 13 weapons
DOG_ATTACK_LEVEL = $0B07    ; the Dog's attack level as WEAPON_LEVELS: +2 a kill, stops at $0300 ($8F:97C0)
ALCHEMY_RING = $0AD2        ; the alchemy ring's slots, a byte each: 2·formula, RING_SLOT_EMPTY for none (SELECTED_ALCHEMY_*)
ALCHEMY_RING_SLOTS = 9      ; its slots; only the alchemy menu (alchemy_menu_selection_loop) and a new game write them

EFFECT_CASTER = $0028       ; a formula at work: +$28 of its effect slot, the character that cast it (its power is at +$2A)
EFFECT_NOW = $6C            ; dp: the effect slot whose script runs
EFFECT_LEVEL_LOW = $16      ; dp: the lowest level a branch of an effect's script is for (alchemy_formula_branch_if_variable_in_range)
KILL_MONEY = ARG            ; award_kill_money: the money a dead enemy pays

; A thing thrown or shot, $2C bytes each from $6387 (the fields we use).
struct Projectile 0
    skip $10
    .thrower: skip 2        ; the character that threw it
    skip $16
    .power: skip 2
endstruct

; ---- Inventory (saved) ------------------------------------------------------------------------------
ALCHEMY_KNOWN = $2258       ; formulas known: a bit each, Acid Rain first (ALCHEMY_KNOWN_FLAGS)
BUFF_FLAGS = $2262          ; BUFF_* bits: what the party wears or keeps (the run step tests the Jaguar Ring's at $90:82AB)
WEAPONS_OWNED = $22DA       ; a bit per weapon (WEAPONS_OWNED_FLAGS_0)
INGREDIENTS = $22FF         ; a byte per ingredient, Wax first
CONSUMABLES = $2315         ; a byte per consumable, Petals first; the next eight bytes
ARMOR = $231D               ; a byte per armour piece
CALL_BEADS_CAPACITY = $234A ; the most Call Beads the party can carry
AMMO = $2345                ; a byte per bazooka ammunition
WEAPON_HELD = $235F         ; a byte: the weapon in hand again (WEAPON), and its kind (WEAPON_KINDS)
WEAPON_HELD_KIND = $2360
TRADE_GOODS = $2517         ; a word per trade good
FORMULA_PROGRESS = $2F52    ; a word per formula: progress to the next level
FORMULA_LEVELS = $2F98      ; a word per formula: its level
INGREDIENTS_SPENT = $2FDE   ; a byte per ingredient: how much of it casts used up ($91:CDE9, $91:CE16); ends at $2FF4
DOG_FORM_INDEX = $2363      ; the Dog's form now, 2 per form: stands for the act
PACIFIED = $23BF            ; not 0: a place without fighting (towns), the Boy walks unarmed
SCRIPT_PALETTE = $23CD      ; a palette a script gave the Boy (a dark room): an offset from PALETTE_BOY_WEAPONS, 0 for none
WEAPON_REQUEST = $2441      ; the weapon a room hands the Boy when it loads; cleared then
DOG_FORM_REQUEST = $2443    ; the Dog's next form, asked for by a room

; ---- Saves: battery RAM (SRAM, 8 KB at $30:6000-$7FFF) ---------------------------------------------
ACTIVE_SAVE_SLOT = $0B3B    ; the save slot chosen, as slot·2 (an index into SAVE_SLOT_BASES)
SRAM = $300000              ; battery RAM's bank: a slot's address is SRAM+its word in SAVE_SLOT_BASES
SAVE_SLOTS_END = $6CC6      ; past the fourth slot: $6CC6-$7FFF the game never reads or writes

; ---- Event scripts ----------------------------------------------------------------------------------
SCRIPT_VARS = $2258         ; where a script's `write_word` addresses count from (%write_word)
SCRIPT_SLOTS = $28FC        ; the script slots, SCRIPT_SLOT_SIZE bytes each (VM_SCRIPT_SLOTS)
SCRIPT_RUN_LIST = $2F28     ; the run list after the last slot
SCRIPT_BUSY = $1436         ; not 0: a script runs; the field tick inside it is a wait (text, menu)
LOOT_MAILBOX = $2391        ; what the next pickup gives (item, amount): a script stages it, a loot script reads it
SELECT_SCRIPT = $0EB2       ; a script a room put on Select, $FFFF for none
STEP_BOX = $2429            ; the step-on box the leader stands in (its script), $FFFF none (STEP_ON_BOX_CURRENT)
struct ScriptSlot 0
    .pc: skip 3             ; current script PC (low word + bank byte)
    .state: skip 2          ; SLOT_* (evermore.asm)
    .box: skip 2            ; the step-on box a SLOT_WAITS_FOR_BOX script waits to be left
    skip $06
    .entity: skip 2         ; the script's own character or object (a room's enter script: the leader; a talk: who is talked to)
endstruct

; ---- Rooms, the camera and triggers -----------------------------------------------------------------
CAMERA_LEFT = $2401         ; the camera's edges, in room pixels
CAMERA_TOP = $2405
CAMERA_GOAL_X = $BF         ; direct page: where this frame's camera wants to be (its left edge); it moves there at the room's speed
CAMERA_GOAL_Y = $C1
ROOM_EDGE_MIN = $0F48       ; the box a step must end in, x then y: 14 px inside the room's left and right edge, 7 px inside its top and bottom
ROOM_EDGE_MAX = $0F4C       ; ... its far side, x then y (the first pixel outside)
ROOM_ORIGIN_X = $0F86       ; the room's origin, in trigger cells
ROOM_ORIGIN_Y = $0F88
STEP_DITHER = $0F36         ; 0, 3, 1, 2 by turns: a step of n moves n / 4 pixels on average (STEP_DITHER_COUNTER)
STEP_BOXES_END = $1062      ; the end of the room's step-on boxes (an offset from STEP_BOXES)
STEP_BOXES = $1064          ; a 24-bit pointer to them: StepBox records
; A step-on box: its edges in 16-pixel trigger cells (bottom and right exclusive), and its script.
struct StepBox 0
    .top: skip 1
    .left: skip 1
    .bottom: skip 1
    .right: skip 1
    .script: skip 2
endstruct
STEP_BOX_SIZE = 6
FORM_WALK = $1445           ; the walk animation of the Dog's form
WEAPON_LOADED = $1434       ; the weapon whose palette and pictures are loaded

; ---- Ring menus ------------------------------------------------------------------------------------
RING_CALLER = $05A7         ; the character whose ring menu is open (RING_MENU_CALLER_ACTOR)
RING_FLOW = $97             ; direct page: the rings the open menu cycles through (RING_FLOWS and its kin, bank $8E)
RING_ORIGIN_X = $0615       ; where the open ring is drawn around: the caller's x (RING_MENU_ORIGIN_X)
RING_ORIGIN_Y = $0617       ; ... and its y less RING_ORIGIN_RAISE (RING_MENU_ORIGIN_Y)
RING_ORIGIN_RAISE = 13      ; the ring's centre above the character's feet ($8E:A0FA)
RING_REQUESTS = $05A9       ; RING_* bits: the ring menus the control code asked for this frame
RING_FLAGS = $05AB          ; what the open ring is, from the table at $8E:9968; bit 0: RING_NO_PARTNER
RING_PICKED = $0BF9         ; the slot of the open ring chosen once (it blinks): B on it again confirms it, Y clears it (RING_MENU_CURSOR_SECTOR)
RING_PICKED_NONE = $FFFF    ; RING_PICKED: nothing chosen
SHOP_MENU_VARS = $0D0D      ; the shop and save prompts' menu variables, free while neither is open
SHOP_MENU_VARS_END = $0D63
RING_DEBUG = $0F5A          ; the debug ring: count, cursor, 16 items; never filled in this release (RING_DEBUG_COUNT)
RING_DEBUG_END = $0F80      ; with the two bytes after it, which nothing touches (RING_DEBUG_PAD)
