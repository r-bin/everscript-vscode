; The two-player mode. One idea carries it: the game reads pad 1 from PAD_HELD and PAD_UNUSED (held, minus what was used up) in
; some sixty places, so those words hold the pad of whoever acts right now and no reader changes. "Who acts" is Two.ctx: a character
; while it is controlled, who opened a ring menu while it is open, who started a script while it runs.
;
; Entered with A/X/Y 16 bits and direct page 0. "DB=7E" marks a routine that needs data bank $7E.
;;
;; Lines that start with ";;" are notes on this file and stay out of builds. Blocks `if !NAME` ... `endif`
;; are switches (Asar syntax; `if !A || !B`: either). two-players.ts (`SWITCHES`, `partsOf`) says which a
;; setup has; the build keeps their code and drops the rest, and the Asar export keeps each one it has as
;; a switch at the top of the patch, so a reader can turn it off. Core switches, in every two-player build:
;;   CHARGE        a character a player moves charges past 100 %, as the leader does
;;   OWN_RINGS     a ring menu answers only the pad that opened it
;;   OWN_SCRIPTS   a script answers the pad of the player who started it; its "active" is player 1's character (script_active)
;;   ONE_AT_A_TIME  a check or talk waits while the partner's own script holds the partner
;;   P2_STEP_ON    player 2's character opens doors and sets off step-on areas (needs OWN_SCRIPTS)
;; Parts, only in setups that ask for them:
;;   RINGS         the ring buttons open other menus than the game's (`RING_RULE`), or PARTNER
;;   LAYOUT        a pad's buttons differ from the game's: translated before the control code
;;   LEASH         a player who leaves the screen walks back
;;   CAMERA        a button that takes the camera to the own character
;;   CAMERA_BOY    the camera stays on player 1's character: back to it whenever both play, as in the game, and on it
;;                 while the AI walks it after player 2's
;;   CAMERA_BETWEEN  with CAMERA_BOY: while both play, the camera keeps both in view, player 1's first
;;   PARTNER       the partner's ring button does something else than the game's (`PARTNER_RING`)
;;   LOOT          somebody else than the Boy loots (`LOOT_RULE`)
;;   TWO_BOYS      with LOOT: the Dog's place looks like the Boy, so he is the one shown looting
;;   FIRST_IS_DOG  player 1 plays the Dog, player 2 the Boy
;;   SECOND_BOY_WEAPON  two boys: the second (in the Dog's records, with the Boy's pictures) holds the Boy's weapon
;;   SECOND_BOY_COLORS  with SECOND_BOY_WEAPON: he also wears its colours, when neither boy has other colours
;;   SECOND_BOY_CASTS   two boys: a formula is cast by the boy whose player steers the ring
;;   SECOND_BOY_RING    two boys: the Boy's ring opened by the second boy's player opens around him
;;   OWN_ALCHEMY_RING   two boys: each has his own alchemy ring (which formulas sit on it); the known formulas stay shared
;;   OWN_INGREDIENTS    two boys: each has his own ingredients
;;   OWN_CONSUMABLES    two boys: each has his own consumables (petals, nectar, ... call beads)
;;   OWN_WEAPON         two boys: each holds his own weapon; only the bone both at once
;;   SECOND_BOY_SCREENS two boys: the stats, weapon skill and action screens show the second as a boy
;; Player 1 plays the Boy and player 2 the Dog, from the first field frame on; nobody switches characters. The AI
;; buttons (AI_BUTTON, Select by default) are core, no switch: a tap of player 2's hands the Dog to the AI and takes it
;; back, a tap of player 1's does the same with the Boy; neither looks at the other player. Each acts when its button is the
;; only one down, as the game's matcher does (a direction held when handing over: the AI's own idle walk goes on, no
;; code of ours). The game's own Select (switch
;; characters) never runs. A room's own Select script (SELECT_SCRIPT, the pyramid's floors) runs for either player's Select while
;; one of the two is on another floor or stopped (room_select).
;; While the AI has player 2's character, a scene that gives control to it (opcode $98) is ignored: only player 2
;; plays it.
;; Vanilla as if made for two: the Boy is `active` and has the camera, the Dog `inactive`; with only one in,
;; that one. A character a scene left out (PARTY_UNAVAILABLE: Ivor's Dog maze, the pyramid's split floors) never has the
;; camera, sets off no step-on box, and its player's AI button does nothing (in the pyramid it brings that character's floor). Pad 1 steers nothing while only the Dog is in;
;; handed to the AI then, the Dog keeps the camera and stands (nobody plays) until player 2 takes it back. Scripts' `active`
;; (script_active): player 1's while both are in; player 2's when a scene left player 1's out; the one a scene put in control
;; (opcode $98) while it leads; inside the loot scripts, who opened them; where a room has a script on Select, who started it. With player 1's handed to the AI it is still player 1's,
;; and `camera_on_dog` answers by `active`, not by where the camera is. A loot script that calls a shared script outside its
;; range is answered there as any script.

; Core, no switch: the AI buttons' code (player 2 takes the Dog and hands it to the AI, player 1 the same with the Boy, the camera hand-over, stop_charging).
; Writes outside its own RAM: the pad words (PAD_HELD, PAD_UNUSED), STEP_BOX (latch_load), the characters' flags2
; (stop_charging), the leader and the camera (the hand-overs), and the companion's waypoint and the waypoint pool
; (ai_anchor, ai_release: Character.waypoint, companion_waypoint_anchor_init, waypoint_node_release).
if !SECOND_BOY_WEAPON || !SECOND_BOY_CASTS || !SECOND_BOY_RING || !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !OWN_WEAPON
; Parts write as well: SECOND_BOY_WEAPON the Dog's stats (DogStats.anims, DogStats.dodge; with SECOND_BOY_COLORS DogStats.palette, its word in
; SPRITE_PALETTES and CGRAM through load_sprite_palette), SECOND_BOY_CASTS RING_CALLER (left on the caster after a cast),
; OWN_ALCHEMY_RING ALCHEMY_RING, OWN_INGREDIENTS INGREDIENTS, OWN_CONSUMABLES CONSUMABLES (the second boy's in them while his
; player's ring is open and during the turns of a script his player started; the first's otherwise, always while the game saves),
; OWN_WEAPON Second.weapon (a weapon ring the second boy's player steers chooses his, not WEAPON_REQUEST) and RING_PICKED
; (his refused Bazooka: nothing picked),
; SECOND_BOY_SCREENS, while his stats page is open (the game stands still): the two stats records, names and stats pointers change places, WEAPON is his,
; SECOND_BOY_RING CAMERA_SECOND (the second boy while his player's Boy ring is open; the game clears it when the ring closes).
; Two boys: the second's strikes take the Dog's attack plus his weapon's power (weapon_power), with the Dog's level and charge, and his formulas the shared levels and bag; a formula he
; casts reads the Dog's stats record where it reads its caster's (measured: Heal works; not every formula played).
endif
; Limits: the two pad hooks (pads_in, pads_out) run every NMI, also while player 2 is out (a push, a test, a pull);
; SLOT_CTX spans 1.5 KB of OUR_SLOT_RAM for 20 slots of two words (player, B's character); a ring menu or full-screen redraw open while player 2 takes or hands over the Dog
; is settled by the next room enter (Two.ctx reset), not before. A press shorter than a lag frame can go unseen (pads_in).
; Another patch may keep its words in BODY_RAM..BODY_RAM_END (evermore.asm): Field is placed around them, so both apply together.
assert !OWN_SCRIPTS >= !P2_STEP_ON, "P2_STEP_ON needs OWN_SCRIPTS: a door's script must mean the character that walked in"
if !PARTNER
assert !RINGS, "PARTNER needs RINGS: its choices live in the rule table's code"
endif
if !TWO_BOYS
assert !LOOT, "TWO_BOYS needs LOOT"
endif
if !CAMERA_BETWEEN
assert !CAMERA_BOY, "CAMERA_BETWEEN needs CAMERA_BOY: its hook, and player 1's character leading"
endif
if !SECOND_BOY_COLORS
assert !SECOND_BOY_WEAPON, "SECOND_BOY_COLORS needs SECOND_BOY_WEAPON"
endif
if !SECOND_BOY_RING
assert !OWN_RINGS, "SECOND_BOY_RING needs OWN_RINGS: the ring opens around the boy of who steers it (Two.ctx)"
endif
if !SECOND_BOY_CASTS
assert !OWN_RINGS, "SECOND_BOY_CASTS needs OWN_RINGS: the caster is whoever steers the ring (Two.ctx)"
endif
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
assert !OWN_RINGS, "OWN_ALCHEMY_RING, OWN_INGREDIENTS and OWN_CONSUMABLES need OWN_RINGS: the ring is the steering player's boy's (Two.ctx)"
endif
if !SECOND_BOY_SCREENS
assert !OWN_RINGS, "SECOND_BOY_SCREENS needs OWN_RINGS: a page shows the boy of who steers the ring (Two.ctx)"
assert !SECOND_BOY_WEAPON, "SECOND_BOY_SCREENS needs SECOND_BOY_WEAPON: the stats page shows his strike with his weapon (weapon_power)"
endif
if !OWN_WEAPON
assert !OWN_RINGS, "OWN_WEAPON needs OWN_RINGS: the weapons ring chooses for the steering player's boy (Two.ctx)"
assert !SECOND_BOY_WEAPON, "OWN_WEAPON needs SECOND_BOY_WEAPON: his own weapon's look goes where the Boy's is copied"
endif

; Who acts (Two.ctx), and the player of the character party_tick drives (Two.who): a player, or 0 for nobody in particular. Even, so
; that a player's value minus 2 is the offset of its word in the per-player settings tables.
PLAYER_1 = 2
PLAYER_2 = 4
PLAYERS = PLAYER_1|PLAYER_2 ; eor a player with it: the other one
AI_BUTTON_P2_OFFSET = PLAYER_2-PLAYER_1 ; offset of player 2's word in AI_BUTTON (one word per player, in player order)
ARMED = 1               ; Field.armed: it walked to where it stands
HOLDS_TAKEN = 1        ; Two.ai_holds_p2: the frame after player 2 takes the own character, the AI still holds a waypoint
if !PARTNER || !LOOT
RULE_ROW = 4            ; a rule table: a row per player, a word per character
endif
if !PARTNER
; What the partner's ring button does while both play (a word per character, from the Party tab's rules)
PARTNER_NOTHING = 0
PARTNER_WHO_PRESSED = 1 ; it opens the partner's ring, steered by who pressed it
PARTNER_STEERS = 2      ; the partner's pad steers it
RING_FIELD_ONLY = 3     ; as PARTNER_STEERS, but not inside an open ring
endif

; Ours, in WRAM the game never touches (OUR_RAM, evermore.asm). Every field is a word unless it says otherwise.
struct Two OUR_RAM
    .held1: skip 2          ; player 1's pad: held
    .unused1: skip 2        ; held and not yet used up
    .held2: skip 2          ; player 2's pad: held
    .unused2: skip 2        ; held and not yet used up
    .ctx: skip 2            ; who acts: PLAYER_1, PLAYER_2, or 0 for both pads merged
    .busy: skip 2           ; not 0: the NMI leaves every pad word alone (set_ctx, let_go, p2_takes and field_pads hold it
                            ; while they swap whose pad the words are: inc, note_used, load, dec)
    .p2: skip 2             ; player 2's character, 0 while the AI plays it
if !OWN_RINGS || !RINGS
    .open_boy: skip 2       ; Two.ctx of who asked for the Boy's ring
    .open_dog: skip 2       ; ... for the Dog's
endif
    .ai_holds_p2: skip 2    ; not 0: the AI still holds a waypoint for player 2's character (the frame after player 2 takes it, or
                            ; while it is walked back on screen); player 2's next played frame releases it (party_tick)
if !OWN_SCRIPTS
    .scene_lead: skip 2     ; the character a scene put in control (opcode $98), `active` while it leads (script_active)
endif
    .read2: skip 2          ; pad 2 as read this frame
    .used_up: skip 2        ; note_used: the buttons the game used up
    .who: skip 2            ; the player of the character party_tick drives
if !OWN_RINGS || !RINGS
    .rings_before: skip 2   ; RING_REQUESTS before the control code ran, to tell its new requests
endif
if !ONE_AT_A_TIME
    .partner_ctx: skip 2    ; partner_acts: the partner's player
endif
    .finding: skip 2        ; not 0: step_on_trigger_search only finds the box (step_found)
if !RINGS
    .rings_new: skip 2      ; the ring requests the control code just made
endif
if !LAYOUT
    .raw_held: skip 2       ; the pad before translation, held
    .raw_unused: skip 2     ; ... not yet used up
    .moved: skip 2          ; the translated buttons that were not used up yet
endif
if !SECOND_BOY_CASTS
    .caster_was: skip 2     ; RING_CALLER before a formula's cast routine ran (second_boy_casts)
endif
    .p2_ai: skip 2          ; not 0: player 2 handed the own character to the AI (player 1's: Field.ai1); 0 (the session start): player 2 plays it,
                            ; taken on the first field frame with two pads (until then Two.p2 is still 0)
    .end:
endstruct
assert Two.end <= BODY_RAM, "Two runs into BODY_RAM"
; What the two players do on the field: step-on boxes, handing over, walking on. It starts after BODY_RAM_END:
; BODY_RAM..BODY_RAM_END holds a sibling patch's words (evermore.asm names it), so the two can be applied together.
FIELD_BOY = 0           ; Field's pairs of words: the Boy's, then the Dog's
FIELD_DOG = 2
struct Field BODY_RAM_END
    .latch: skip 4          ; STEP_BOX of the Boy and of the Dog, while both play
    .armed: skip 4          ; 0: came into the box other than by walking; it starts nothing until left
    .last_x: skip 4         ; where the Boy and the Dog were a frame ago
    .last_y: skip 4
    .box: skip 2            ; the script of the step-on box found (step_box_find)
    .ai1: skip 2            ; not 0: player 1 handed the own character to the AI, which follows player 2's (or, leading, as both AI's)
if !OWN_SCRIPTS
    .talker: skip 2         ; the character that just pressed B at a person, sign or pot: the script that starts takes it (slot_new), 0 once one did
endif
    .end:
endstruct
assert Field.end <= OUR_RAM_END, "Field runs past OUR_RAM_END"
; Who started each script: a word per slot at the slot's own offset from OUR_SLOT_RAM, so the scheduler's slot address
; indexes it with no arithmetic; of the 1.5 KB that spans, only the 20 words at slot offsets are used.
SLOT_CTX = OUR_SLOT_RAM-SCRIPT_SLOTS
assert SLOT_CTX+SCRIPT_RUN_LIST <= OUR_SLOT_RAM_END, "SLOT_CTX runs past OUR_SLOT_RAM_END"
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !OWN_WEAPON
; Two boys: the second boy's own copies of what the game keeps once. They are swapped with the game's while his player
; uses them, so the game's places hold the first boy's otherwise (and always while the game saves).
struct Second SECOND_BOY_RAM
    .ring: skip 9           ; the alchemy ring (ALCHEMY_RING_SLOTS; Asar takes no name here) of the boy whose ring is not in ALCHEMY_RING
    .in: skip 2             ; not 0: the game's places hold the second boy's things, Second the first boy's
    .set: skip 2            ; not 0: Second holds a boy's things; 0 from the session start, so that his first use takes a
                            ; copy of the first boy's ring (a new game's empty ring, a loaded save's) and an empty bag
    .bag: skip 30           ; INGREDIENTS and CONSUMABLES as the game lays them out (INGREDIENT_COUNT+CONSUMABLE_COUNT);
                            ; only the owned part (BAG_FROM..BAG_TO) is used
    .was_ring: skip 2       ; Second.in before an opening ring put in its steering boy's (second_ring_in)
    .was_menu: skip 2       ; Second.in before the save put in the first boy's (save_first)
    .weapon: skip 2         ; OWN_WEAPON: his weapon in hand as WEAPON (2·weapon), 0 until his player chooses one (second_weapon)
    .sums: skip 8           ; each save slot's checksum word as the save menu opened (save_in): the picked slot's changed: it was written
    .loaded: skip 2         ; not 0: second_load just took his things from the save loaded; the session start keeps them
    .first_weapon: skip 2   ; the first boy's WEAPON while the weapon skill screen shows the second's (skill_open)
    .end:
endstruct
; His things in battery RAM: a block per save slot from SECOND_SAVE_SRAM, written with the slot (save_second), taken back
; with it (second_load). The vanilla slot is never changed, so saves load in both directions; a slot saved without
; him (another ROM, a vanilla save) has a block whose .slot_sum does not match it, and he starts with nothing of his own.
SECOND_SAVE_MAGIC = $4232   ; "2B"
SECOND_THINGS = Second.was_ring-Second.ring
struct SecondSave 0
    .magic: skip 2          ; SECOND_SAVE_MAGIC
    .slot_sum: skip 2       ; the save slot's checksum word when this block was written: the block belongs to that save
    .sum: skip 2            ; SECOND_SAVE_MAGIC plus every byte from .weapon on (second_block_sum)
    .weapon: skip 2         ; Second.weapon
    .things: skip 43        ; SECOND_THINGS (Asar takes no name here): his alchemy ring, .in (cleared by a load), .set, his bag
    .end:
endstruct
assert SecondSave.end-SecondSave.things == SECOND_THINGS, "SecondSave.things holds Second.ring..Second.was_ring"
SECOND_SAVE_BLOCK = 64      ; a block's size
assert SECOND_SAVE_BLOCK == 64, "block_offset shifts slot·2 left 5 times"
assert SecondSave.end <= SECOND_SAVE_BLOCK, "a SecondSave block fits its 64 bytes"
assert SECOND_SAVE_SRAM+(4*SECOND_SAVE_BLOCK) <= SECOND_SAVE_SRAM_END, "four SecondSave blocks fit SECOND_SAVE_SRAM"
assert SECOND_SAVE_SRAM >= SAVE_SLOTS_END, "SECOND_SAVE_SRAM lies past the game's save slots"
assert Second.end <= SECOND_BOY_RAM_END, "Second runs past SECOND_BOY_RAM_END"
assert Second.in-Second.ring == ALCHEMY_RING_SLOTS, "Second.ring holds one alchemy ring"
assert Second.was_ring-Second.bag == INGREDIENT_COUNT+CONSUMABLE_COUNT, "Second.bag holds the ingredients and the consumables"
endif
if !OWN_INGREDIENTS || !OWN_CONSUMABLES
; The part of the bag each boy has his own of: the ingredients, the consumables, or both (they lie one after the other).
if !OWN_INGREDIENTS
BAG_FROM = INGREDIENTS
else
BAG_FROM = CONSUMABLES
endif
if !OWN_CONSUMABLES
BAG_TO = CONSUMABLES+CONSUMABLE_COUNT
else
BAG_TO = CONSUMABLES
endif
endif

if !SECOND_BOY_SCREENS
struct SecondPage SECOND_PAGE_RAM
    .open: skip 2           ; not 0: his stats page is up, his records are in the Boy's places (page_swap)
    .attack: skip 2         ; his attack without his weapon: his page shows it with the weapon, as the Boy's does
    .weapon: skip 2         ; the first boy's WEAPON meanwhile
    .was_in: skip 2         ; Second.in before his page put his things in
    .end:
endstruct
assert SecondPage.end <= SECOND_PAGE_RAM_END, "SecondPage runs past SECOND_PAGE_RAM_END"
PAGE_TITLE = $0499          ; the stats pages' title window (a Window)
MARKER_BOTTOM_Y = 144       ; the Boy's marker on the Action screen's lower row: 55 pixels under his place on the upper one
FIGHT_X = $A7               ; "FIGHT" on the Action screen
AGGRESSIVE_X = $8F          ; "AGGRESSIVE" on the Action screen, left of where the shorter "FIGHT" starts
endif

if !P2_STEP_ON
JUMP = 32               ; pixels in one frame: a script moved it
endif

; ---------------------------------------------------------------- the pads, once per NMI
; Three pairs of words (held, and held minus used up): the game's (PAD_HELD, PAD_UNUSED: sixty places read them),
; player 1's (Two.held1/unused1) and player 2's (Two.held2/unused2). The NMI reads both pads into the Two pairs;
; load_ctx copies the pair of Two.ctx into the game's words, and note_used first takes what the game used up of the
; old ones back to that pair. While that swap runs Two.busy is not 0 and the NMI leaves the words alone.
; Two.ctx says whose pad the game's words hold: PLAYER_1, PLAYER_2, or 0 (both pads merged; alone, the game's own).

