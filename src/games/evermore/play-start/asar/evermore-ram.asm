; Secret of Evermore (US): its work RAM by our own names, for Everscript's Asar patches. Addresses only: what a
; word holds and which values mean what is in evermore.asm. Every patch the extension exports includes this file, and
; the tabs assemble their code against it. Writes nothing.
; Words are given in bank $7E without the bank ($0EC6 is $7E:0EC6): the game runs with the data bank at $7E or $80
; (which mirrors $0000-$1FFF), so `lda.w PAD_HELD` reads them; from any bank `lda.l WRAM+PAD_HELD`.
; Evidence: the knowledge entries (soe://ram/<address>) and the comments in our patches' sources.

WRAM = $7E0000

; ---- Direct page: the engine's registers (knowledge DIRECT_PAGE_BLOCK) -------------------------------
ARG = $02                   ; a routine's first argument or result (a script operand's value)
ARG2 = $04
LONG_PTR = $26              ; a 24-bit pointer the engine reads tables through ([$26],y)
POINT_X = $46               ; a point a search tests, in trigger cells
POINT_Y = $48
ENTITY = $4C                ; the entity a routine works on (the trigger search, the waypoint code)
ENTITY_ARG = $4E
SCRIPT_SLOT = $7E           ; the running script's slot (an address in SCRIPT_SLOTS)
RUN_INDEX = $80             ; where the scheduler is in its run list
SCRIPT_PC = $82             ; the next byte of the running script, 24 bits ($82 address, $84 bank)

; ---- Pads (the game reads pad 1 only) ----------------------------------------------------------------
PAD_UNUSED = $0104          ; pad 1's held buttons minus those an action already used up (joypad_acknowledge_or_clear_buttons)
SCREEN_BRIGHTNESS = $0106   ; the INIDISP shadow the NMI writes to $2100: brightness 0-15, bit 7 forced blank
PAD_HELD = $0EC6            ; pad 1 as read this frame

; ---- The party ---------------------------------------------------------------------------------------
LEADER = $0F42              ; the character the camera and the doors follow (BOY or DOG)
BOY_PTR = $0F3E             ; BOY, kept where scripts read "the Boy"
DOG_PTR = $0F40             ; DOG, kept where scripts read "the Dog" (`camera_on_dog` compares with it)
BOY = $4E89                 ; the Boy's character record (Boy.hp ...)
DOG = $4F37                 ; the Dog's, $AE after it
OTHER = BOY^DOG             ; eor a character with it to get the other one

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
        .facing: skip 2     ; FACE_* (even values; diagonals between)
        skip $06
        .hp: skip 2
        skip $02
        .stamina: skip 2    ; the attack's charge
        skip $0C
        .cell_flags: skip 2 ; the collision cell it stands on (CELL_* bits)
        skip $2C
        .waypoint: skip 2   ; the waypoint the AI walks to, negative for none
        skip $0C
        .ai_state: skip 2   ; the companion AI's state (AI_*)
        skip $1A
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

; ---- Stats and equipment ----------------------------------------------------------------------------
BOY_EVADE = $0A3F           ; two of the Boy's stats, which the Atlas glitch overflows
BOY_MAGIC_DEFENCE = $0A41
DOG_EVADE = $0A89           ; the same of the Dog's (his stats lie $4A after the Boy's)
DOG_MAGIC_DEFENCE = $0A8B
WEAPON = $0ABA              ; the Boy's weapon in hand
ALCHEMY_RING = $0AD2        ; the alchemy ring's slots, two formula ids to a word (SELECTED_ALCHEMY_*)

; ---- Inventory (saved) ------------------------------------------------------------------------------
ALCHEMY_KNOWN = $2258       ; formulas known: a bit each, Acid Rain first (ALCHEMY_KNOWN_FLAGS)
BUFF_FLAGS = $2262          ; BUFF_* bits: what the party wears or keeps (the run step tests the Jaguar Ring's at $90:82AB)
WEAPONS_OWNED = $22DA       ; a bit per weapon (WEAPONS_OWNED_FLAGS_0)
INGREDIENTS = $22FF         ; a byte per ingredient, Wax first
CONSUMABLES = $2315         ; a byte per consumable, Petals first; the next eight bytes
DOG_FORM_INDEX = $2363      ; the Dog's form now, 2 per form: stands for the act
SCRIPT_PALETTE = $23CD      ; a palette a script gave the Boy (a dark room), 0 for none
WEAPON_REQUEST = $2441      ; the weapon a room hands the Boy when it loads; cleared then
DOG_FORM_REQUEST = $2443    ; the Dog's next form, asked for by a room

; ---- Event scripts ----------------------------------------------------------------------------------
SCRIPT_VARS = $2258         ; where a script's `write_word` addresses count from (%write_word)
SCRIPT_SLOTS = $28FC        ; the script slots, SCRIPT_SLOT_SIZE bytes each (VM_SCRIPT_SLOTS)
SCRIPT_RUN_LIST = $2F28     ; the run list after the last slot
SCRIPT_BUSY = $1436         ; not 0: a script runs; the field tick inside it is a wait (text, menu)
SELECT_SCRIPT = $0EB2       ; a script a room put on Select, $FFFF for none
STEP_BOX = $2429            ; the step-on box the leader stands in (its script), $FFFF none (STEP_ON_BOX_CURRENT)
struct ScriptSlot 0
    skip $03
    .state: skip 2          ; SLOT_* (evermore.asm)
    .box: skip 2            ; the step-on box a SLOT_WAITS_FOR_BOX script waits to be left
endstruct

; ---- Rooms, the camera and triggers -----------------------------------------------------------------
CAMERA_LEFT = $2401         ; the camera's edges, in room pixels
CAMERA_TOP = $2405
ROOM_ORIGIN_X = $0F86       ; the room's origin, in trigger cells
ROOM_ORIGIN_Y = $0F88
STEP_DITHER = $0F36         ; 0, 3, 1, 2 by turns: a step of n moves n / 4 pixels on average (STEP_DITHER_COUNTER)
STEP_BOXES_END = $1062      ; the end of the room's step-on boxes (an offset from STEP_BOXES)
STEP_BOXES = $1064          ; a 24-bit pointer to them: six bytes each
FORM_WALK = $1445           ; the walk animation of the Dog's form
WEAPON_LOADED = $1434       ; the weapon whose palette and pictures are loaded

; ---- Ring menus ------------------------------------------------------------------------------------
RING_CALLER = $05A7         ; the character whose ring menu is open (RING_MENU_CALLER_ACTOR)
RING_REQUESTS = $05A9       ; RING_* bits: the ring menus the control code asked for this frame
RING_FLAGS = $05AB          ; bit 0: a ring menu is open