; Replaces `lda.w PAD_HELD : eor.w PAD_UNUSED` at $80:847A, where the game starts its pad update. While Two.busy our code
; is changing the pad words (a few instructions: a swap of whose pad they are): carry set skips the game's update to its
; end, and nothing here touches them. That NMI only comes in a lag frame; the pads are read again the next one, so only
; a press shorter than that frame could go unseen. Both in: what the game used up of its words is noted for who acted, and the words
; become player 1's own, so the game updates player 1's pad as it always does (pads_out keeps it). Alone: the game's
; words stay its own. Returns what the replaced code leaves in A, carry clear.
pads_in:
    %push_db(DB_WRAM)
    lda.w Two.busy
    bne pads_in_busy
    lda.w Two.p2
    beq pads_in_game
    jsr note_used
    jsr pads_of_one
pads_in_game:
    lda.w PAD_HELD
    eor.w PAD_UNUSED
    plb
    clc
    rtl
pads_in_busy:
    plb
    sec
    rtl

; Replaces `sta.w PAD_HELD : and.w PAD_UNUSED` at $80:84A0, where the game has read pad 1 (A); its own
; `sta.w PAD_UNUSED` follows with the A returned here. Player 2's pad is read and kept here every frame (the game
; never reads it). Both in: player 1's words, as the game just made them, are kept, and the game's words get the pad
; of whoever acts (load_ctx). Keeps X and Y.
pads_out:
    %push_db(DB_WRAM)
    sta.w PAD_HELD
    and.w PAD_UNUSED
    sta.w PAD_UNUSED
    %pad2_read(Two.read2, pads_two_read)
pads_two_read:
    %pad_unused_update(Two.held2, Two.unused2, Two.read2)
    lda.w Two.p2
    beq pads_out_done
    lda.w PAD_HELD
    sta.w Two.held1
    lda.w PAD_UNUSED
    sta.w Two.unused1
    jsr load_ctx
pads_out_done:
    lda.w PAD_UNUSED
    plb
    rtl

; Puts the pad of Two.ctx A in the game's words; what was used up of the old one is noted first. Two.ctx becomes A
; while player 2 is in, else 0 (alone, anybody is nobody in particular: the game's words are its own). DB=7E.
; Keeps X and Y. The pha/pla keeps A while the test on Two.p2 sets the flags.
set_ctx:
    pha
    lda.w Two.p2
    beq set_ctx_alone
    pla
    bra set_ctx_known
set_ctx_alone:
    pla
    lda.w #0
set_ctx_known:
    cmp.w Two.ctx
    bne switch_ctx
    rts
switch_ctx:
    inc.w Two.busy
    pha
    jsr note_used
    pla
    sta.w Two.ctx
    jsr load_ctx
    dec.w Two.busy
    rts

note_used:              ; what the game used up of its words (held, no longer unused) is used up on the pads of Two.ctx
    lda.w PAD_HELD
    eor.w PAD_UNUSED
    sta.w Two.used_up      ; the buttons used up
    lda.w Two.ctx
    cmp.w #PLAYER_2
    beq used_two
    lda.w Two.used_up
    trb.w Two.unused1
    lda.w Two.ctx
    bne used_done       ; PLAYER_1: pad 1 only
used_two:               ; PLAYER_2, or 0 (both pads merged): pad 2 as well
    lda.w Two.used_up
    trb.w Two.unused2
used_done:
    rts

; The game's words from player 1's pad. DB=7E.
pads_of_one:
    lda.w Two.held1
    sta.w PAD_HELD
    lda.w Two.unused1
    sta.w PAD_UNUSED
    rts

; Player 2's character goes to the AI: the game's words are player 1's pad again, and the game keeps them from now on. DB=7E.
let_go:
    inc.w Two.busy      ; the NMI leaves the words alone meanwhile
    jsr pads_of_one
    stz.w Two.p2
    dec.w Two.busy
    rts

load_ctx:               ; the game's words from the pads of Two.ctx
    lda.w Two.ctx
    cmp.w #PLAYER_2
    beq load_two
    jsr pads_of_one
    lda.w Two.ctx
    bne load_done
    lda.w Two.p2
    beq load_done
    lda.w Two.held2
    tsb.w PAD_HELD
    lda.w Two.unused2
    tsb.w PAD_UNUSED
    bra load_done
load_two:
    lda.w Two.held2
    sta.w PAD_HELD
    lda.w Two.unused2
    sta.w PAD_UNUSED
load_done:
    rts

; ---------------------------------------------------------------- characters


; Replaces the choice "leader: the pad, other: the AI" of both party behaviours ($8F:D05E, $8F:D0A8).
; Alone, it is the game's own choice. Y = the character. DB=7E. A is free: each routine it goes on to loads A before
; reading it (player_human_control_boy/_dog, and the follow through ai_companion_boy_follow).
party_tick:
    lda.w Two.p2
    bne tick_both
    lda.w Two.p2_ai
    beq tick_one        ; one pad: the game's own
    lda.w PARTY_UNAVAILABLE
if !FIRST_IS_DOG
    and.w #DOG_UNAVAILABLE
else
    and.w #BOY_UNAVAILABLE
endif
    bne tick_nobody     ; only player 2's is in, and the AI has it
tick_one:
    lda.w Field.ai1     ; player 1 gave the own character to the AI as well: both follow
    beq tick_solo
    jmp follow
tick_solo:
    cpy.w LEADER
    beq tick_alone
    jmp follow
tick_alone:
    cpy.w #DOG
    beq tick_alone_dog
    jml player_human_control_boy
tick_alone_dog:
    jml player_human_control_dog
; Only player 2's character is in and player 2 handed it to the AI: nobody plays. It keeps the camera and `active` and
; stands: the game's own control code with no button down (pad 1 has nothing to steer; player 2's AI button takes it back).
tick_nobody:
    cpy.w LEADER
    beq nobody_steers
    jmp follow
nobody_steers:
    inc.w Two.busy      ; the NMI leaves the words alone meanwhile (a frame's update of pad 1 may be skipped: it steers nothing)
    lda.w PAD_HELD
    pha
    lda.w PAD_UNUSED
    pha
    stz.w PAD_HELD
    stz.w PAD_UNUSED
    cpy.w #DOG
    beq nobody_dog
    jsl player_human_control_boy
    bra nobody_done
nobody_dog:
    jsl player_human_control_dog
nobody_done:
    pla
    sta.w PAD_UNUSED
    pla
    sta.w PAD_HELD
    dec.w Two.busy
    rtl
tick_both:
    lda.w #PLAYER_1
    cpy.w Two.p2
    bne tick_whose
    lda.w #PLAYER_2
tick_whose:
    sta.w Two.who
    ; Player 1's handed to the AI (Field.ai1): the AI walks it, leading or not (player 2's left out, a scene holding it,
    ; a scene's swap): only player 1's AI button takes it back.
    lda.w Field.ai1
    beq tick_played
    lda.w Two.who
    cmp.w #PLAYER_1
    bne tick_played
    jmp follow
tick_played:
    cpy.w LEADER
    beq drive_who
if !LEASH
    jsr on_screen       ; off screen: walks back by the game's own following
    bcs tick_visible
    lda.w Two.ai_holds_p2
    bne follow
    inc.w Two.ai_holds_p2
    jsr ai_anchor
    bra follow
tick_visible:
endif
    lda.w Two.ai_holds_p2
    beq drive_who
    stz.w Two.ai_holds_p2
    jsr ai_release
drive_who:
    lda.w Two.who
    ldx.w Two.ctx
    phx
    jsr set_ctx
if !OWN_RINGS || !RINGS
    lda.w RING_REQUESTS
    and.w #BOTH_RINGS
    sta.w Two.rings_before
endif
if !LAYOUT
    inc.w Two.busy          ; the words hold the layout's buttons while the character is steered: the NMI leaves them
    jsr layout_in
endif
    cpy.w #DOG
    beq drive_dog
    jsl player_human_control_boy
    bra drive_done
drive_dog:
    jsl player_human_control_dog
drive_done:
if !LAYOUT
    jsr layout_out
    dec.w Two.busy
endif
if !OWN_RINGS || !RINGS
    jsr ring_rule
endif
    pla
    jsr set_ctx
    rtl
follow:
    cpy.w #DOG
    beq follow_dog
    jml ai_companion_boy_follow
follow_dog:
    jml ai_companion_dog_follow

if !LEASH
; Carry set: the character Y is on screen. Coming back takes more than staying. Keeps Y. DB=7E.
on_screen:
    ldx.w #0
    lda.w Two.ai_holds_p2
    beq on_screen_test
    ldx.w #2
on_screen_test:
    lda.w Character.x,y
    sec
    sbc.w CAMERA_LEFT
    sec
    sbc.l MARGIN,x
    bmi off_screen
    cmp.l WIDTH,x
    bcs off_screen
    lda.w Character.y,y
    sec
    sbc.w CAMERA_TOP
    sec
    sbc.l MARGIN_TOP,x
    bmi off_screen
    cmp.l HEIGHT,x
    bcs off_screen
    sec
    rts
off_screen:
    clc
    rts
MARGIN:
    dw 10,32
WIDTH:
    dw 236,192
MARGIN_TOP:
    dw 28,48
HEIGHT:
    dw 192,152
endif

; The AI takes over the character Y: ai_anchor (evermore.asm).
%ai_anchor_routine()

; A player takes over the character Y: ai_release (evermore.asm).
%ai_release_routine()

if !LAYOUT
; The layout of the pad in Two.ctx, as the buttons the game's code asks for. DB=7E, keeps Y.
layout_in:
    phy
    lda.w Two.ctx
    dec a
    dec a
    tax
    lda.l LAYOUT_CHANGED,x
    beq layout_in_done
    txa
    asl a
    asl a
    asl a
    asl a
    tax                 ; 0 or 32: the pad's eight pairs
    lda.w PAD_HELD
    sta.w Two.raw_held
    and.w #PAD_DPAD
    sta.w PAD_HELD
    lda.w PAD_UNUSED
    sta.w Two.raw_unused
    and.w #PAD_DPAD
    sta.w PAD_UNUSED
    ldy.w #8
layout_in_next:
    lda.l LAYOUT,x
    and.w Two.raw_held
    beq layout_in_step
    lda.l LAYOUT+2,x
    tsb.w PAD_HELD
    lda.l LAYOUT,x
    and.w Two.raw_unused
    beq layout_in_step
    lda.l LAYOUT+2,x
    tsb.w PAD_UNUSED
layout_in_step:
    inx
    inx
    inx
    inx
    dey
    bne layout_in_next
    lda.w PAD_UNUSED
    sta.w Two.moved
layout_in_done:
    ply
    rts

layout_out:
    lda.w Two.ctx
    dec a
    dec a
    tax
    lda.l LAYOUT_CHANGED,x
    beq layout_out_done
    txa
    asl a
    asl a
    asl a
    asl a
    tax
    lda.w PAD_UNUSED          ; used up: was set, is not any more
    eor.w #ALL_BITS
    and.w Two.moved
    sta.w Two.moved
    ldy.w #8
layout_out_next:
    lda.l LAYOUT+2,x
    and.w Two.moved
    beq layout_out_step
    lda.l LAYOUT,x
    trb.w Two.raw_unused
layout_out_step:
    inx
    inx
    inx
    inx
    dey
    bne layout_out_next
    lda.w Two.raw_held
    sta.w PAD_HELD
    lda.w Two.raw_unused
    sta.w PAD_UNUSED
layout_out_done:
    rts
endif

if !CHARGE
; Replaces "the leader has no charge limit" at $8F:CC77. Carry set: no limit for the character Y.
charge_limit:
    cpy.w #BOY
    bcc charge_free
    lda.w Field.ai1     ; player 1's handed to the AI stops at 100 %, as the game's partner, leading or not
    beq charge_who
    cpy.w Two.p2
    bne charge_limited
charge_who:
    cpy.w LEADER
    beq charge_free
    lda.w Two.p2
    beq charge_limited
    lda.w Two.ai_holds_p2      ; the AI holds player 2's character only the frame after player 2 takes it (or while walking it back)
    beq charge_free
charge_limited:
    clc
    rtl
charge_free:
    sec
    rtl
endif

; ---------------------------------------------------------------- ring menus

if !OWN_RINGS || !RINGS
; The ring requests the control code just made: each notes whose pad steers its menu (Two.ctx, who pressed). DB=7E.
ring_rule:
    lda.w Two.rings_before
    eor.w #ALL_BITS ; the requests that were not there before
    and.w RING_REQUESTS
    and.w #BOTH_RINGS
    bne ring_asked
    rts
ring_asked:
if !RINGS
    ; the rule table, not the game, says which ring each button opens
    sta.w Two.rings_new
    trb.w RING_REQUESTS
    lda.w Two.ctx
    sta.w Two.who           ; table index: 8 per player, 4 per character, 2 for the partner's
    dec a
    dec a
    asl a
    asl a
    tax
    ldy.b ENTITY
    lda.w #RING_BOY
    cpy.w #DOG
    bne ring_own
    inx
    inx
    inx
    inx
    lda.w #RING_DOG
ring_own:
    bit.w Two.rings_new
    beq ring_other
    pha
    lda.l RING_RULE,x
    jsr ring_request
    pla
ring_other:
    eor.w #BOTH_RINGS
    bit.w Two.rings_new
    beq ring_ruled
if !PARTNER
    jsr partner_ring
    bcc ring_ruled
    cmp.w #PARTNER_STEERS
    bcc ring_partner
    lda.w Two.ctx           ; handed over: the partner's pad steers
    eor.w #PLAYERS
    sta.w Two.who
ring_partner:
endif
    lda.l RING_RULE+2,x
    jsr ring_request
else
    ldx.w Two.ctx       ; the game's own requests stand
    bit.w #RING_BOY
    beq ring_not_boy
    stx.w Two.open_boy
ring_not_boy:
    bit.w #RING_DOG
    beq ring_ruled
    stx.w Two.open_dog
endif
ring_ruled:
    rts
endif

if !PARTNER
; What the partner button does: A = PARTNER_RING for who acts, carry set when it opens a ring menu at all.
; With the AI as the partner, as in the game. Any DB, keeps X and Y.
partner_ring:
    lda.l WRAM+Two.p2
    beq partner_ring_free
    phx
    jsr actor_index
    lda.l PARTNER_RING,x
    plx
    cmp.w #PARTNER_WHO_PRESSED ; carry set: allowed
    rts
partner_ring_free:
    lda.w #PARTNER_WHO_PRESSED
    sec
    rts

; In an open ring the partner button changes to the other character's. Replaces `lda RING_FLAGS : bit #RING_OPEN`
; at $8E:AE59; Z clear: not now.
ring_switch:
    jsr partner_ring
    bcc ring_stays
    cmp.w #RING_FIELD_ONLY
    beq ring_stays
    lda.l WRAM+RING_FLAGS
    bit.w #RING_OPEN
    rtl
ring_stays:
    lda.w #1
    rtl

; The change itself. Replaces `jsl joypad_acknowledge_or_clear_buttons` (uses up the buttons A) at $8E:AE79: the menu may come with its player.
ring_handed:
    %push_db(DB_WRAM)
    trb.w PAD_UNUSED
    jsr partner_ring
    cmp.w #PARTNER_STEERS
    bne ring_kept
    lda.w Two.ctx
    eor.w #PLAYERS
    jsr set_ctx
ring_kept:
    plb
    rtl
endif

if !RINGS
; Asks for the ring A (2 the Boy's, 4 the Dog's, 0 none), steered by Two.who, when its character is free. Keeps X.
ring_request:
    cmp.w #RING_BOY
    beq ring_request_boy
    cmp.w #RING_DOG
    bne ring_no_request
    lda.w Dog.flags
    bit.w #CHAR_NOT_FREE
    bne ring_no_request
    lda.w #RING_DOG
    tsb.w RING_REQUESTS
    lda.w Two.who
    sta.w Two.open_dog
    rts
ring_request_boy:
if !SECOND_BOY_RING
    lda.w Two.who
    cmp.w Two.ctx
    bne ring_first_boy
    jsr second_boy_steers   ; the second boy opens it around himself: he must be free, not the first one, whom a scene may
    bcs ring_boy_free       ; hold or have left out (the palace grounds in act 2)
ring_first_boy:
endif
    lda.w Boy.flags
    bit.w #CHAR_NOT_FREE
    bne ring_no_request
ring_boy_free:
    lda.w #RING_BOY
    tsb.w RING_REQUESTS
    lda.w Two.who
    sta.w Two.open_boy
ring_no_request:
    rts
endif

if !OWN_RINGS
; Hooked at the entry of conditional_setup_hook, which the game calls in the two places that open a ring
; ($8E:E520, $8E:E53F): its buttons are the asker's while it runs. RING_CALLER, which the game set just before,
; tells whose ring it is.
;; A shop runs the same ring from script opcode $8A but jumps in past this entry, at $8E:A0DE: it stays inside its
;; script's turn, with the script's player's pad and, with two boys, his things.
ring_open:
    %push_db(DB_WRAM)
    lda.w RING_CALLER
    cmp.w #DOG
    beq ring_open_dog
    lda.w Two.open_boy
    bra ring_opened
ring_open_dog:
    lda.w Two.open_dog
ring_opened:
    jsr set_ctx
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    phx                     ; the game's callers may pass X
    jsr second_ring_in      ; the ring builds its items from the game's places as it opens
    plx
endif
    plb
    jsl ring_open_game
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    %call_keeping_regs(second_ring_out) ; every way out (a cast too: ring_close unwinds to the stack it saved) comes back here
endif
    bra ctx_none
ring_open_game:         ; the two instructions the hook took, then the game's routine goes on; its rtl comes back here
    lda.w SCREEN_BRIGHTNESS
    bit.w #INIDISP_FORCED_BLANK
    jml conditional_setup_hook+6
endif

; ---------------------------------------------------------------- scripts

if !OWN_SCRIPTS
; Hooked at the entry of reset_per_room_state: entering a room, the opcode that loads one, and the room drawn again
; after a full-screen ring menu. A new room starts with nobody acting, whoever opened the door, so its enter script
; means the camera's character.
room_enter:
    jsl room_reset_game
if !P2_STEP_ON
    php
    rep #$20            ; the game's routine may return with A 8 bits
    lda.w #0
    sta.l WRAM+Field.armed+FIELD_BOY
    sta.l WRAM+Field.armed+FIELD_DOG
    plp
endif
    bra ctx_none
room_reset_game:        ; the two instructions the hook took (DB = the routine's bank), then the game's routine
    %push_db_of(reset_per_room_state)
    jsl enable_nmi_auto_joypad
    jml reset_per_room_state+7
endif
if !OWN_RINGS || !OWN_SCRIPTS
ctx_none:               ; Two.ctx 0. Any widths and DB (it follows game routines); keeps A, X, Y, DB and the flags.
    php
    rep #$30
    %push_db(DB_WRAM)
    pha
    lda.w #0
    jsr set_ctx
    pla
    plb
    plp
    rtl
endif

if !OWN_SCRIPTS || !ONE_AT_A_TIME   ; the two that read SLOT_CTX
; A new script slot X belongs to whoever acts now. Replaces `lda #SLOT_RUNS : sta ScriptSlot.state,x` of the allocator
; (Y is free there). DB=7E.
slot_new:
    lda.w Two.ctx
    sta.w SLOT_CTX,x
if !OWN_SCRIPTS
    beq slot_new_stamped    ; nobody acts (a room's enter script): A = 0, no presser
    lda.w Field.talker      ; B started it: its `active` is who pressed B, whatever Select does meanwhile (script_active)
    bne slot_new_stamped
    lda.w SCRIPT_BUSY
    beq slot_new_stamped    ; the field starts it (a step-on box): no presser
    ldy.b SCRIPT_SLOT       ; a script calls or starts it (a talk's "hold `active`" is a script of its own): the same presser
    lda.w SLOT_CTX+2,y
slot_new_stamped:
    sta.w SLOT_CTX+2,x      ; a slot is SCRIPT_SLOT_SIZE bytes on: the word after its player is its own
    stz.w Field.talker
endif
    lda.w #SLOT_RUNS
    sta.w ScriptSlot.state,x
    rtl
endif

if !OWN_SCRIPTS
; Around one script's turn in the scheduler ($8C:D011, $8C:D01B). DB=7E.
slot_turn:
    stx.b RUN_INDEX
    sty.b SCRIPT_SLOT
    lda.w Two.p2
    beq slot_turns      ; alone: every script reads pad 1, as in the game
    lda.w SLOT_CTX,y
    jsr set_ctx
if !P2_STEP_ON
    jsr latch_load      ; a script that waits until its box is left means its own player's
endif
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    phx
    phy
    jsr second_boy_acts ; a script the second boy's player started (a chest, a shop, an alchemist) has his things
    jsr second_put_carry
    ply
    plx
endif
slot_turns:
    rtl
slot_done:
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    phy
    lda.w #0
    jsr second_put      ; the first boy's things back after every turn
    ply
endif
    lda.w Two.p2
    beq slot_done_alone
    lda.w #0
    jsr set_ctx
slot_done_alone:
    ldx.b RUN_INDEX
    inx
    inx
    rtl
endif

if !OWN_SCRIPTS || !PARTNER || !LOOT || !TWO_BOYS || !P2_STEP_ON || !SECOND_BOY_CASTS || !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !SECOND_BOY_RING || !OWN_WEAPON
if !LOOT_HANDOVER
; A = the looter: the character a loot script means (`actor`: who opened it), unless player 1's AI button handed player 1's
; to the AI before the script asked "is it the Boy?": then the other one, as the game's own Select makes it in that window
; (its active is the new leader). Under the game's loot rule that is the Dog's empty pickup: the item staged, the container
; shut, so the game's glitches keep working. Only one frame can do it: player 1 cannot open a container while the AI has
; his character, and from the frame after the button the loot script holds it (CHAR_NOT_FREE), which ai_buttons refuses.
; Keeps X and Y; any DB; ends on A's flags.
loot_actor:
    jsr actor
if !FIRST_IS_DOG
    cmp.w #DOG
else
    cmp.w #BOY
endif
    bne loot_actor_done     ; player 2's opened it: Field.ai1 is not about it
    lda.l WRAM+Field.ai1
    beq loot_actor_own
if !FIRST_IS_DOG
    lda.w #BOY              ; handed to the AI meanwhile: the other one loots
else
    lda.w #DOG              ; handed to the AI meanwhile: the other one loots
endif
    rts
loot_actor_own:
if !FIRST_IS_DOG
    lda.w #DOG
else
    lda.w #BOY
endif
    rts
loot_actor_done:
    and.w #ALL_BITS         ; A's flags (A may be 0: the leader word)
    rts
else
loot_actor:             ; without LOOT_HANDOVER the looter is who opened it: actor
endif
; A = the character that acts: the one a script means by "active". Keeps X and Y.
; Long reads: the operand hooks run with any data bank.
actor:
    lda.l WRAM+Two.p2
    beq actor_leader
    lda.l WRAM+Two.ctx
    beq actor_leader
    cmp.w #PLAYER_2
    beq actor_two
    lda.l WRAM+Two.p2
    eor.w #OTHER
    rts
actor_two:
    lda.l WRAM+Two.p2
    rts
actor_leader:
    lda.l WRAM+LEADER
    rts
endif


if !OWN_SCRIPTS
; Everscript's `active`, as the scripts see it: while both characters are in, player 1's, and player 2's
; is `inactive`, whoever started the script; player 2's only when a scene left player 1's out (PARTY_UNAVAILABLE). One
; exception keeps the game's scenes whole: a character a scene put in control (opcode $98, Two.scene_lead) is `active` while
; it leads, so the scene's closing `player_control(inactive())` gives control back. Alone: the leader, as in the game.
; The loot scripts (sniff spots, gourds, chests) are the other exception: they ask who opened them (`loot_actor`), so the Dog's
; player still sniffs and the loot rule still holds. Who acts for the pads and the partner rules is `actor` too.
; A = the character, Z set if 0 (operand_inactive branches on it: each exit ends on a load of A); keeps X and Y; any DB.
script_active:
    jsr in_loot_script
    bcc script_active_rule
    jmp loot_actor
script_active_rule:
    lda.l WRAM+Two.p2
    beq script_active_leader
    phx
    ldx.b SCRIPT_SLOT
    lda.l WRAM+SLOT_CTX+2,x ; a talk, sign or pot: the character that pressed B, even if Select handed it to the AI since
    plx
    cmp.w #0
    beq script_active_unstamped
    ; B started it: its presser, unless player 1's Select handed that character to the AI before the script asked (the one
    ; frame it can: from the next the script holds him), then the other, as the game's own Select makes it (like loot_actor).
if !FIRST_IS_DOG
    cmp.w #DOG
else
    cmp.w #BOY
endif
    bne script_active_done  ; player 2's character: handing it over leaves Two.p2 0, the leader answers above
    pha
    lda.l WRAM+Field.ai1
    beq script_active_own
    pla
    eor.w #OTHER            ; handed over meanwhile: the other character
    rts
script_active_own:
    pla
    rts
script_active_unstamped:
    lda.l WRAM+SELECT_SCRIPT
    bmi script_active_scene ; the usual: no script on Select
    jmp actor               ; the pyramid, where the two go apart (room_select): a door moves who walked into it, not player 1's
script_active_scene:
    lda.l WRAM+Two.scene_lead
    beq script_active_p1
    cmp.l WRAM+LEADER
    beq script_active_leader
    lda.w #0            ; it no longer leads: the scene's choice is over
    sta.l WRAM+Two.scene_lead
script_active_p1:
    lda.l WRAM+PARTY_UNAVAILABLE
if !FIRST_IS_DOG
    and.w #DOG_UNAVAILABLE
    bne script_active_p2
    lda.w #DOG
else
    and.w #BOY_UNAVAILABLE
    bne script_active_p2
    lda.w #BOY
endif
    rts
script_active_p2:
    lda.l WRAM+Two.p2
    rts
script_active_leader:
    lda.l WRAM+LEADER
script_active_done:
    rts

; The script operands `active`, `inactive` and `camera_on_dog`.
operand_active:
if !LOOT
    jsr loot_test       ; the three loot checks answer by the loot rule
    bcs operand_active_set
    jsr script_active
operand_active_set:
else
    jsr script_active
endif
    sta.b ARG
    rtl
operand_inactive:
    jsr script_active
    beq operand_inactive_set
    eor.w #OTHER
operand_inactive_set:
    sta.b ARG
    rtl
operand_on_dog:         ; Z set: `active` is the Dog
    jsr script_active
    cmp.l WRAM+DOG_PTR
    rtl
endif

if !LOOT
; Carry set when the script is at the "is it the Boy?" of one of the three loot scripts; then A is
; the Boy for whoever may loot and the Dog for whoever may not.
loot_test:
    lda.b SCRIPT_PC+2
    and.w #$00FF
    cmp.w #LOOT_SCRIPTS>>16
    bne loot_elsewhere
    lda.b SCRIPT_PC
    cmp.w #LOOT_ASKS_BOY_1&$FFFF
    beq loot_here
    cmp.w #LOOT_ASKS_BOY_2&$FFFF
    beq loot_here
    cmp.w #LOOT_ASKS_BOY_3&$FFFF
    beq loot_here
loot_elsewhere:
    clc
    rts
loot_here:
    jsr loot_actor
    jsr index_of
    lda.l LOOT_RULE,x
    sec
    rts
endif

if !PARTNER || !LOOT
; X = a rule table's row (RULE_ROW a player) and word (2 for the Dog) of who acts.
actor_index:
    jsr actor
index_of:               ; ... of the character A
    pha
    ldx.w #0
    cmp.l WRAM+Two.p2
    bne actor_index_one
    ldx.w #RULE_ROW
actor_index_one:
    pla
    cmp.w #DOG
    bne actor_index_done
    inx
    inx
actor_index_done:
    rts
endif

if !TWO_BOYS
; `boy` in "animate boy, loot": the looter, when it has the Boy's pictures. Replaces `lda $0F3E : sta $02`.
operand_boy:
    jsr in_loot_script
    bcc operand_the_boy
    lda.b SCRIPT_PC
    cmp.w #LOOT_ANIMATES_BOY&$FFFF
    bne operand_the_boy
    jsr loot_actor
    bra operand_boy_set
operand_the_boy:
    lda.l WRAM+BOY_PTR
operand_boy_set:
    sta.b ARG
    rtl
endif

if !SECOND_BOY_WEAPON || !SECOND_BOY_CASTS || !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !SECOND_BOY_RING || !SECOND_BOY_SCREENS
; ---------------------------------------------------------------- the second boy
; Two boys: the second one lives in the Dog's records with the Boy's pictures (DOG_BODY). He holds the Boy's weapon,
; and a formula is cast by the boy whose player chooses it.

assert (BOY_PICTURES>>16)+1 == BOY_PICTURES_END>>16, "dog_looks_like_boy tests two banks"
; Carry set: the Dog's place shows one of the Boy's pictures (BOY_PICTURES..BOY_PICTURES_END), so it is the second boy.
; Any DB; A is free.
dog_looks_like_boy:
    lda.l WRAM+Dog.picture+2 ; its bank
    and.w #$00FF
    cmp.w #BOY_PICTURES>>16
    beq looks_first_bank
    cmp.w #BOY_PICTURES_END>>16
    bne looks_not
    lda.l WRAM+Dog.picture
    cmp.w #BOY_PICTURES_END&$FFFF
    bcs looks_not
    sec                 ; below the end: one of his
    rts
looks_first_bank:
    lda.l WRAM+Dog.picture
    cmp.w #BOY_PICTURES&$FFFF ; carry set: at or past the start
    rts
looks_not:
    clc
    rts
endif

if !SECOND_BOY_CASTS || !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !SECOND_BOY_RING || !OWN_WEAPON || !SECOND_BOY_SCREENS
; Carry set: a player acts (Two.ctx) and plays the second boy (`actor`). Any DB; A is free.
second_boy_acts:
    lda.l WRAM+Two.p2
    beq steers_not          ; player 2 out: the game's one player, whoever leads
    lda.l WRAM+Two.ctx
    beq steers_not          ; nobody in particular (a room's enter script)
    jsr actor
    cmp.w #DOG
    bne steers_not
    jmp dog_looks_like_boy  ; a real Dog has no formulas and no bag

; Carry set: as second_boy_acts, and he is free (no script holds him, CHAR_NOT_FREE) and in (no scene left him out,
; DOG_UNAVAILABLE). Otherwise the first boy's ring and casts stand, as in the game. Any DB; A is free.
second_boy_steers:
    jsr second_boy_acts
    bcc steers_done
    lda.l WRAM+Dog.flags
    and.w #CHAR_NOT_FREE
    bne steers_not
    lda.l WRAM+PARTY_UNAVAILABLE
    and.w #DOG_UNAVAILABLE
    bne steers_not
    sec
    rts
steers_not:
    clc
steers_done:
    rts
endif

if !SECOND_BOY_WEAPON
; He carries the Boy's weapon: the animations of the weapon in hand (boy_load_weapon, or the unarmed ones) go from the
; Boy's stats record into the Dog's, where dog_load_form put the act's form. With SECOND_BOY_COLORS the colours too
; (the weapon's palette, or a script's), loaded when they change. Only while the Dog's place shows one of the Boy's
; pictures: a real Dog (an act left as a creature, or DOG_BODY off) keeps its own. Also while the AI plays him (field_pads
; runs with one pad too). Every field frame. DB=7E; A and X are free.
second_boy_arms:
    jsr dog_looks_like_boy
    bcc arms_done
if !OWN_WEAPON
    lda.w PACIFIED
    bne arms_from_first     ; a town: unarmed, as the first boy is there
    jsr second_weapon_found ; a weapon of his own: its record's animations, not the first boy's
    bne arms_own
arms_from_first:
endif
    ldx.w #DogStats.anims_end-DogStats.anims-2
arms_copy:
    lda.w BoyStats.anims,x
    sta.w DogStats.anims,x
    dex
    dex
    bpl arms_copy
    lda.w BoyStats.dodge
    sta.w DogStats.dodge
if !SECOND_BOY_COLORS
    lda.w BoyStats.palette
arms_palette:           ; A = the palette he wears
    cmp.w DogStats.palette
    beq arms_done
    sta.w DogStats.palette
    ldx.w #SPRITE_SLOT_DOG
    sta.w SPRITE_PALETTES,x
    jsl load_sprite_palette ; A = the palette, X = the slot's offset in SPRITE_PALETTES
endif
arms_done:
    rts
if !OWN_WEAPON
; A = his own weapon: what boy_load_weapon writes into the Boy's stats record from the weapon's, written into the Dog's.
arms_own:
    tax
    lda.l weapon_entries,x  ; its record, in WEAPON_RECORDS' bank
    tax
    %weapon_look(DogStats)
if !SECOND_BOY_COLORS
    lda.w SCRIPT_PALETTE    ; as boy_load_weapon: a script's palette (a dark room) wins, else the weapon's
    beq arms_own_palette
    clc
    adc.w #PALETTE_BOY_WEAPONS
    bra arms_palette
arms_own_palette:
    lda.l WEAPON_RECORDS+WeaponRecord.palette,x
    bra arms_palette
else
    rts
endif
endif

; His strikes hit with the weapon in his hand. Every attack takes its power from the attacker's stats record (+$19, the
; attack) in scale_damage_by_stamina, before the charge scales it. The Boy's attack holds his weapon's power
; (character_defense_and_buff_rebuild adds WeaponRecord.attack, a quarter of it again for school 0: $8F:8485-$8F:84B4); the
; Dog's has no weapon in it (companion_stats_scaling_and_form_rebuild). So for the Dog's character while his place shows the
; second boy, the weapon he holds (second_boy_arms gives him its look) is added here, as the Boy's is there. Nothing is
; stored, so the Dog's own attack, its level and the Atlas stay the game's; a sum past $FFFF stays $FFFF. Not with the
; Bazooka: its power is the Boy's own word (BAZOOKA_BASE_ATTACK_POWER), and the second boy never fires its shots.
; Replaces `lda.w Character.stats,x : tax : lda.l StatsBank.attack,x` at $8F:C03E. X = the attacker's
; character record, Y kept, DB the game's (the record is read as the game reads it); A = the power; X is free (the game's
; plx follows).
weapon_power:
    lda.w Character.stats,x
    cpx.w #DOG
    bne power_game
    pha
    jsr dog_looks_like_boy
    bcc power_game_pull
if !OWN_WEAPON
    jsr second_weapon_found ; his own weapon, 0 while he mirrors the first boy's
    bne power_weapon
endif
    lda.l WRAM+WEAPON
    beq power_game_pull     ; unarmed: the Dog's own strike
power_weapon:
    cmp.w #WEAPON_BAZOOKA
    beq power_game_pull
    phy
    tay                     ; Y = 2·weapon
    tax
    lda.l weapon_entries,x  ; its record, in WEAPON_RECORDS' bank
    tax
    lda.l WEAPON_RECORDS+WeaponRecord.attack,x
    tyx
    pha
    lda.l WEAPON_SCHOOL,x
    bne power_add           ; school 0 (the swords, the bone): a quarter more, as the Boy's
    lda 1,s
    lsr a
    lsr a
    clc
    adc 1,s
    sta 1,s
power_add:
    pla                     ; the weapon's power
    ply
    plx                     ; the Dog's stats record
    clc
    adc.l StatsBank.attack,x
    bcc power_done
    lda.w #$FFFF            ; the Atlas glitch's attack plus a weapon: the most, not a wrap to a weak hit
power_done:
    rtl
power_game_pull:
    pla
power_game:
    tax
    lda.l StatsBank.attack,x
    rtl
endif

if !OWN_WEAPON
; Each boy holds his own weapon: the game's WEAPON stays the first boy's, Second.weapon is the second boy's. The weapons
; are shared (WEAPONS_OWNED), but one boy cannot take the weapon the other holds; only the bone, the first one found, may
; be in both hands. His strikes add his weapon's power to the Dog's attack (weapon_power); the charge stays DOG_ATTACK_LEVEL's.
; The Bazooka stays the first boy's: its shots are the Boy's code. Second.weapon is saved beside the save slot (save_second, second_load).
; His reach stays the form's (%weapon_look copies the look, not the record's range). While a script holds the second boy
; (CHAR_NOT_FREE), a weapons ring his player opens is the first boy's, as in the game: its choice is the first boy's weapon.

; A = the second boy's weapon (2·weapon), 0 when he has none of his own and mirrors the first boy (SECOND_BOY_WEAPON):
; no second boy, nobody joined (one pad: the game plays as with one player), the first boy unarmed (Act 0, a place that takes the weapon away), or no bone found yet. None chosen,
; or the game itself handed the first boy his (a room's WEAPON_REQUEST): the bone. Any DB; keeps X and Y; ends on A's flags.
second_weapon:
    jsr dog_looks_like_boy
    bcc held_none
second_weapon_found:    ; ... once the Dog's place is known to show the Boy (second_boy_arms)
    lda.l WRAM+WEAPON
    beq held_none
    lda.l WRAM+Two.p2       ; nobody joined: his weapon is the first boy's, no second face on the ring
    ora.l WRAM+Two.p2_ai
    beq held_none
    lda.l WRAM+Second.weapon
    beq held_bone
    cmp.l WRAM+WEAPON
    bne held_done
    cmp.w #WEAPON_BONE
    beq held_done
held_bone:
    phx
    %weapon_owned(WEAPON_BONE)
    plx
    and.w #ALL_BITS
    beq held_none
    lda.w #WEAPON_BONE
held_done:
    and.w #ALL_BITS
    rts
held_none:
    lda.w #0
    rts

; A = the weapon in hand of the boy whose player steers the ring (second_boy_steers). Any DB; keeps X and Y.
ring_held:
    jsr second_boy_steers   ; carry set: the Dog's place shows the second boy (dog_looks_like_boy)
    bcc held_first
    jsr second_weapon_found
    bne held_his
held_first:
    lda.l WRAM+WEAPON
held_his:
    rts

; Replaces `ldx.w WEAPON : cpx.b RING_WEAPON` in calc_equipped_armor_defense ($8E:9A13; despite its name it builds the weapons ring)
; and puts its cursor on the weapon in hand: on the steering boy's. Its flags go to the game's `bne`. Any DB; keeps Y.
ring_held_cmp:
    jsr ring_held
    tax
    cpx.b RING_WEAPON
    rtl

; Replaces `ldx.w WEAPON : lda.l weapon_entries,x` in ring_weapons_loop ($8E:A49A): the attack shown beside the chosen
; weapon's ("held ^ chosen") is the steering boy's weapon's. The game's `tax` follows. Any DB; keeps Y.
ring_held_entry:
    jsr ring_held
    tax
    lda.l weapon_entries,x
    rtl

; The weapon skill screen (ring_option_weapon_skill) picks its page, cursor and picture by WEAPON in a dozen places: while it is
; open WEAPON is the weapon of the boy whose player opened the ring. Nothing else runs meanwhile, the screen's loops only
; draw and read the pad. Any DB.
skill_open:                 ; replaces its call of ring_menu_character_stats_card_render ($8E:93C9)
    lda.l WRAM+WEAPON
    sta.l WRAM+Second.first_weapon
    jsr ring_held
    sta.l WRAM+WEAPON
    jml ring_menu_character_stats_card_render
skill_close:                ; replaces the first call of ring_option_weapon_skill_close ($8E:941C)
    lda.l WRAM+Second.first_weapon
    sta.l WRAM+WEAPON
    jml menu_open_delay_frames_and_input_flush

; Replaces `ldx.w WEAPON : cpx.b RING_WEAPON : beq <face> : jmp <next>` in ring_draw_items ($8E:B476): the small
; Boy's face goes on the first boy's weapon and on the second boy's, so two faces (one when both hold the bone). Zero
; flag set: draw it (the hook's `beq`). Any DB; keeps X and Y.
ring_face:
    lda.l WRAM+WEAPON
    cmp.b RING_WEAPON
    beq face_done
    jsr second_weapon
    beq face_not        ; none of his own: he holds the first boy's
    cmp.b RING_WEAPON
face_done:
    rtl
face_not:
    lda.w #1            ; zero flag clear: no face
    rtl

; Replaces `cmp.w #WEAPON_BAZOOKA : bne <equip>` in the weapons ring's choice (ring_weapons_choose,
; $8E:91D0; A = the chosen weapon, X its ring item): the other boy's weapon, unless it is the bone, closes the ring with
; nothing changed, as choosing the weapon in hand does (owner, 2026-12-21); the second boy's player chooses Second.weapon and the
; ring closes; the first boy's choice goes on as in the game (WEAPON_REQUEST, or the Bazooka's ammunition ring). The second
; boy's Bazooka is refused and the ring stays open. Any DB; entered by jml, left by jml into the routine.
ring_pick:
    phx
    pha
    jsr second_boy_steers   ; keeps X
    bcs pick_second
    jsr second_weapon       ; the other boy's
    jsr pick_taken
    bcs pick_kept
    pla
    plx
    cmp.w #WEAPON_BAZOOKA
    bne pick_first
    jml ring_weapons_choose+$29 ; $8E:91D5: the Bazooka's ammunition ring
pick_first:
    jml ring_weapons_choose+$3C ; $8E:91E8: WEAPON_REQUEST, the ring closes and the game equips him
pick_second:
    lda $01,s               ; the chosen weapon (pha above)
    cmp.w #WEAPON_BAZOOKA
    beq pick_refused        ; its shots are the Boy's code
    lda.l WRAM+WEAPON
    jsr pick_taken
    bcs pick_kept
    pla
    sta.l WRAM+Second.weapon ; second_boy_arms gives him its look on the next field frame
    plx
    jml ring_close          ; the ring closes, as after the game's choice
pick_kept:                  ; the other boy's: each keeps his weapon, the ring closes
    pla
    plx
    jml ring_close
pick_refused:
    lda.w #RING_PICKED_NONE ; nothing chosen, as before the first B: the next Y closes the ring
    sta.l WRAM+RING_PICKED
    pla
    plx
    clc                     ; carry clear: the ring goes on (jmp ring_weapons_loop, a path vanilla never takes; measured: a pick after it works)
    jml ring_weapons_choose+$3B ; $8E:91E7: its rts

; Carry set: A, the other boy's weapon, is the one chosen and not the bone. The chosen weapon is ring_pick's pha, at
; $03,s here (above it this call's return address).
pick_taken:
    cmp $03,s               ; the chosen weapon
    bne taken_not
    cmp.w #WEAPON_BONE
    beq taken_not
    sec
    rts
taken_not:
    clc
    rts
endif

if !SECOND_BOY_RING
; Both boys open the Boy's ring (RING_CALLER is the Boy), and the game draws it around RING_CALLER and keeps him in frame.
; The ring and the camera's second character go to the boy whose player steers it (second_boy_steers: the same test as his
; casts). RING_CALLER stays the Boy, so the ring's flow, its remembered place (the record's +$90) and what it does stay the Boy's.
; The game's own lines place it; only the two reads of the place change. DB is the ring's ($8E): low WRAM through its mirror.
; Replaces `lda.l Character.x,x` ($8E:A0EA, X = RING_CALLER): the steering boy's x, and he is CAMERA_SECOND (the game
; stored RING_CALLER there just before; it clears it when the ring closes).
ring_x:
    phx
    jsr ring_anchor
    sta.w CAMERA_SECOND
    tax
    lda.l WRAM+Character.x,x
    plx
    rtl

; Replaces `lda.l Character.y,x` ($8E:A0F5): the same boy's y; the game raises it by RING_ORIGIN_RAISE into RING_ORIGIN_Y.
ring_y:
    phx
    jsr ring_anchor
    tax
    lda.l WRAM+Character.y,x
    plx
    rtl

; A = the character an opening ring goes around: the second boy for his player's Boy ring, else RING_CALLER (X). Keeps X.
ring_anchor:
    cpx.w #BOY
    bne ring_anchor_caller
    jsr second_boy_steers   ; keeps X
    bcc ring_anchor_caller
    lda.w #DOG
    rts
ring_anchor_caller:
    txa
    rts
endif

if !SECOND_BOY_SCREENS
; ---------------------------------------------------------------- the second boy on the menu screens
; The game has a stats page for the Boy and another for the Dog, each reading its character's words at fixed addresses. The
; second boy gets the Boy's page: while it is up his records stand in the Boy's places (page_swap). Nothing else runs then: the
; page's loop only draws, waits for the frame and reads the pad. A real Dog or a creature in the Dog's place keeps the Dog's page.
; Every hook here runs with A/X/Y 16 bits and any DB.

; Replaces the call of the Boy's formatter in status_menu_open_boy_entry ($8E:92E0), reached from the Boy's ring, which both boys
; open: the page of the boy whose player opened it.
stats_page_open:
    jsr second_boy_acts
    bcs page_second
    jml status_menu_boy_stats_screen_formatter

; Replaces the first `lda.w #0 : sta.w $04A3` of the Dog's formatter ($8D:A9A0): reached from the Dog's ring and by R from the
; Boy's page. With a second boy R changes between the boys, and his page tells which one is up.
stats_page_other:
    jsr dog_looks_like_boy
    bcs page_other
    lda.w #0
    sta.w PAGE_TITLE+Window.left
    jml status_menu_dog_stats_screen_formatter+6
page_other:
    lda.l WRAM+SecondPage.open
    beq page_second
    jsr page_close          ; R on his page: back to the first boy's
    lda.w #BOY
    bra page_draw
page_second:
    %push_db(DB_WRAM)
    jsr page_open
    plb
    lda.w #DOG
page_draw:
    sta.b ENTITY            ; whose HP and experience it prints; the rest is read at the Boy's places
    jml status_menu_boy_stats_screen_formatter

; Replaces the start of the Dog's page loop ($8D:AFDA): with a second boy it is always the Boy's page.
stats_page_loop:
    jsr dog_looks_like_boy
    bcc loop_dog
    jml stats_page_boy_loop
loop_dog:
    lda.w #$AAAB            ; the game's own two lines: a picture's block, and where it goes
    ldx.w #$000A
    jml stats_page_dog_loop+6

; Replaces `bit.w #PAD_Y|PAD_START : bne <leave>` at the end of the Boy's page loop ($8D:A997): leaving puts the records back.
stats_page_leave:
    bit.w #PAD_Y|PAD_START
    bne page_leaves
    jml stats_page_boy_loop+$175 ; $8D:A86B: the next frame
page_leaves:
    lda.l WRAM+SecondPage.open
    beq page_left
    jsr page_close
page_left:
    rtl

; His records, his weapon and what he has of his own go where the Boy's page reads. DB=7E.
page_open:
    ldx.w #DOG
    jsl weapon_power        ; his attack with his weapon
    pha
    lda.w WEAPON
    sta.w SecondPage.weapon
if !OWN_WEAPON
    jsr second_weapon
    beq page_weapon_same    ; none of his own: he holds the first boy's
    sta.w WEAPON
page_weapon_same:
endif
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    lda.w Second.in
    sta.w SecondPage.was_in
    lda.w #1
    jsr second_put
endif
    jsr page_swap
    lda.w BoyStats.attack
    sta.w SecondPage.attack
    pla
    sta.w BoyStats.attack
    inc.w SecondPage.open
    rts

; ... and back.
page_close:
    %push_db(DB_WRAM)
    stz.w SecondPage.open
    lda.w SecondPage.attack
    sta.w BoyStats.attack
    lda.w SecondPage.weapon
    sta.w WEAPON
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    lda.w SecondPage.was_in
    jsr second_put
endif
    jsr page_swap
    plb
    rts

; What the Boy's page reads of the two boys changes places: stats, name, the experience the next level needs, and each
; record's pointer to its stats (the page follows it for the most HP and the experience). DB=7E.
page_swap:
    %swap_words(BOY_STATS, DOG_STATS, STATS_SIZE, page_swap_stats)
    %swap_words(BOY_NAME, DOG_NAME, NAME_SIZE, page_swap_names)
    %swap_words(Boy.xp_required, Dog.xp_required, 4, page_swap_xp)
    %swap_words(Boy.stats, Dog.stats, 2, page_swap_pointers)
    rts

; The Action screen (two rows: how the AI plays the Boy and the Dog) draws the Dog's row with a boy's pictures. His marker is
; the picture his form names (DOG_MARKER, the Boy's in a form with the Boy's body); the Boy's stands lower than the Dog's.
; Replaces `lda.w DOG_MARKER : sta.b LONG_PTR` in action_screen_markers_draw ($8D:883E).
action_marker:
    jsr dog_looks_like_boy
    bcc marker_dog
    lda.w #MARKER_BOTTOM_Y
    sta.b SPRITE_Y
marker_dog:
    lda.w DOG_MARKER
    sta.b LONG_PTR
    rtl

; The words under his row: DEFENSIVE and AGGRESSIVE instead of SEARCH and FIGHT. Replaces the first two instructions of each
; word's draw in action_screen_labels_draw ($8D:8931, $8D:894E); the game's own lines place and draw it.
action_word_left:
    jsr dog_looks_like_boy
    lda.w #SPRITE_DEFENSIVE&$FFFF
    bcs word_left
    lda.w #SPRITE_SEARCH&$FFFF
word_left:
    sta.b LONG_PTR
    rtl
action_word_right:          ; ... and its x, further left for the longer word ($8D:895D)
    jsr dog_looks_like_boy
    lda.w #SPRITE_AGGRESSIVE&$FFFF
    bcs word_left
    lda.w #SPRITE_FIGHT&$FFFF
    bra word_left
action_word_x:
    jsr dog_looks_like_boy
    lda.w #AGGRESSIVE_X
    bcs word_x
    lda.w #FIGHT_X
word_x:
    sta.b SPRITE_X
    rtl

; Replaces `lda.w RING_CALLER : cmp.w #DOG` in action_screen_loop ($8D:8664): the cursor starts on the row of the boy whose
; player opened the screen, as it starts on the Dog's from the Dog's ring.
action_row:
    jsr second_boy_acts
    lda.w #DOG
    bcs row_known
    lda.l WRAM+RING_CALLER
row_known:
    cmp.w #DOG
    rtl
endif

if !SECOND_BOY_CASTS
; Replaces `lda.l RingItem.index,x : tax` before the alchemy ring's `jsr (ALCHEMY_RING_ACTIONS,x)` (the formulas' cast
; routines, a table at $8E:A777): each takes its caster from RING_CALLER, the character whose ring is open. The Boy's
; ring is open for both boys, so the caster becomes the boy of the player who steers it (`actor`, by Two.ctx);
; second_boy_kept puts the old one back when the routine returns to the ring (no cast). A cast leaves the ring by its
; own way out (ring_close) and keeps the caster, as the game keeps the last one. Any DB; returns A = X = the formula's action.
second_boy_casts:
    lda.l WRAM+RING_CALLER
    sta.l WRAM+Two.caster_was
    cmp.w #BOY
    bne casts_kept      ; the Dog's own ring: no formulas
    jsr second_boy_steers
    bcc casts_kept
    lda.w #DOG
    sta.l WRAM+RING_CALLER
casts_kept:
    lda.l RingItem.index,x
    tax
    rtl

; Replaces `bcs ring_alchemy_loop+$A7 : jmp ring_alchemy_loop+$01` right after that call ($8E:A76E): its rts leaves the
; ring (carry set), the loop goes on (carry clear), with its own caster again. The ring reads the routine's A and carry,
; so both are kept, in whatever width it returned.
second_boy_kept:
    php
    rep #$20
    pha
    lda.l WRAM+Two.caster_was
    sta.l WRAM+RING_CALLER
    pla
    plp
    bcs kept_leaves
    jml ring_alchemy_loop+$01
kept_leaves:
    jml ring_alchemy_loop+$A7
endif

if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
; Each boy has his own of what the setup names: the alchemy ring (which formulas sit on its nine slots, ALCHEMY_RING;
; the formulas both know, ALCHEMY_KNOWN, and their levels stay shared), the ingredients, the consumables. The game's
; places hold the second boy's while his player has a ring open and during every turn of a script his player started
; (a chest, a gourd, a shop, an alchemist): what such a script gives, sells or spends is his. Otherwise, and always while
; the game saves (save_first), they hold the first boy's, so the slot keeps the first boy's (the second boy's go into its SecondSave
; block, save_second, and come back with a load, second_load). Money, weapons, armour, charms and key items stay shared.
; A formula sits on one boy's ring only: the alchemist's menu refuses one the other boy has on his (alchemy_put).

; The game's places get the second boy's things (A not 0) or the first boy's (A 0). DB=7E; A and X are free.
second_put_carry:       ; ... the second boy's if carry is set
    lda.w #0
    rol a
second_put:
    eor.w Second.in
    beq second_put_done     ; already so
    lda.w Second.set
    bne second_swap
    ; His first use of this game: Second gets the first boy's things; the game's places become his: an empty ring and an
    ; empty bag. Nothing is duplicated: a formula sits on one boy's ring only (alchemy_put).
    inc.w Second.set
    sep #$20
if !OWN_ALCHEMY_RING
    ldx.w #ALCHEMY_RING_SLOTS-1
second_ring_copy:
    lda.w ALCHEMY_RING,x
    sta.w Second.ring,x
    lda.b #RING_SLOT_EMPTY
    sta.w ALCHEMY_RING,x
    dex
    bpl second_ring_copy
endif
if !OWN_INGREDIENTS || !OWN_CONSUMABLES
    ldx.w #BAG_TO-BAG_FROM-1
second_bag_take:
    lda.w BAG_FROM,x
    sta.w Second.bag+BAG_FROM-INGREDIENTS,x
    stz.w BAG_FROM,x
    dex
    bpl second_bag_take
endif
    rep #$20
    inc.w Second.in
    rts
second_swap:            ; the game's places and Second change places
    lda.w Second.in
    eor.w #1
    sta.w Second.in
if !OWN_ALCHEMY_RING
    ldx.w #ALCHEMY_RING_SLOTS-1
    sep #$20
second_ring_byte:
    lda.w ALCHEMY_RING,x
    xba
    lda.w Second.ring,x
    sta.w ALCHEMY_RING,x
    xba
    sta.w Second.ring,x
    dex
    bpl second_ring_byte
    rep #$20
endif
if !OWN_INGREDIENTS || !OWN_CONSUMABLES
    ldx.w #BAG_TO-BAG_FROM-1
    sep #$20
second_bag_byte:
    lda.w BAG_FROM,x
    xba
    lda.w Second.bag+BAG_FROM-INGREDIENTS,x
    sta.w BAG_FROM,x
    xba
    sta.w Second.bag+BAG_FROM-INGREDIENTS,x
    dex
    bpl second_bag_byte
    rep #$20
endif
second_put_done:
    rts
; A room loaded during one of his scripts' turns may drop that script before slot_done: his things stay in until the next
; script turn (slot_done puts the first boy's back after every turn), ring (second_ring_in decides afresh) or save
; (save_first); nothing else reads them in between.

; As a ring opens: its steering boy's things (second_boy_steers, the same test as his casts with SECOND_BOY_CASTS, so ring
; and caster agree); second_ring_out puts back what was there (a shop's ring opens during its script's turn). DB=7E; A, X free.
; The things stay whose they were at the open: X handing an open ring to the other player (PARTNER_STEERS) keeps them. Two
; boys' rules never do that (X does nothing inside their rings, RING_FIELD_ONLY); a table changed to PARTNER_STEERS would.
second_ring_in:
    lda.w Second.in
    sta.w Second.was_ring
    jsr second_boy_steers
    jmp second_put_carry
second_ring_out:
    lda.w Second.was_ring
    jmp second_put

if !OWN_ALCHEMY_RING
; Replaces `jsl alchemy_ring_put` (which puts formula X into the first empty slot of ALCHEMY_RING;
; carry set: the ring is full) in the alchemist's menu (alchemy_menu_selection_loop, $8D:BCAD, opcode $63): a formula on
; the other boy's ring is refused the same way, so the menu goes on and nothing changes. The menu runs inside its script's
; turn, so ALCHEMY_RING is the ring of the boy whose player started it, Second.ring the other's. DB is the menu's; keeps X, Y.
alchemy_put:
    lda.l WRAM+Second.set
    beq put_game            ; no ring of the second boy's yet (his first one starts empty)
    phx
    txa
    sep #$20
    ldx.w #ALCHEMY_RING_SLOTS-1
put_other:
    cmp.l WRAM+Second.ring,x
    beq put_taken
    dex
    bpl put_other
    rep #$20
    plx
put_game:
    jml alchemy_ring_put
put_taken:
    rep #$20
    plx
    sec                     ; as a full ring
    rtl
endif

endif

if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !OWN_WEAPON
; Replaces `jsl save_menu_slot_picker_loop` in the save script's opcode ($8C, $8C:E3CB). The picker writes the game's places
; into the save slot the player picks, so they hold the first boy's things while it runs, whoever started the script; his
; own come back after it. The second boy's go into the slot's SecondSave block. The picker leaves its slot in ACTIVE_SAVE_SLOT
; but tells no one whether it wrote it (the player may leave), so each slot's checksum word is noted before; if the picked
; slot's changed, it was written. (A save whose checksum comes out as the slot's old one is missed: 1 in 65,536, and the
; play time is part of it.) Part of the Own switches, no switch of its own. Any widths and DB; keeps A, X, Y, DB and the flags.
save_first:
    %call_keeping_regs(save_in)
    jsl save_menu_slot_picker_loop
    %call_keeping_regs(save_second)
    rtl
save_in:
    ldx.w #6
save_note:
    jsr slot_sum
    sta.w Second.sums,x
    dex
    dex
    bpl save_note
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    lda.w Second.in
    sta.w Second.was_menu
    lda.w #0
    jmp second_put
else
    rts
endif
save_second:              ; also keeps Y (the blocks' loops use it)
    phy
    lda.w Second.set
    ora.w Second.weapon
    beq save_nothing        ; nothing of his yet (one player, or he never chose): the game's slot alone
    ldx.w ACTIVE_SAVE_SLOT
    jsr slot_sum
    cmp.w Second.sums,x
    beq save_nothing        ; the picked slot was not written
    jsr second_block_write
save_nothing:
    ply
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES
    lda.w Second.was_menu
    jmp second_put
else
    rts
endif

; A = the checksum word of save slot X (slot·2) as it is in battery RAM. Keeps X. DB=7E.
slot_sum:
    phx
    lda.l SAVE_SLOT_BASES,x
    tax
    lda.l SRAM,x
    plx
    rts

; Writes the second boy's things into the SecondSave block of slot X (slot·2), whose checksum word is A. Keeps X. DB=7E.
; Called after the picker, before his things go back into the game's places: Second holds his own then.
second_block_write:
    phx
    pha
    jsr block_offset
    tax
    pla
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.slot_sum,x
    lda.w #SECOND_SAVE_MAGIC
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.magic,x
    lda.w Second.weapon
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.weapon,x
    phx
    ldy.w #0
    sep #$20
block_write_byte:
    lda.w Second.ring,y
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.things,x
    inx
    iny
    cpy.w #SECOND_THINGS
    bne block_write_byte
    rep #$20
    plx
    jsr second_block_sum
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.sum,x
    plx
    rts

; A = the offset of the SecondSave block of slot X (slot·2): slot·2·32 = slot·SECOND_SAVE_BLOCK. Keeps X.
block_offset:
    txa
    asl a
    asl a
    asl a
    asl a
    asl a
    rts

; A = SECOND_SAVE_MAGIC plus every byte of the block at offset X from .weapon to its end. Keeps X.
second_block_sum:
    phx
    lda.w #SECOND_SAVE_MAGIC
    pha
    ldy.w #SecondSave.end-SecondSave.weapon
block_sum_byte:
    lda.l SRAM+SECOND_SAVE_SRAM+SecondSave.weapon,x
    and.w #$00FF
    clc
    adc 1,s
    sta 1,s
    inx
    dey
    bne block_sum_byte
    pla
    plx
    rts

; Replaces `jsl save_slot_load` in the load path ($8D:B4DD): the save chosen is loaded, then the second boy's things come
; from its SecondSave block, if the block belongs to that save (magic, the slot's checksum word, its own sum). The session
; start, which runs next (gameplay_session_subsystems_init from $80:8C74), keeps them (Second.loaded). Any widths and DB;
; keeps A, X, Y, DB and the flags on both sides.
second_load:
    jsl save_slot_load
    %call_keeping_regs(second_restore)
    rtl
second_restore:         ; also keeps Y
    phy
    stz.w Second.loaded
    ldx.w ACTIVE_SAVE_SLOT
    jsr slot_sum
    pha
    jsr block_offset
    tax
    pla
    cmp.l SRAM+SECOND_SAVE_SRAM+SecondSave.slot_sum,x
    bne restore_none        ; saved without him, or by another ROM
    lda.l SRAM+SECOND_SAVE_SRAM+SecondSave.magic,x
    cmp.w #SECOND_SAVE_MAGIC
    bne restore_none
    jsr second_block_sum
    cmp.l SRAM+SECOND_SAVE_SRAM+SecondSave.sum,x
    bne restore_none        ; damaged
    lda.l SRAM+SECOND_SAVE_SRAM+SecondSave.weapon,x
    sta.w Second.weapon
    ldy.w #0
    sep #$20
restore_byte:
    lda.l SRAM+SECOND_SAVE_SRAM+SecondSave.things,x
    sta.w Second.ring,y
    inx
    iny
    cpy.w #SECOND_THINGS
    bne restore_byte
    rep #$20
    stz.w Second.in         ; the game's places hold what the save put there: the first boy's
    inc.w Second.loaded
restore_none:
    ply
    rts
endif

if !LOOT
; freeze_boy and unfreeze_boy in the loot scripts hold the looter. A = whom: 1 the Boy, 2 the Dog.
freeze_looter:
    jsr looter
    jml freeze_characters
unfreeze_looter:
    jsr looter
    jml unfreeze_characters
looter:
    jsr in_loot_script
    bcc looter_boy
    jsr loot_actor
    cmp.w #DOG
    bne looter_boy
    lda.w #FREEZE_DOG
    rts
looter_boy:
    lda.w #FREEZE_BOY
    rts
endif

if !LOOT || !TWO_BOYS || !OWN_SCRIPTS
; Carry set: the script runs inside loot_nature, loot_gourd or loot_other_gourd.
in_loot_script:
    lda.b SCRIPT_PC+2
    and.w #$00FF
    cmp.w #LOOT_SCRIPTS>>16
    bne not_in_loot
    lda.b SCRIPT_PC
    cmp.w #LOOT_SCRIPTS&$FFFF
    bcc not_in_loot
    cmp.w #LOOT_SCRIPTS_END&$FFFF
    bcs not_in_loot
    sec
    rts
not_in_loot:
    clc
    rts
endif

if !OWN_SCRIPTS
; "Put this character in control" (opcode $98), A = whom: the camera goes there, and the script goes
; on as nobody's (both pads answer the rest of the scene). The character it asked for is `active` while it leads
; (Two.scene_lead, script_active), also while nobody has joined. A and X are free here: the command returns next.
script_control:
    %push_db(DB_WRAM)
    cmp.w LEADER
    beq script_leads    ; already in control: the scene's choice all the same
    ldx.w Two.p2_ai
    beq script_swap     ; player 2 plays the Dog (or no second pad): the scene's swap is the game's own
if !FIRST_IS_DOG
    cmp.w #DOG
else
    cmp.w #BOY
endif
    bne script_controls ; the Dog is the AI's (player 2 gave it): only player 2 plays it, so the swap is ignored
script_swap:
    pha
    jsl character_swap_palette_flash_and_camera_retarget
    pla
    sta.w Two.scene_lead       ; `active` while it leads (script_active)
    stz.w Two.ai_holds_p2      ; the new partner was the leader: the AI holds no waypoint of it to release
    bra script_controls
script_leads:
    sta.w Two.scene_lead
script_controls:
    ldx.b SCRIPT_SLOT
    stz.w SLOT_CTX,x
    stz.w SLOT_CTX+2,x      ; nobody's: the scene's own choice (Two.scene_lead) is `active`, not who talked
    lda.w #0
    jsr set_ctx
    plb
    rtl
endif

; B in front of a sign or pot, and talking: not while the partner's own script holds the partner, or a
; text waits. Two such scripts at once would share the words they pass on (LOOT_MAILBOX and others).
;; Until v0.575 it also waited while 5 or fewer of the 20 script slots were free (!SLOTS_SPARE): the allocator
;; overwrites a running script when all are taken. Dropped as unasked (docs/2p/two-player-mode.md, "Script slots").
; DB=7E. check_trigger is hooked at the entry of player_b_trigger_search_box_setup (B in the control code, $8F:CE49
; and $8F:CF7B, are its callers); talk replaces the call of script_start_entity_event_script in the talk code.
if !ONE_AT_A_TIME
check_trigger:
    jsr partner_acts
    bcs check_refused
    jsr note_talker
    ldy.b ENTITY            ; the two instructions the hook took
    lda.w Character.x,y
    jml player_b_trigger_search_box_setup+5
check_refused:
    rtl
talk:
    pha
    jsr partner_acts
    pla
    bcs talk_refused
    jsr note_talker
    jsl script_start_entity_event_script
talk_refused:
    rtl
endif

if !ONE_AT_A_TIME
; B at a person, sign or pot: the character that pressed it is the one the script that starts means by `active`, however
; the leader changes before the script asks (player 1's Select the frame after B). Kept A, X, Y and the carry flag. DB=7E.
note_talker:
if !OWN_SCRIPTS
    pha
    jsr actor
    sta.w Field.talker
    pla
endif
    rts

partner_acts:           ; carry set: wait. Keeps X and Y.
    lda.w Two.p2
    beq partner_free
    lda.w SCRIPT_BUSY
    bne partner_waits
    phx
    phy
    lda.w Two.ctx
    eor.w #PLAYERS
    sta.w Two.partner_ctx
    lda.w Two.p2
    ldx.w Two.ctx
    cpx.w #PLAYER_2
    bne partner_is
    eor.w #OTHER
partner_is:
    tay
    lda.w Character.flags,y
    and.w #CHAR_SCRIPTED
    beq partner_none    ; no script holds the partner
    ldy.w #SCRIPT_SLOTS
partner_slot:
    lda.w ScriptSlot.state,y
    beq partner_next
    lda.w SLOT_CTX,y
    cmp.w Two.partner_ctx
    beq partner_found
partner_next:
    %script_slot_next(y, partner_slot)
partner_none:
    ply
    plx
    clc
    rts
partner_found:
    ply
    plx
partner_waits:
    sec
    rts
partner_free:
    clc
    rts
else
partner_acts:           ; ONE_AT_A_TIME off: nobody waits
    clc
    rts
endif

; ---------------------------------------------------------------- step-on boxes

if !P2_STEP_ON
; Hooked in front of the game's step-on test for the leader at $8F:B06D. Alone, it loads what the hook replaced and
; returns carry clear, so the game's own test runs on unchanged. While both play, each played character starts the
; boxes it walks into and owns the script; a character the AI plays starts none, as in the game. Carry set then
; skips the game's test to its rtl. DB=7E.
step_on:
    lda.w Two.p2
    bne step_both
    ldy.w LEADER
    lda.w Character.flags,y
    clc
    rtl
step_both:
    lda.w Two.ctx
    pha
    ldy.w #BOY
    ldx.w #FIELD_BOY
    jsr step_present
    ldy.w #DOG
    ldx.w #FIELD_DOG
    jsr step_present
    pla
    jsr set_ctx
    jsr latch_load
    sec
    rtl

; Y = the character, X = FIELD_BOY or FIELD_DOG. Keeps both. Two words per character:
;   Field.latch  the box it stands in and has already set off (NO_BOX: none); a box sets off once per entry.
;   Field.armed  1: it walked to where it stands. 0: a door, a script or the AI put it there (a jump of JUMP pixels
;                or more in a frame, or the AI's walk back): it sets off nothing until it has stood outside a box.
; The leader is always armed: the game moved it by its own rules.
; The flow, per character each frame (labels in the order they are reached):
;   1. detect       not the leader and it moved JUMP or more: armed = 0         (step_jumped)
;   2. AI           the AI holds it (ai1 for player 1's, leader or not; ai_holds_p2): armed = 0, latch = none  (-> step_place)
;   3. is it marked the game's own test: held, or not on a trigger cell: latch = none, armed = 1 (step_arm)
;   4. which box    on a trigger cell: the box it stands in (step_marked); the same as the latch: nothing new
;   5. start        a new box and (the leader, or armed): start its script as this player's (step_into);
;                   otherwise only remember it (step_latch), so it sets off after leaving it once
;   6. place        remember where it stands (step_place), for step 1 of the next frame
step_present:           ; a character a scene left out sets off nothing where it was left (its latch: none)
    jsr away
    beq step_character
    lda.w #NO_BOX
    sta.w Field.latch,x
    rts
step_character:
    lda.w Field.ai1
    beq step_who
    cpy.w Two.p2
    bne step_ai             ; player 1's, the AI's: it sets off nothing, leading or not
step_who:
    cpy.w LEADER
    beq step_plays
    lda.w Character.x,y       ; the follower is put down next to the leader, at times on the door they came through
    sec
    sbc.w Field.last_x,x
    jsr is_jump
    bcs step_jumped
    lda.w Character.y,y
    sec
    sbc.w Field.last_y,x
    jsr is_jump
    bcc step_walked
step_jumped:
    stz.w Field.armed,x
step_walked:
    lda.w Two.ai_holds_p2
    beq step_plays
step_ai:
    stz.w Field.armed,x       ; the AI walks it back
    lda.w #NO_BOX
    sta.w Field.latch,x
    bra step_place
step_plays:             ; played: the game's own leader test, for this character
    lda.w Character.flags,y
    bit.w #CHAR_HELD
    bne step_place
    lda.w Character.cell_flags,y
    bit.w #CELL_TRIGGER
    bne step_marked
    lda.w #NO_BOX
    sta.w Field.latch,x
step_arm:
    lda.w #ARMED
    sta.w Field.armed,x
step_place:
    lda.w Character.x,y
    sta.w Field.last_x,x
    lda.w Character.y,y
    sta.w Field.last_y,x
    rts
step_marked:            ; on a trigger cell: which box, and is it a new one
    jsr step_box_find
    bcc step_arm
    lda.w Field.box
    cmp.w Field.latch,x
    beq step_place
    cpy.w LEADER
    beq step_into
    lda.w Field.armed,x
    beq step_latch
step_into:              ; a new box, walked into: start its script as this character's player's
    jsr box_waited_for
    bcs step_latch      ; the partner is in there, and its script goes on until both left
    lda.w #PLAYER_1
    cpy.w Two.p2
    bne step_whose
    lda.w #PLAYER_2
step_whose:
    jsr set_ctx
    jsr partner_acts
    bcs step_place      ; not now: asked again next frame
    lda.w Field.latch,x
    sta.w STEP_BOX
    phx
    phy
    sty.b ENTITY
    jsl step_on_trigger_search
    ply
    plx
step_latch:
    lda.w Field.box
    sta.w Field.latch,x
    bra step_place

is_jump:                ; carry set: the distance A is JUMP or more, either way
    bpl is_jump_far
    eor.w #ALL_BITS ; negate: flip and add one
    inc a
is_jump_far:
    cmp.w #JUMP
    rts

; Which step-on box a character stands in, asked of the game's own search without starting the box's script
; (step_box_find, and step_found at the hook $8F:AD10), so each character's latch decides first whether it starts.
%step_box_find_routines(Two.finding, Field.box)
; Whether a script waits until Field.box is left (in the game only the desert's wind).
%box_waited_for_routine(Field.box)

; Replaces `lda STEP_BOX : cmp ScriptSlot.box,y` at $8C:D05C, the wait for a box to be left. Z set: one of them is still in it.
step_left:
    lda.w Two.p2
    beq step_left_one
    lda.w Field.latch+FIELD_BOY
    cmp.w ScriptSlot.box,y
    beq step_left_done
    lda.w Field.latch+FIELD_DOG
    cmp.w ScriptSlot.box,y
step_left_done:
    rtl
step_left_one:
    lda.w STEP_BOX
    cmp.w ScriptSlot.box,y
    rtl

latch_load:             ; the game's word for who acts. Keeps X and Y. DB=7E.
    jsr actor
    cmp.w #DOG
    beq latch_dog
    lda.w Field.latch+FIELD_BOY
    bra latch_loaded
latch_dog:
    lda.w Field.latch+FIELD_DOG
latch_loaded:
    sta.w STEP_BOX
    rts
endif

; ---------------------------------------------------------------- the AI buttons, the camera

; Replaces the call of joypad_sequence_matcher in the field tick ($8E:E426). Player 2 takes the own character on the first
; field frame with pads in both ports, unless player 2 gave it to the AI; the AI buttons then hand over and take back. Select switches no characters: the
; game's matcher (whose one entry is that switch) runs only for a room's own Select script (SELECT_SCRIPT) before anyone joined, and
; while no character is steered.
field_pads:
    %push_db(DB_WRAM)
if !OWN_SCRIPTS
    stz.w Field.talker      ; a B that found nothing to start leaves no mark for a script of another origin
endif
if !SECOND_BOY_WEAPON
    jsr second_boy_arms     ; the second boy holds the Boy's weapon
endif
    lda.w SCRIPT_BUSY
    bne pads_select     ; a wait inside a script: its pad stays
    lda.w LEADER
    beq pads_vanilla    ; 0: no character is steered: the game's own matcher, as is (its switch has nobody to switch)
    lda.w Two.p2
    bne field_both
    lda.w Two.p2_ai
    bne field_buttons   ; player 2 gave the own character to the AI: the game's words are pad 1's, nothing to note
    %pads_both(field_buttons) ; one pad: nobody takes it (player 2 does once a second pad is in)
    jsr p2_takes        ; player 2 plays from the first field frame on
    bra field_pads_done
pads_select:
    lda.w Two.p2
    ora.w Two.p2_ai
    bne pads_done       ; two players: Select is ours, a room's script on it too (ai_buttons)
    lda.w SELECT_SCRIPT
    bpl pads_vanilla    ; bit 15 clear: a room's Select script is set, the game's matcher starts it
pads_done:
    plb
    rtl
pads_vanilla:
    plb
    jml joypad_sequence_matcher
field_both:
    lda.w #0
    jsr set_ctx
    inc.w Two.busy      ; set_ctx notes only when who acts changes: this notes what the game used up of the merged
    jsr note_used       ; pads since then, before the AI buttons are read
    dec.w Two.busy
field_buttons:
    jsr ai_buttons
    bcs field_pads_done ; acted: the game's own Select must not see that press as well
    jsr leader_present
    lda.w Two.p2
    beq pads_select
if !CAMERA_BOY
    jsr p1_leads_again
endif
if !CAMERA
    lda.w Field.ai1           ; the AI has player 1's character: it cannot have the camera
    bne camera_two
    lda.w Two.unused1
    and.l CAMERA_BUTTON
    beq camera_two
    trb.w Two.unused1
    lda.w Two.p2
    eor.w #OTHER
    tay
    jsr take_camera
camera_two:
    lda.w Two.unused2
    and.l CAMERA_BUTTON+2
    beq field_pads_done
    trb.w Two.unused2
    ldy.w Two.p2
    jsr take_camera
endif
field_pads_done:
    inc.w Two.busy
    jsr load_ctx
    dec.w Two.busy
    jmp pads_select

if !CAMERA
; The camera, and with it the doors, go to the character Y. DB=7E.
take_camera:
    lda.w SELECT_SCRIPT ; a room may have put a script on Select: it runs instead
    bmi make_leader
    jmp room_script
endif
; Y becomes the leader, unless a scene holds a character: the doors and the AI follow it, and the camera too unless
; camera_target (!CAMERA_BOY) keeps it on the Boy. The game's swap flashes the palette. DB=7E.
make_leader:
    cpy.w LEADER
    beq leader_kept
    jsr away
    bne leader_kept     ; the camera never goes to a character a scene left out
    lda.w Boy.flags
    ora.w Dog.flags
    bit.w #CHAR_SCRIPTED
    bne leader_kept
    jsl character_swap_palette_flash_and_camera_retarget
    stz.w Two.ai_holds_p2      ; the new partner was the leader: the AI holds no waypoint of it to release
if !OWN_SCRIPTS
    stz.w Two.scene_lead       ; our swap: `active` is player 1's again
endif
leader_kept:
    rts


if !CAMERA_BOY
; Both play: player 1's character leads again, as in the game (after a scene or a load that left the Dog leading; a scene
; holding a character refuses it). DB=7E.
p1_leads_again:
    lda.w Field.ai1     ; player 1 gave the own character to the AI: player 2's leads (camera_target keeps the camera on player 1's)
    bne p1_leads_again_done
    jmp p1_leads
p1_leads_again_done:
    rts

; Replaces `lda.w Character.x,x : ldy.w Character.y,x` at $90:9EB5, where the field camera reads where the leader (X)
; stands (the camera's second actor after it is untouched). The character below is player 1's, fixed by the setup.
; Player 1 handed the Boy to the AI while player 2 plays: the leader must be player 2's (the AI plays only the
; partner), yet the camera stays on the Boy (player 1's), which the AI walks after player 2's. Otherwise the
; leader, as in the game. DB=7E. Returns A = x, Y = y (the game's deadzone filter reads only those).
camera_target:
if !CAMERA_BETWEEN
    ; Both characters in view (camera_both) while both are played and no scene holds them; else the leader, as in the game.
    ldy.w Two.p2
    beq camera_target_found ; player 2's is the AI's
    cpx.w Two.p2
    beq camera_target_found ; player 2's leads: player 1's is the AI's or left out, or a scene put player 2's in control
    lda.w Field.ai1
    bne camera_target_found ; player 1's is the AI's and leads all the same (make_leader was refused)
    jsr away
    bne camera_target_found ; a scene left player 2's out
    lda.w Character.hp,y
    beq camera_target_found ; player 2's is dead: player 1 may walk on
    lda.w Boy.flags
    and.w Dog.flags
    bit.w #CHAR_SCRIPTED
    beq camera_both         ; no scene holds both
else
    lda.w Field.ai1
    beq camera_target_found
    lda.w Two.p2
    beq camera_target_found ; nobody plays: the camera stays with the leader
    jsr p1_away
    bne camera_target_found ; a scene left player 1's out: the leader, whom leader_present keeps in
    tyx
endif
camera_target_found:
    lda.w Character.x,x
    ldy.w Character.y,x
    rtl
endif
if !CAMERA_BETWEEN

; The game's deadzone filter moves the camera's goal just enough to have one place inside the room's window on the screen.
; Run for player 2's character and then for player 1's (X), it has both inside; when they are too far apart for that, the
; second run undoes part of the first. Player 1's gives half of that part: both are as far outside the window, the camera
; is in the middle. It gives no more than CAMERA_REACH, so player 1's stays in view. Speed, room edges and a room's own
; window stay the game's.
CAMERA_REACH = 32           ; pixels past the window's edge: in most rooms 40 from the screen's sides and above the HUD's boxes
camera_both:
    phx
    tyx
    jsr camera_keep
    plx
    lda.b CAMERA_GOAL_Y
    pha
    lda.b CAMERA_GOAL_X
    pha
    jsr camera_keep
    ply                     ; the goal for player 2's: back in place, so that the game's own run of the filter,
    tya                     ; with player 1's place moved by what it gives, pulls it back only that far
    sec
    sbc.b CAMERA_GOAL_X
    sty.b CAMERA_GOAL_X
    jsr camera_give
    clc
    adc.w Character.x,x
    ply                     ; the same for y
    pha
    tya
    sec
    sbc.b CAMERA_GOAL_Y
    sty.b CAMERA_GOAL_Y
    jsr camera_give
    clc
    adc.w Character.y,x
    tay
    pla
    rtl

; Half of A (signed), at most CAMERA_REACH either way.
camera_give:
    cmp.w #$8000            ; its sign into the carry: ror halves a negative number too
    ror a
    bmi camera_give_back
    cmp.w #CAMERA_REACH
    bcc camera_given
    lda.w #CAMERA_REACH
camera_given:
    rts
camera_give_back:
    cmp.w #-CAMERA_REACH
    bcs camera_given
    lda.w #-CAMERA_REACH
    rts

; Moves the camera's goal to have the character X in the window, by the game's filter. That ends with an rts in its own
; bank: it returns to the rtl right before it, the end of the camera's frame, and that comes back here. Keeps X.
camera_keep:
    phk
    pea camera_kept-1
    pea.w camera_deadzone_window_filter-2
    lda.w Character.x,x
    ldy.w Character.y,x
    jml camera_deadzone_window_filter
camera_kept:
    rts
endif

; Player 2 takes the own character from the AI. DB=7E.
p2_takes:
if !OWN_SCRIPTS
    stz.w Two.scene_lead ; a scene's lead from before the join is the game's own: `active` is player 1's from now on
endif
    inc.w Two.busy      ; player 1's pad goes on from the game's words, which the game kept alone
if !FIRST_IS_DOG
    ldx.w #BOY          ; player 1 plays the Dog
else
    ldx.w #DOG
endif
    lda.w PAD_HELD
    sta.w Two.held1
    lda.w PAD_UNUSED
    sta.w Two.unused1
    stx.w Two.p2
    dec.w Two.busy
if !P2_STEP_ON
    lda.w #NO_BOX       ; the boxes: the leader's goes on, the other starts where the AI brought it
    sta.w Field.latch+FIELD_BOY
    sta.w Field.latch+FIELD_DOG
    stz.w Field.armed+FIELD_BOY
    stz.w Field.armed+FIELD_DOG
    ldx.w #FIELD_BOY
    lda.w LEADER
    cmp.w #DOG
    bne takes_latch
    ldx.w #FIELD_DOG
takes_latch:
    lda.w STEP_BOX
    sta.w Field.latch,x
endif
    jsr p1_away
    bne takes_held      ; only player 2's is in: it led all along, no companion target to drop
    lda.w #HOLDS_TAKEN ; the companion's target is dropped on its first controlled frame
    sta.w Two.ai_holds_p2
takes_held:
    lda.w Field.ai1     ; player 1 gave the own character to the AI meanwhile: the camera goes to the one who plays
    beq takes_done
    ldy.w Two.p2
    jsr make_leader
takes_done:
    rts

; Player 2 hands the own character to the AI, which plays it as the game's partner. Player 1's own is not touched; its camera: ai_buttons.
p2_to_ai:
    jsr let_go
if !P2_STEP_ON
    jsr latch_load      ; the game's own word is player 1's again
endif
    lda.w Two.ai_holds_p2
    bne to_ai_done
    jsr p1_away
    bne to_ai_done      ; only player 2's is in: it leads, and has nobody to follow (party_tick: tick_nobody)
    lda.w LEADER
    eor.w #OTHER
    tay
    jsr ai_anchor
to_ai_done:
    stz.w Two.ai_holds_p2
    jmp stop_charging

; Hooked at the entry of gameplay_session_subsystems_init, which a new game and a loaded save run (the calls at
; $80:8C74 and $80:B3A0): both characters are reset (player 2's to the AI, player 1's own back) and the game's words are
; player 1's pad again; player 2 takes the own character again on the first field frame. Any widths and DB;
; keeps every register. Then the instruction the hook took: the game's own call, as a jump (its rtl returns there).
session_start:
    php
    rep #$30
    pha
    %push_db(DB_WRAM)
    lda.w Two.p2
    beq session_alone
    jsr let_go
session_alone:
    stz.w Two.p2_ai     ; player 2 plays from the first field frame on
    stz.w Two.ctx
    stz.w Two.ai_holds_p2
    stz.w Field.ai1
if !OWN_SCRIPTS
    stz.w Two.scene_lead
endif
if !OWN_ALCHEMY_RING || !OWN_INGREDIENTS || !OWN_CONSUMABLES || !OWN_WEAPON
    stz.w Second.in         ; the game's places hold what the new or loaded game put there: the first boy's
    lda.w Second.loaded
    stz.w Second.loaded
    bne session_kept        ; a save just loaded gave him his things (second_load)
    stz.w Second.set        ; his first use takes an empty ring and an empty bag
    stz.w Second.weapon     ; he holds the bone (second_weapon)
session_kept:
endif
    plb
    pla
    plp
    jml init_entity_pool


; The button that hands the own character to the AI and takes it back (`AI_BUTTON`, Select in the
; patch by default). The AI follows the other player's character the way the game's partner
; does; nobody switches characters. Player 2's hands the Dog over and takes it back, player 1's the Boy, each
; independent of the other. DB=7E. Carry set: it acted.
;   player 2's, the AI has the Dog -> p2_takes  player 2's, playing   -> p2_to_ai (player 1's own not touched)
;   player 1's                     -> hands the Boy over (player 2's leads if it can; the view goes with it unless !CAMERA_BOY), or takes him back
;   Neither looks at the other player: each toggles the own character at any time, when its button is the only one down (the game's
;   matcher rule): a press made with another button down stays noted and counts the moment the others are let go.
ai_buttons:
    lda.w Two.unused2
    and.l AI_BUTTON+AI_BUTTON_P2_OFFSET
    beq ai_one
    lda.w Two.held2         ; as the game's matcher: it fires when the pad is Select alone. Another button down keeps the press
    eor.l AI_BUTTON+AI_BUTTON_P2_OFFSET ; noted (not used up): letting the others go then counts, so Select first, then left released, works
    bne ai_one
    lda.l AI_BUTTON+AI_BUTTON_P2_OFFSET
    trb.w Two.unused2
    lda.w Two.p2
    beq ai_two_own          ; the AI has player 2's: the press takes it back
    jsr room_select
    bcs ai_room
ai_two_own:
    jsr p2_away
    bne ai_two_used         ; a scene left player 2's out: nothing to hand over (the press is used up)
    lda.w Two.p2
    bne ai_two_to_ai
    stz.w Two.p2_ai
    jsr p2_takes
    sec
    rts
ai_two_to_ai:
    lda.w Field.ai1
    bne ai_two_hand         ; player 1 gave the own character to the AI: nobody plays, the camera stays
    jsr p1_away
    bne ai_two_hand         ; player 1's is out: player 2's keeps the camera and `active`, nobody steers it
    jsr p1_leads           ; alone, pad 1 steers whoever has the camera: it must be player 1's character
    bne ai_idle             ; refused (used up): a scene holds a character, and pad 1 would steer player 2's
ai_two_hand:
    inc.w Two.p2_ai
    jsr p2_to_ai
ai_two_used:
    sec
    rts
ai_room:
    jsr room_script
    sec
    rts
ai_one:
    lda.w Two.p2
    bne ai_one_both
    lda.w Two.p2_ai
    beq ai_idle             ; one pad: no second player, the game's own Select
                            ; player 2 gave the Dog to the AI: the game's words are player 1's pad (Two.unused1 is kept only while player 2 plays)
ai_one_game_pad:
    lda.w PAD_UNUSED
    and.l AI_BUTTON
    beq ai_idle
    lda.w PAD_HELD          ; Select alone, see player 2's
    eor.l AI_BUTTON
    bne ai_idle
    lda.l AI_BUTTON
    trb.w PAD_UNUSED
    bra ai_one_pressed
ai_idle:                    ; nothing acted (a press, if any, stays noted or is used up)
ai_done:
    clc
    rts
ai_one_both:
    lda.w Two.unused1
    and.l AI_BUTTON
    beq ai_idle
    lda.w Two.held1
    eor.l AI_BUTTON
    bne ai_idle
    lda.l AI_BUTTON
    trb.w Two.unused1
ai_one_pressed:
    lda.w Field.ai1
    bne ai_one_own          ; the AI has player 1's: the press takes it back
    jsr room_select
    bcs ai_room
ai_one_own:
    jsr p1_away
    bne ai_acted            ; a scene left player 1's out: nothing to hand over (the press is used up)
    lda.w Field.ai1
    bne ai_one_back
    lda.w Character.flags,y ; Y = player 1's character (p1_away)
    bit.w #CHAR_NOT_FREE
    bne ai_acted            ; a script holds player 1's: not the player's to hand over (the press is used up)
    phy
    ldy.w Two.p2
    beq ai_one_hand         ; player 2's is the AI's: the camera stays, player 1's goes to the AI as it is
    jsr make_leader       ; player 2's leads first (the swap flashes the palette; with !CAMERA_BOY the view stays). Left out,
                          ; or a scene holding it, it cannot: player 1's goes to the AI all the same, leading on as when both are the AI's
ai_one_hand:
    ply
    jsr ai_anchor
    inc.w Field.ai1
    jsr stop_charging
    bra ai_acted
ai_one_back:
    jsr p1_leads           ; the camera back to player 1's (when both went to the AI it stayed on player 2's)
    beq ai_one_taken
    ldx.w Two.p2
    beq ai_done             ; refused (alone): a scene holds a character, and pad 1 would steer player 2's
ai_one_taken:
    stz.w Field.ai1
    jsr ai_release
ai_acted:
    sec
    rts
; Carry set: a press of either AI button is for the room's script on Select (SELECT_SCRIPT). Only the pyramid has one: the two
; go apart there, and that script alone reaches the other one: it stops the leader where it stands, lets the other walk and
; loads its floor. So it runs while one of the two is left out, or, both played, stands stopped on the same floor. Both free:
; nobody has to change, and the button stays the AI's. DB=7E; keeps X and Y.
room_select:
    lda.w SELECT_SCRIPT
    bmi room_select_not     ; no script on Select
    lda.w PARTY_UNAVAILABLE
    and.w #BOY_UNAVAILABLE|DOG_UNAVAILABLE
    bne room_select_yes
    lda.w Two.p2
    beq room_select_not
    lda.w Field.ai1
    bne room_select_not
    lda.w Boy.flags
    ora.w Dog.flags
    bit.w #CHAR_SCRIPTED
    beq room_select_not
room_select_yes:
    sec
    rts
room_select_not:
    clc
    rts

; Starts the room's script on Select as the game does (select_switch_character): bound to the leader, unless a script holds
; it, and once: the script puts itself back on Select when it is done. It asks for the leader (`camera_on_dog`). DB=7E.
room_script:
    ldy.w LEADER
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED
    bne room_script_done
if !OWN_SCRIPTS
    sty.w Two.scene_lead
endif
    ldx.w SELECT_SCRIPT
    jsl launch_trigger_script
    lda.w #NO_SCRIPT
    sta.w SELECT_SCRIPT
room_script_done:
    rts

; Player 1's character leads, unless a scene holds one. Returns Y = player 1's character, Z set when it leads.
p1_leads:
if !FIRST_IS_DOG
    ldy.w #DOG
else
    ldy.w #BOY
endif
    phy
    jsr make_leader
    ply
    cpy.w LEADER
    rts

; Z clear (bne): the character Y is away, left out by a scene (PARTY_UNAVAILABLE: Ivor's Dog maze, the pyramid; the HUD
; drops its box). Keeps X and Y. DB=7E.
away:
    lda.w #DOG_UNAVAILABLE
    cpy.w #DOG
    beq away_test
    lda.w #BOY_UNAVAILABLE
away_test:
    and.w PARTY_UNAVAILABLE
    rts
p1_away:                ; the same for player 1's character, Y = it
if !FIRST_IS_DOG
    ldy.w #DOG
else
    ldy.w #BOY
endif
    bra away
p2_away:                ; ... player 2's
if !FIRST_IS_DOG
    ldy.w #BOY
else
    ldy.w #DOG
endif
    bra away

; The camera is never with a character a scene left out: a leader that is away gives it to the other one, if that one
; is in and no scene holds a character (make_leader). Whoever has the other one plays it, as ever; player 1's handed to
; the AI stays the AI's when it leads (p1_ai_tick). A safety net: the scenes' own swaps (opcode $98) do it first, this catches
; what they leave (the game would swap back to the Boy at once: Camera: Boy, a load). Not with nobody joined. DB=7E.
leader_present:
    lda.w Two.p2        ; nobody joined (one pad): the game's choice
    ora.w Two.p2_ai
    beq present_done
    ; Player 2 gave the own to the AI and player 1 still plays: pad 1 steers the leader, so player 1's leads (also when it
    ; comes back after a stretch where only player 2's was in).
    lda.w Two.p2
    bne present_leader
    lda.w Field.ai1
    bne present_leader
    jsr p1_away
    bne present_leader
    jmp p1_leads
present_leader:
    ldy.w LEADER        ; BOY or DOG: field_pads left on 0
    jsr away
    beq present_done
    tya
    eor.w #OTHER
    tay
    jmp make_leader
present_done:
    rts

; Neither goes on charging an attack the other pad began.
stop_charging:
    lda.w #CHAR2_CHARGING
    trb.w Boy.flags2
    trb.w Dog.flags2
    rts
