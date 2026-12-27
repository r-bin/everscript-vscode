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
;;   OWN_SCRIPTS   a script answers the pad of the player who started it; its "active" is listed at script_active
;;   ONE_AT_A_TIME  a check or talk waits while the partner's own script holds the partner
;;   P2_STEP_ON    player 2's character opens doors and sets off step-on areas (needs OWN_SCRIPTS)
;;   EDGE_WALK     a character an entrance put too near the room's edge can walk from there
;; Parts, only in setups that ask for them:
;;   RINGS         the ring buttons open other menus than the game's (`RING_RULE`), or PARTNER
;;   LAYOUT        a pad's buttons differ from the game's: translated before the control code
;;   LEASH         a player who leaves the screen walks back
;;   CAMERA        with CAMERA_BOY: a button (CAMERA_BUTTON) gives the camera to the own character, until the other player's does; player 1's has it first
;;   CAMERA_BOY    the camera stays on player 1's character: back to it whenever both play, as in the game, and on it
;;                 while the AI walks it after player 2's
;;   CAMERA_BETWEEN  with CAMERA_BOY: while both play, the camera keeps both in view, player 1's first
;;   PARTNER       the partner's ring button does something else than the game's (`PARTNER_RING`)
;;   LOOT          somebody else than the Boy loots (`LOOT_RULE`)
;;   LOOTER_BENDS_DOWN      with LOOT: the Dog's place looks like the Boy, so he is the one shown looting
;;   FIRST_IS_DOG  player 1 plays the Dog, player 2 the Boy
;;   SECOND_BOY_WEAPON  two boys: the second (in the Dog's records, with the Boy's pictures) holds the Boy's weapon
;;   SECOND_BOY_COLORS  with SECOND_BOY_WEAPON: he also wears its colours
;;   SECOND_BOY_PAINT   with SECOND_BOY_COLORS: colours 1-11 of his own over the weapon's palette, when either boy has other colours
;;   SECOND_BOY_CASTS   two boys: a formula is cast by the boy whose player steers the ring
;;   SECOND_BOY_TALKS   two boys: who the second boy talks to takes him for a Boy, not the Dog
;;   SECOND_BOY_RING    two boys: the second boy's menu is a Boy's, with his things, around him, whoever opens or steers it
;;   OWN_THINGS         two boys: each has his own of what the switches below name (any of them; struct Second)
;;   OWN_ALCHEMY_RING   two boys: each has his own alchemy ring (which formulas sit on it)
;;   OWN_FORMULA_LEVELS two boys: each levels the formulas by his own casts; which are known stays shared
;;   OWN_LEVELS         two boys: each levels the weapons by his own kills, and charges as far as his level lets him
;;   OWN_ARMOUR         two boys: each wears his own body, helmet and arm guard; one piece is worn by one boy
;;   OWN_MONEY          two boys: each has his own purse, in his ring, his shops and his scripts
;;   KILLER_PAID        with OWN_MONEY: a kill's money goes to the boy who made it (without: both get the full amount)
;;   OWN_INGREDIENTS    two boys: each has his own ingredients
;;   OWN_CONSUMABLES    two boys: each has his own consumables (petals, nectar, ... call beads)
;;   OWN_WEAPON         two boys: each holds his own weapon; only the bone both at once
;;   SECOND_BOY_GAME_OVER two boys: the second one's death ends the game, as the first one's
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
;; (script_active): who walked in, for a step-on box; else player 1's while both are in; player 2's when a scene left player 1's out; the one a scene put in control
;; (opcode $98) while it leads; inside the loot scripts, who opened them; where a room has a script on Select, who started it. With player 1's handed to the AI it is still player 1's,
;; and `camera_on_dog` answers by `active`, not by where the camera is. A script that calls another
;; hands its starter on (slot_new).

;; What each switch needs. The export has these right under its settings, a line each (two-players.ts, `needsOf`).
assert !OWN_SCRIPTS >= !P2_STEP_ON, "P2_STEP_ON needs OWN_SCRIPTS: a door's script answers the pad of who walked in"
if !PARTNER
assert !OWN_RINGS, "PARTNER needs OWN_RINGS: it sets who steers the partner's opening menu"
endif
if !LOOT
assert !OWN_SCRIPTS, "LOOT needs OWN_SCRIPTS: the loot scripts' question is answered there (operand_active)"
endif
if !LOOT_HANDOVER
assert !OWN_SCRIPTS, "LOOT_HANDOVER needs OWN_SCRIPTS: it is part of the answer to the loot scripts' question"
endif
if !LOOTER_BENDS_DOWN
assert !LOOT, "LOOTER_BENDS_DOWN needs LOOT"
endif
if !CAMERA
assert !CAMERA_BOY, "CAMERA needs CAMERA_BOY: its hook keeps the camera on whoever took it"
endif
if !CAMERA_BETWEEN
assert !CAMERA_BOY, "CAMERA_BETWEEN needs CAMERA_BOY: its hook, and player 1's character leading"
endif
if !SECOND_BOY_COLORS
assert !SECOND_BOY_WEAPON, "SECOND_BOY_COLORS needs SECOND_BOY_WEAPON"
endif
if !SECOND_BOY_PAINT
assert !SECOND_BOY_COLORS, "SECOND_BOY_PAINT needs SECOND_BOY_COLORS: his colours go over the palette of the weapon he holds"
endif
if !SECOND_BOY_RING
assert !OWN_RINGS, "SECOND_BOY_RING needs OWN_RINGS: its hook tells whose menu opens"
endif
if !SECOND_BOY_CASTS
assert !SECOND_BOY_RING, "SECOND_BOY_CASTS needs SECOND_BOY_RING: the caster is the boy whose menu it is"
endif
if !OWN_THINGS
assert !OWN_RINGS, "OWN_THINGS needs OWN_RINGS: its hook puts the things of the boy whose menu opens in"
assert !OWN_SCRIPTS, "OWN_THINGS needs OWN_SCRIPTS: a shop, a chest, an alchemist serve the boy whose player started them"
endif
if !SECOND_BOY_TALKS
assert !OWN_SCRIPTS, "SECOND_BOY_TALKS needs OWN_SCRIPTS: it asks who started the script"
endif
if !OWN_ALCHEMY_RING
assert !OWN_THINGS, "OWN_ALCHEMY_RING needs OWN_THINGS"
endif
if !OWN_INGREDIENTS
assert !OWN_THINGS, "OWN_INGREDIENTS needs OWN_THINGS"
endif
if !OWN_FORMULA_LEVELS
assert !OWN_THINGS, "OWN_FORMULA_LEVELS needs OWN_THINGS"
endif
if !OWN_LEVELS
assert !OWN_THINGS, "OWN_LEVELS needs OWN_THINGS"
assert !SECOND_BOY_WEAPON, "OWN_LEVELS needs SECOND_BOY_WEAPON: without a weapon in hand there is none to level"
endif
if !OWN_ARMOUR
assert !OWN_THINGS, "OWN_ARMOUR needs OWN_THINGS"
endif
if !OWN_MONEY
assert !OWN_THINGS, "OWN_MONEY needs OWN_THINGS"
endif
if !KILLER_PAID
assert !OWN_MONEY, "KILLER_PAID needs OWN_MONEY: with one purse there is nobody to choose"
endif
if !OWN_CONSUMABLES
assert !OWN_THINGS, "OWN_CONSUMABLES needs OWN_THINGS"
endif
if !SECOND_BOY_SCREENS
assert !OWN_RINGS, "SECOND_BOY_SCREENS needs OWN_RINGS: a page shows the boy whose menu it is"
assert !SECOND_BOY_WEAPON, "SECOND_BOY_SCREENS needs SECOND_BOY_WEAPON: the stats page shows his strike with his weapon (weapon_power)"
endif
if !OWN_WEAPON
assert !OWN_THINGS, "OWN_WEAPON needs OWN_THINGS"
assert !SECOND_BOY_WEAPON, "OWN_WEAPON needs SECOND_BOY_WEAPON: his own weapon's look goes where the Boy's is copied"
endif

; What it writes outside its own RAM:
;   core       PAD_HELD, PAD_UNUSED; the characters' flags2 (stop_charging); the leader, the camera and the companion's
;              waypoint through the game's own routines (make_leader, ai_anchor, ai_release); SELECT_SCRIPT (room_script, as the game)
;   any part   ENTITY, set for the game's routine it calls and put back (but see !P2_STEP_ON)
if !P2_STEP_ON
;   !P2_STEP_ON            STEP_BOX, each player's own while his step is tested; ENTITY, left on who walked into a new box, as the game's
;                          own test leaves it on the leader
endif
if !OWN_RINGS
;   !OWN_RINGS/!PARTNER    RING_REQUESTS: rule-mapped ring requests, or partner button disabled (PARTNER_NONE)
endif
if !CAMERA_BETWEEN
;   !CAMERA_BETWEEN        CAMERA_GOAL_X, CAMERA_GOAL_Y
endif
if !SECOND_BOY_RING
;   !SECOND_BOY_RING       RING_CALLER, RING_FLOW, both Character.ring_place; CAMERA_SECOND (the game clears it as the ring closes)
endif
if !SECOND_BOY_CASTS
;   !SECOND_BOY_CASTS      RING_CALLER (left on the caster after a cast, as the game leaves it)
endif
if !SECOND_BOY_WEAPON
;   !SECOND_BOY_WEAPON     DogStats.anims to .dodge and .range; a shell's Projectile.power
endif
if !SECOND_BOY_COLORS
;   !SECOND_BOY_COLORS     DogStats.palette, its word in SPRITE_PALETTES, and CGRAM through load_sprite_palette
endif
if !SECOND_BOY_PAINT
;   !SECOND_BOY_PAINT      SPRITE_COLORS_DOG, and CGRAM as load_sprite_palette does
endif
if !SECOND_BOY_SCREENS
;   !SECOND_BOY_SCREENS    while his stats page is up (the game stands still): both stats records (Boy.stats, Dog.stats), names and .xp_required, WEAPON
endif
if !SECOND_BOY_GAME_OVER
;   !SECOND_BOY_GAME_OVER  FALLEN
endif
if !OWN_THINGS
;   !OWN_THINGS            battery RAM from SECOND_SAVE_SRAM; and, while his menu is open or his player's script uses them, the
;                          second boy's in the game's places (second_rows), the first boy's again after it and for every save:
endif
if !OWN_ALCHEMY_RING
;   !OWN_ALCHEMY_RING      ALCHEMY_RING
endif
if !OWN_INGREDIENTS
;   !OWN_INGREDIENTS       INGREDIENTS
endif
if !OWN_CONSUMABLES
;   !OWN_CONSUMABLES       CONSUMABLES
endif
if !OWN_FORMULA_LEVELS
;   !OWN_FORMULA_LEVELS    FORMULA_PROGRESS, FORMULA_LEVELS, INGREDIENTS_SPENT; STATUS_RAM (who cast a lasting status)
endif
if !OWN_LEVELS
;   !OWN_LEVELS            WEAPON_LEVELS; DOG_ATTACK_LEVEL while the Action screen is open; BOY_CHARGE_MAX (put back)
endif
if !OWN_ARMOUR
;   !OWN_ARMOUR            WORN_CHEST, WORN_HELM, WORN_GLOVE
endif
if !OWN_MONEY
;   !OWN_MONEY             MONEY
endif
if !KILLER_PAID
;   !KILLER_PAID           Character.struck_by, a word of the record the game never uses
endif
if !OWN_WEAPON
;   !OWN_WEAPON            WEAPON while the weapon skill screen is open; AMMO_SELECTED by the first boy's choice, as the game
endif
; Limits: pads_in runs every NMI (a push, test, pull when player 2 is out); pads_out also polls JOYSER0/JOY2L and updates
; Two.held2/unused2 every NMI for hot-plugging pad 2. SLOT_CTX spans 1.5 KB for 20 slots of two words (player; who pressed B, or WALKED_IN);
; a 20-slot overflow writes past OUR_SLOT_RAM_END ($B62C) too. A ring menu or full-screen redraw open while player 2
; takes or hands over the Dog settles at the next room enter (Two.ctx reset). A press shorter than a lag frame can go unseen.

; Who acts (Two.ctx), and the player of the character party_tick drives (Two.who): a player, or 0 for nobody in particular. Even, so
; that a player's value minus 2 is the offset of its word in the per-player settings tables.
PLAYER_1 = 2
PLAYER_2 = 4
PLAYERS = PLAYER_1|PLAYER_2 ; eor a player with it: the other one
PAD_ROW_2 = PLAYER_2-PLAYER_1 ; offset of player 2's word in a table with a word per player (AI_BUTTON, CAMERA_BUTTON)
if !P2_STEP_ON
ARMED = 1               ; Two.armed: it walked to where it stands
FIELD_BOY = 0           ; Two.latch/armed/last_x/last_y pairs: the Boy's, then the Dog's
FIELD_DOG = 2
endif
HOLDS_TAKEN = 1        ; Two.ai_holds_p2: the frame after player 2 takes the own character, the AI still holds a waypoint
if !RINGS || !FIRST_IS_DOG
RULE_ROW = 4            ; a rule table: a row per player, a word per character
endif
if !RINGS
RULE_PARTNER = 2        ; a row's second word: the partner's ring button
endif

; Ours, in WRAM the game never touches (OUR_RAM, evermore.asm); the game's boot clears it, so every word starts as 0.
struct Two OUR_RAM
    .held1: skip 2          ; player 1's pad: held
    .unused1: skip 2        ; held and not yet used up
    .held2: skip 2          ; player 2's pad: held
    .unused2: skip 2        ; held and not yet used up
    .ctx: skip 2            ; who acts: PLAYER_1, PLAYER_2, or 0 for both pads merged
    .busy: skip 2           ; not 0: the NMI leaves every pad word alone (set_ctx, let_go, p2_takes, field_pads and party_tick hold it
                            ; while they swap whose pad the words are: inc, note_used, load, dec)
    .p2: skip 2             ; player 2's character, 0 while the AI plays it
    .ai_holds_p2: skip 2    ; not 0: the AI still holds a waypoint for player 2's character (the frame after player 2 takes it);
                            ; player 2's next played frame releases it (party_tick)
    .p2_ai: skip 2          ; not 0: player 2 handed the own character to the AI; 0: player 2 plays it, from the first field frame with two pads in
    .ai1: skip 2            ; not 0: player 1 handed the own character to the AI, which follows player 2's (or, leading, as both AI's)
    .read2: skip 2          ; pad 2 as read this frame
    .used_up: skip 2        ; note_used: the buttons the game used up
    .who: skip 2            ; the player of the character party_tick drives
if !OWN_SCRIPTS
    .scene_lead: skip 2     ; the character a scene put in control (player_control, opcode $98), a door opener (room_leader), or room_script's leader
                            ; (`active` while it leads, script_active)
    .talker: skip 2         ; who just pressed B at a person, sign or pot, or WALKED_IN, until the script that starts takes it (slot_new)
endif
if !P2_STEP_ON
    .latch: skip 4          ; STEP_BOX of the Boy and of the Dog, while both play
    .armed: skip 4          ; 0: came into the box other than by walking; it starts nothing until left
    .last_x: skip 4         ; where the Boy and the Dog were a frame ago
    .last_y: skip 4
    .box: skip 2            ; the script of the step-on box found (step_box_find)
    .finding: skip 2        ; not 0: step_on_trigger_search only finds the box (step_found)
endif
if !OWN_RINGS || !RINGS
    .open_boy: skip 2       ; Two.ctx of who asked for the Boy's ring
    .open_dog: skip 2       ; ... for the Dog's
    .rings_before: skip 2   ; RING_REQUESTS before the control code ran, to tell its new requests
endif
if !RINGS || !PARTNER
    .rings_new: skip 2      ; the ring requests the control code just made
endif
if !ONE_AT_A_TIME
    .partner_ctx: skip 2    ; partner_acts: the partner's player
endif
if !LAYOUT
    .raw_held: skip 2       ; the pad before translation, held
    .raw_unused: skip 2     ; ... not yet used up
    .moved: skip 2          ; the translated buttons that were not used up yet
endif
if !SECOND_BOY_RING
    .ring_of: skip 2        ; whose menu is open, whoever steers it (BOY, DOG: the second boy); 0: none, or a script's (a shop)
    .first_place: skip 2    ; the first boy's Character.ring_place while the second's menu is open
endif
if !CAMERA
    .camera_two: skip 2     ; not 0: player 2 took the camera last (CAMERA_BUTTON); 0: player 1, as a session starts
endif
    .end:
endstruct
assert Two.end <= OUR_RAM_END, "Two runs past OUR_RAM_END"
; Who started each script and who pressed B for it: two words per slot, at the slot's own offset from OUR_SLOT_RAM, so the scheduler's slot address
; indexes it with no arithmetic; of the 1.5 KB that spans, only the 20 pairs at slot offsets are used.
SLOT_CTX = OUR_SLOT_RAM-SCRIPT_SLOTS
SLOT_PRESSER = 2            ; second word: which character pressed B, WALKED_IN for a step-on box, 0 for any other script
WALKED_IN = 1               ; no character's address: its player walked into a box (step_into)
assert SLOT_CTX+SCRIPT_RUN_LIST <= OUR_SLOT_RAM_END, "SLOT_CTX runs past OUR_SLOT_RAM_END"
if !OWN_THINGS
; Two boys: the second boy's own copies of what the game keeps once. second_rows pairs each with its place in the game. They
; are swapped while his player uses them; otherwise the game's places hold the first boy's, always while the game saves.
; Every field is there whatever the switches, so a save goes from one build to another.
struct Second SECOND_BOY_RAM
    .in: skip 2             ; which of his things are in the game's places, the first boy's here: MENU_THINGS, PURSE_THINGS
    .was_ring: skip 2       ; Second.in before an opening ring put in its boy's (second_ring_in)
    .was_menu: skip 2       ; Second.in before the save put in the first boy's (save_first)
    .left: skip 2           ; second_put: the bytes of the row left to swap
    .loaded: skip 2         ; not 0: second_load just took his things from the save loaded; the session start keeps them
    .kept: skip 2           ; the game's word a screen shows his in place of: WEAPON (skill_open), DOG_ATTACK_LEVEL (action_open)
    .things:                ; from here to .end: what is his, and what a save keeps (SecondSave)
    .weapon: skip 2         ; OWN_WEAPON: his weapon in hand as WEAPON (2·weapon), 0 until his player chooses one (second_weapon)
    .ring: skip 9           ; ALCHEMY_RING (ALCHEMY_RING_SLOTS; Asar takes no name here)
    .ingredients: skip 22   ; INGREDIENTS (INGREDIENT_COUNT)
    .consumables: skip 8    ; CONSUMABLES (CONSUMABLE_COUNT)
    .ammo: skip 1           ; OWN_WEAPON: his Bazooka's shell, as AMMO_SELECTED
    .formulas: skip 162     ; FORMULA_PROGRESS, FORMULA_LEVELS and INGREDIENTS_SPENT, one after the other (FORMULA_BOOK)
    .levels: skip 26        ; WEAPON_LEVELS (WEAPON_LEVELS_SIZE)
    .worn: skip 6           ; WORN_CHEST, WORN_HELM and WORN_GLOVE (WORN_SIZE); the collar is the Dog's thing
    .money: skip 12         ; MONEY (MONEY_SIZE): 24 bits a currency
    .end:
endstruct
; His things in battery RAM: a block per save slot from SECOND_SAVE_SRAM, written with the slot (save_second), taken back
; with it (second_load). The vanilla slot is never changed, so saves load in both directions; a slot saved without
; him (another ROM, a vanilla save) has a block whose .slot_sum does not match it, and he starts with nothing of his own.
SECOND_SAVE_MAGIC = $4332   ; "2C": the layout of Second.things; another layout needs another magic
SECOND_THINGS = Second.end-Second.things
struct SecondSave 0
    .magic: skip 2          ; SECOND_SAVE_MAGIC
    .slot_sum: skip 2       ; the save slot's checksum word when this block was written: the block belongs to that save
    .sum: skip 2            ; SECOND_SAVE_MAGIC plus every word of .things (second_block_sum)
    .things: skip 248       ; SECOND_THINGS (Asar takes no name here): Second.things to Second.end
    .end:
endstruct
assert SecondSave.end-SecondSave.things == SECOND_THINGS, "SecondSave.things holds Second.things..Second.end"
SECOND_SAVE_BLOCK = $200    ; a block's size
assert SECOND_SAVE_BLOCK == $200, "block_offset makes slot·2 into slot·$200 with one xba"
assert SecondSave.end <= SECOND_SAVE_BLOCK, "a SecondSave block fits its size"
assert SECOND_SAVE_SRAM+(4*SECOND_SAVE_BLOCK) <= SECOND_SAVE_SRAM_END, "four SecondSave blocks fit SECOND_SAVE_SRAM"
assert SECOND_SAVE_SRAM >= SAVE_SLOTS_END, "SECOND_SAVE_SRAM lies past the game's save slots"
assert Second.end <= SECOND_BOY_RAM_END, "Second runs past SECOND_BOY_RAM_END"
assert SECOND_THINGS&1 == 0, "the save copies Second.things by words"
assert Second.ingredients-Second.ring == ALCHEMY_RING_SLOTS, "Second.ring holds one alchemy ring"
assert Second.consumables-Second.ingredients == INGREDIENT_COUNT, "Second.ingredients"
assert Second.ammo-Second.consumables == CONSUMABLE_COUNT, "Second.consumables"
assert Second.levels-Second.formulas == FORMULA_BOOK, "Second.formulas"
assert Second.worn-Second.levels == WEAPON_LEVELS_SIZE, "Second.levels"
assert Second.money-Second.worn == WORN_SIZE, "Second.worn"
assert Second.end-Second.money == MONEY_SIZE, "Second.money"
endif
if !SECOND_BOY_SCREENS
struct SecondPage SECOND_PAGE_RAM
    .open: skip 2           ; not 0: his stats page is up, his records are in the Boy's places (page_swap)
    .attack: skip 2         ; his attack without his weapon: his page shows it with the weapon, as the Boy's does
    .weapon: skip 2         ; the first boy's WEAPON meanwhile
    .end:
endstruct
assert SecondPage.end <= SECOND_PAGE_RAM_END, "SecondPage runs past SECOND_PAGE_RAM_END"
endif

if !P2_STEP_ON
JUMP = 32               ; pixels in one frame: a script moved it
endif

if !OWN_SCRIPTS
if !SECOND_BOY_TALKS
LED_BY_SCENE = 1         ; Two.scene_lead: set in both characters' addresses, cleared for one that leads because of a door
assert BOY&DOG&LED_BY_SCENE == 1, "both characters' addresses are odd"
endif
endif

; Each character's buttons reach the game: pads_in / pads_out (NMI), field_pads (field).
; Both in, player 2's takes over via Two.p2; alone, the game's words stay untouched.

; Replaces `lda.w PAD_HELD : eor.w PAD_UNUSED` at $80:847A. Busy: carry set skips the update (a lag frame; only a press
; shorter than it is lost). Both in: saves used bits, loads player 1's words, pads_out keeps them. Alone: untouched.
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

; Replaces `sta.w PAD_HELD : and.w PAD_UNUSED` at $80:84A0 (A = pad 1 read; game stores A to PAD_UNUSED next).
; Reads pad 2 every frame; both in: keeps player 1's words and loads the actor's (load_ctx). Keeps X, Y.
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
    lda.w Two.ai1     ; player 1 gave the own character to the AI as well: both follow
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
    ; Player 1's handed to the AI (Two.ai1): the AI walks it, leading or not (player 2's left out, a scene holding it,
    ; a scene's swap): only player 1's AI button takes it back.
    lda.w Two.ai1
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
    lda.w Two.ai1     ; player 1's handed to the AI stops at 100 %, as the game's partner, leading or not
    beq charge_who
    cpy.w Two.p2
    bne charge_limited
charge_who:
    cpy.w LEADER
    beq charge_free
    lda.w Two.p2
    beq charge_limited
    lda.w Two.ai_holds_p2      ; the AI holds player 2's character only the frame after player 2 takes it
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
; Where the partner's button is decided: X = the player who steers, Y = the Two.open_ word of the ring it asks for.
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
    txa
    clc
    adc.w #RULE_ROW
    tax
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
    lda.l RING_RULE+RULE_PARTNER,x
    jsr ring_request
else
if !PARTNER
    ; Game's own ring mapping, with PARTNER_RING deciding the partner's button.
    sta.w Two.rings_new
    ldx.w Two.ctx
    ldy.b ENTITY
    cpy.w #DOG
    beq ring_game_dog
    bit.w #RING_BOY
    beq ring_game_boy_partner
    stx.w Two.open_boy
ring_game_boy_partner:
    lda.w #RING_DOG
    ldy.w #Two.open_dog
    bra ring_game_partner
ring_game_dog:
    bit.w #RING_DOG
    beq ring_game_dog_partner
    stx.w Two.open_dog
ring_game_dog_partner:
    lda.w #RING_BOY
    ldy.w #Two.open_boy
ring_game_partner:
    bit.w Two.rings_new
    beq ring_ruled
    pha
    jsr partner_ring
    bcc ring_game_drop
    cmp.w #PARTNER_STEERS
    pla                     ; preserves Carry from cmp.w #PARTNER_STEERS
    bcc ring_game_store
    txa
    eor.w #PLAYERS
    tax
ring_game_store:
    txa
    sta.w 0,y
    rts
ring_game_drop:
    pla
    trb.w RING_REQUESTS
    rts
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
endif
ring_ruled:
    rts
endif

if !PARTNER
; What the partner button does: A = PARTNER_RING for who acts, carry set when it opens a ring menu at all.
; With the AI playing either character, or nobody acting (a menu a scene opens), who pressed steers, as in the game. Any DB,
; keeps X and Y.
partner_ring:
    lda.l WRAM+Two.p2
    beq partner_ring_free
    lda.l WRAM+Two.ai1
    bne partner_ring_free
if !FIRST_IS_DOG
    phx
    jsr actor_index
else
    lda.l WRAM+Two.ctx
    beq partner_ring_free   ; nobody: the table has no row for it
    phx
    sec
    sbc.w #PLAYER_1
    tax
endif
    lda.l PARTNER_RING,x
    plx
    cmp.w #PARTNER_WHO_PRESSED ; carry set: allowed
    rts
partner_ring_free:
    lda.w #PARTNER_WHO_PRESSED
    sec
    rts

; In an open ring the partner button changes to the other character's. Replaces `lda RING_FLAGS : bit #RING_NO_PARTNER`
; at $8E:AE59; Z clear: not now.
ring_switch:
    jsr partner_ring
    bcc ring_stays
    lda.l WRAM+RING_FLAGS
    bit.w #RING_NO_PARTNER
    rtl
ring_stays:
    lda.w #1                ; Z clear: partner button stays disabled
    rtl

; The change itself. Replaces `jsl joypad_acknowledge_or_clear_buttons` (uses up the buttons A) at $8E:AE79: the menu may
; come with its player. A is dead on return.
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
    lda.w Boy.flags
    bit.w #CHAR_NOT_FREE
    bne ring_no_request
    lda.w #RING_BOY
    tsb.w RING_REQUESTS
    lda.w Two.who
    sta.w Two.open_boy
ring_no_request:
    rts
endif

if !OWN_RINGS
; Hooked at the entry of ring_menu_open, which the game calls in the two places that open a ring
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
if !SECOND_BOY_RING
    lda.w RING_CALLER
    jsr menu_enter
endif
if !OWN_THINGS
    phx                     ; the game's callers may pass X
    jsr second_ring_in      ; the ring builds its items from the game's places as it opens
    plx
endif
    plb
    jsl ring_open_game
if !SECOND_BOY_RING
    %call_keeping_regs(menu_leave)
endif
if !OWN_THINGS
    %call_keeping_regs(second_ring_out) ; every way out (a cast too: ring_close unwinds to the stack it saved) comes back here
endif
    bra ctx_none
ring_open_game:         ; the two instructions the hook took, then the game's routine goes on; its rtl comes back here
    lda.w SCREEN_BRIGHTNESS
    bit.w #INIDISP_FORCED_BLANK
    jml ring_menu_open+6
endif

; ---------------------------------------------------------------- scripts

if !OWN_SCRIPTS
; Hooked at the entry of reset_per_room_state: entering a room, the opcode that loads one, and the room drawn again
; after a full-screen ring menu. A new room starts with nobody acting, whoever opened the door: both pads answer
; its enter script, and `active` is who leads into the room (room_leader).
room_enter:
    jsl room_reset_game
if !P2_STEP_ON
    php
    rep #$20            ; the game's routine may return with A 8 bits
    lda.w #0
    sta.l WRAM+Two.armed+FIELD_BOY ; Two.latch is cleared by step_present outside a box or overwritten on a new box
    sta.l WRAM+Two.armed+FIELD_DOG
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
    beq slot_new_nobody
    lda.w Two.talker      ; B or a step-on box started it: its `active` is who pressed B or walked in (script_active)
    bne slot_new_stamped
    lda.w SCRIPT_BUSY
    beq slot_new_stamped    ; the field starts it, neither by B nor by a box: no mark
    ldy.b SCRIPT_SLOT       ; a script calls or starts it (a talk's "hold `active`" is a script of its own): the same presser
    lda.w SLOT_CTX+SLOT_PRESSER,y
slot_new_stamped:
    sta.w SLOT_CTX+SLOT_PRESSER,x      ; a slot is SCRIPT_SLOT_SIZE bytes on: the word after its player is its own
    stz.w Two.talker
endif
    lda.w #SLOT_RUNS
    sta.w ScriptSlot.state,x
    rtl
if !OWN_SCRIPTS
slot_new_nobody:            ; nobody acts: a room's enter script has no presser (A = 0) ...
    lda.w Two.p2
    beq slot_new_out
    lda.w #0
    bra slot_new_stamped
slot_new_out:               ; ... but once player 2 handed the character over, every script runs as nobody's: the one that calls
    lda.w SCRIPT_BUSY       ; still knows its player and presser
    beq slot_new_stamped
    ldy.b SCRIPT_SLOT
    lda.w SLOT_CTX,y
    sta.w SLOT_CTX,x
    lda.w SLOT_CTX+SLOT_PRESSER,y
    bra slot_new_stamped
endif
endif

if !OWN_SCRIPTS
; Around one script's turn in the scheduler ($8C:D011, $8C:D01B). Up to 20 a frame, most of a waiting script nobody started: the
; pads are swapped only for another player than the one who acts. DB=7E.
slot_turn:
    stx.b RUN_INDEX
    sty.b SCRIPT_SLOT
    lda.w SLOT_CTX,y
    cmp.w Two.ctx
    beq slot_turns
    lda.w Two.p2
    beq slot_turns      ; alone: every script reads pad 1, as in the game
    lda.w SLOT_CTX,y
    jsr switch_ctx
if !P2_STEP_ON
    jsr latch_load      ; the area word is its own player's (nobody's scripts have the one step_on left)
endif
slot_turns:
    rtl
if !OWN_THINGS
; Replaces `lda.w $0000,y : sta.b SCRIPT_PC`, the one way to a script's next command ($8C:D09C; Y = its slot; a waiting script does
; not come here): one the second boy's player started (a chest, a talk) has his bag and purse. DB=7E; A and X are free.
slot_runs:
    jsr script_is_his
    lda.w #0
    rol a
    asl a                   ; carry set: PURSE_THINGS
    jsr second_put
    lda.w ScriptSlot.pc,y   ; the two instructions the hook took: where the script goes on
    sta.b SCRIPT_PC
    rtl

; Carry set: the script running deals in the second boy's things: his B started it (also when his player gave him to the AI
; at once and Two.p2 is 0), or it is nobody's B and he acts. Keeps X and Y. DB=7E.
script_is_his:
    phx
    ldx.b SCRIPT_SLOT
    lda.w SLOT_CTX+SLOT_PRESSER,x
    plx
    cmp.w #DOG
    beq script_his_boy
    jmp second_boy_acts
script_his_boy:
    jmp dog_looks_like_boy
endif
slot_done:
if !OWN_THINGS
    lda.w Second.in
    beq slot_done_things
    lda.w #0
    jsr second_put      ; the first boy's things back
slot_done_things:
endif
    lda.w Two.ctx
    beq slot_done_alone
    lda.w Two.p2
    beq slot_done_alone
    lda.w #0
    jsr switch_ctx
if !P2_STEP_ON
    jsr latch_load
endif
slot_done_alone:
    ldx.b RUN_INDEX
    inx
    inx
    rtl
endif

if !OWN_SCRIPTS || !LOOT || !LOOTER_BENDS_DOWN || !P2_STEP_ON || !SECOND_BOY_CASTS || !OWN_THINGS || !SECOND_BOY_RING || !SECOND_BOY_SCREENS || !FIRST_IS_DOG
if !LOOT_HANDOVER
; A = the looter: the character a loot script means (`actor`: who opened it), unless player 1's AI button handed player 1's
; to the AI before the script asked "is it the Boy?": then the other one, as the game's own Select makes it in that window.
; For the Dog that is the empty pickup, the item staged and the container shut: the game's glitches keep working. Only one
; frame can do it: from the next the script holds who opened it, which ai_buttons refuses.
; Keeps X and Y; any DB; ends on A's flags.
loot_actor:
    jsr actor
if !FIRST_IS_DOG
    cmp.w #DOG
else
    cmp.w #BOY
endif
    bne loot_actor_done     ; player 2's opened it: Two.ai1 is not about it
    lda.l WRAM+Two.ai1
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
    and.w #ALL_BITS         ; restores Z=1 when A is 0 after cmp.w #BOY (operand_inactive branches on beq)
    rts
else
loot_actor:             ; without !LOOT_HANDOVER: who opened it (falls through)
endif
if !LOOT || !LOOTER_BENDS_DOWN
; A = whose B opened the container: the one its script holds, bends down and lets go. Not loot_actor: the script asks at
; each of these, and an AI button pressed in between must not make it let go of somebody else (the held one would stay held).
; Keeps X and Y; any DB.
loot_opener:
if !OWN_SCRIPTS
    phx
    ldx.b SCRIPT_SLOT
    lda.l WRAM+SLOT_CTX+SLOT_PRESSER,x ; note_talker's mark
    plx
    cmp.w #WALKED_IN+1      ; 0 or WALKED_IN: nobody pressed B
    bcs loot_opener_done
endif
    jmp actor
if !OWN_SCRIPTS
loot_opener_done:
    rts
endif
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
; Who is `active` to a script (`inactive` is the other); first match wins:
;   1. loot script: opener (loot_actor); 2. player 2 not played: leader;
;   3. B talk/sign/pot: presser (handed over before first ask: the other); a step-on box: who walked in;
;   4. room Select script (pyramid): starter;
;   5. scene control ($98) or door opener (room_leader) while leading;
;   6. player 2 if player 1 is out (PARTY_UNAVAILABLE); 7. player 1.
; Pads and partner's ring button use `actor`. A = char (Z set if 0), keeps X/Y, any DB.
script_active:
    jsr in_loot_script
    bcc script_active_rule
    jmp loot_actor
script_active_rule:
    lda.l WRAM+Two.p2
    beq script_active_leader
    phx
    ldx.b SCRIPT_SLOT
    lda.l WRAM+SLOT_CTX+SLOT_PRESSER,x ; 3: who pressed B, WALKED_IN, or 0 for any other script
    plx
    cmp.w #0
    beq script_active_unstamped
    cmp.w #WALKED_IN
    bne script_active_talk
    jmp actor               ; the slot's player acts during its turn: the character that walked in
script_active_talk:
if !FIRST_IS_DOG
    cmp.w #DOG
else
    cmp.w #BOY
endif
    bne script_active_done  ; rule 2 already returned LEADER if player 2 was handed over
    pha
    lda.l WRAM+Two.ai1      ; B talks/signs/pots flip even when !LOOT_HANDOVER is 0: active follows who holds control, as vanilla Select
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
    jmp actor               ; 4
script_active_scene:
    lda.l WRAM+Two.scene_lead
    beq script_active_p1
if !SECOND_BOY_TALKS
    ora.w #LED_BY_SCENE
endif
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
    jsr loot_test       ; the four loot checks answer by LOOT_RULE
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
if !SECOND_BOY_TALKS
    bne on_dog_done
    jsr second_boy_talks
    lda.w #0
    rol a               ; his talk: not the Dog
on_dog_done:
endif
    rtl
endif

if !SECOND_BOY_TALKS
; A script the second boy's B started asks who talks to it: "active == boy", "active == dog", "is the camera on the Dog".
; His record is the Dog's, so he would get the Dog's lines, and no teacher would teach him. He is a Boy: between the two
; characters' records those questions get the other answer. The operands stay his record, so the script holds and faces him.

; Replaces `cmp.b ARG : bne .no : lda.w #1` in the script operator `==` ($8C:EB3E): A = the left value, ARG the right;
; returns A = 1 if equal, else 0, which the game's own lines store.
script_equal:
    cmp.w #BOY
    beq equal_character
    cmp.w #DOG
    bne equal_asked
equal_character:
    pha
    jsr second_boy_talks
    bcc equal_as_is
    jsr names_second_boy    ; there `boy` is his record already
    bcs equal_as_is
    pla
    eor.w #OTHER
    bra equal_asked
equal_as_is:
    pla
equal_asked:
    eor.b ARG
    beq equal_yes
    lda.w #0
    rtl
equal_yes:
    inc a
    rtl

; Replaces `jsl entity_unfreeze_mobilize` in the script command unfreeze ($8C:DB15), ENTITY = whom. A talk that led the Boy about (an
; inn) ends with `unfreeze(active)`: for the game that is the Boy. In the second boy's talk it is him, so the first boy goes free too.
unfreeze_asker:
    jsl entity_unfreeze_mobilize
    lda.b ENTITY
    cmp.w #DOG
    bne unfreeze_done
    jsr second_boy_talks
    bcc unfreeze_done
    pha
    lda.w #BOY
    sta.b ENTITY
    jsl entity_unfreeze_mobilize
    pla
    sta.b ENTITY
unfreeze_done:
    rtl

; Replaces `lda.l animate_id_records,x` in the script commands animate and animate_and_wait ($8C:E13C): X = the animation's number,
; Y = whom; returns A = its record. Scenes name the poodle's, the wolf's, the greyhound's and the toaster's own poses; the second
; boy takes the Boy's instead: mostly the one the same scenes give the Boy beside him, or he stands. Looking like the Boy
; throughout, he also stays one for dog_looks_like_boy. Not in the list: $0046, $004E and $0062, the Dog's leap, tumble and
; walk whose steps carry him where the scene wants him; no Boy's pose moves so far, so
; there he is still seen as a dog.
second_boy_poses:
    cpy.w #DOG
    bne poses_record
    jsr dog_looks_like_boy
    bcc poses_record        ; a real Dog or a creature: its own poses
    phx
    txa
    ldx.w #POSES_END-POSES-PoseMap.end
poses_find:
    cmp.l POSES+PoseMap.dog,x
    beq poses_found
    dex                     ; step back one PoseMap row (4 bytes) without touching A
    dex
    dex
    dex
    bpl poses_find
    plx                     ; not one of the Dog's: restore original anim id
poses_record:
    lda.l animate_id_records,x
    rtl
poses_found:
    lda.l POSES+PoseMap.boy,x
    plx
    tax
    bne poses_record
    lda.l WRAM+DogStats.anims ; he stands
    rtl
struct PoseMap 0
    .dog: skip 2
    .boy: skip 2
    .end:
endstruct
POSES:                      ; the Dog's pose, the Boy's (0: he stands)
    dw DOG_ASLEEP, BOY_ASLEEP
    dw DOG_ASLEEP_2, BOY_ASLEEP
    dw DOG_ASLEEP_3, BOY_ASLEEP
    dw DOG_FALLS, BOY_FALLS
    dw DOG_FALLS_2, BOY_FALLS
    dw DOG_FALLS_3, BOY_FALLS
    dw DOG_FALLS_4, BOY_FALLS
    dw DOG_FALLS_5, BOY_FALLS
    dw DOG_FALLS_6, BOY_FALLS
    dw DOG_FALLS_7, BOY_FALLS
    dw DOG_LANDS, BOY_LANDS
    dw DOG_WHIRLS, BOY_WHIRLS
    dw DOG_TELEPORTS, BOY_TELEPORTS
    dw DOG_STICK, BOY_BENDS
    dw DOG_STICK_2, BOY_RISES
    dw DOG_BARKS, BOY_BENDS
    dw DOG_BARKS_2, BOY_BENDS
    dw DOG_SITS, 0
    dw DOG_SITS_2, 0
    dw DOG_SITS_3, 0
    dw DOG_DUCKS, 0
    dw DOG_STANDS, 0
    dw DOG_STANDS_2, 0
    dw DOG_STANDS_3, 0
    dw DOG_TOASTER, 0
    dw DOG_TOASTER_2, 0
    dw DOG_TOASTER_3, 0
    dw DOG_TOASTER_4, 0
    dw DOG_HURT, 0
    dw DOG_EATS, 0
POSES_END:

; Carry set: the script running is one the second boy's B started, or one of the room he leads into (room_leader). Not the
; loot scripts (they ask who may loot, loot_test), and not where a scene left him alone: there the Dog's part is his. Any
; DB; A and X are free.
second_boy_talks:
    jsr in_loot_script
    bcs talks_not
    lda.l WRAM+Two.p2
    beq talks_not
    ldx.b SCRIPT_SLOT
    lda.l WRAM+SLOT_CTX+SLOT_PRESSER,x
    bne talks_presser
    lda.l WRAM+Two.scene_lead   ; nobody's B: the room's own scripts, after he opened its door
    cmp.w #DOG&~LED_BY_SCENE
    bne talks_not
    lda.l WRAM+LEADER
talks_presser:
    cmp.w #DOG
    bne talks_not
    lda.l WRAM+PARTY_UNAVAILABLE
    and.w #BOY_UNAVAILABLE
    bne talks_not
    jmp dog_looks_like_boy
talks_not:
    clc
    rts

; Carry set: `boy` is the second boy here: his B started the script, and it is one that asks "is it the Boy?" and then holds,
; turns and poses `boy` alone. Scenes that also name the Dog stay as they are: there each boy has his own place. Nor the two finds of
; a weapon (rooms $14 and $46, left outside BOY_SCRIPTS): the first boy gets it in hand, so he shows it. Any DB; A is free, keeps X and Y.
names_second_boy:
    phx
    jsr second_boy_talks
    bcc names_done
    ldx.w #BOY_SCRIPTS_END-BOY_SCRIPTS-ScriptRange.end
names_find:
    lda.b SCRIPT_PC+2
    and.w #$00FF
    cmp.l BOY_SCRIPTS+ScriptRange.bank,x
    bne names_next
    lda.b SCRIPT_PC
    cmp.l BOY_SCRIPTS+ScriptRange.from,x
    bcc names_next
    cmp.l BOY_SCRIPTS+ScriptRange.to,x
    bcc names_found
names_next:
    txa
    sec
    sbc.w #ScriptRange.end
    tax
    bpl names_find
    clc
    bra names_done
names_found:
    sec
names_done:
    plx
    rts
BOY_SCRIPTS:                ; script ranges from evermore-script.asm (from, to exclusive, bank)
    %script_range(SCRIPT_TALK_BOY_1, SCRIPT_TALK_BOY_1_END)
    %script_range(SCRIPT_TALK_BOY_2, SCRIPT_TALK_BOY_2_END)
    %script_range(SCRIPT_PYRAMID_FIND, SCRIPT_PYRAMID_FIND_END)
    %script_range(SCRIPT_LEVER_07, SCRIPT_LEVER_07_END)
    %script_range(SCRIPT_LEVERS_05, SCRIPT_LEVERS_05_END)
    %script_range(SCRIPT_FORMULAS_14, SCRIPT_FORMULAS_14_END)
    %script_range(SCRIPT_LEVERS_12, SCRIPT_LEVERS_12_END)
    %script_range(SCRIPT_LEVER_13, SCRIPT_LEVER_13_END)
    %script_range(SCRIPT_FIND_00, SCRIPT_FIND_00_END)
    %script_range(SCRIPT_COUNTER_46, SCRIPT_COUNTER_46_END)
BOY_SCRIPTS_END:
endif

if !LOOT
; Carry set when the script is at the "is it the Boy?" of one of the four loot scripts; then A is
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
    cmp.w #LOOT_ASKS_BOY_4&$FFFF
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

if !LOOT
if !FIRST_IS_DOG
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
else
; X = LOOT_RULE word offset for character A (0: Boy, 2: Dog).
index_of:
    ldx.w #0
    cmp.w #DOG
    bne index_of_done
    ldx.w #2
index_of_done:
    rts
endif
else
if !FIRST_IS_DOG
; X = a rule table's row (RULE_ROW a player) and word (2 for the Dog) of who acts.
actor_index:
    jsr actor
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
endif

if !LOOTER_BENDS_DOWN || !SECOND_BOY_TALKS
; The script value `boy`, where it stands for who asked: "animate boy, loot" means who opened the container, when that one has
; the Boy's pictures (LOOTER_BENDS_DOWN), and in the BOY_SCRIPTS the second boy (names_second_boy). Replaces `lda $0F3E : sta $02`.
operand_boy:
if !LOOTER_BENDS_DOWN
    jsr in_loot_script
    bcc operand_boy_asker
    lda.b SCRIPT_PC
    cmp.w #LOOT_ANIMATES_BOY&$FFFF
    beq operand_boy_opener
    cmp.w #LOOT_ANIMATES_BOY_4&$FFFF
    bne operand_the_boy
operand_boy_opener:
    jsr loot_opener
    bra operand_boy_set
operand_boy_asker:
endif
if !SECOND_BOY_TALKS
    jsr names_second_boy
    bcc operand_the_boy
    lda.w #DOG
    bra operand_boy_set
endif
operand_the_boy:
    lda.l WRAM+BOY_PTR
operand_boy_set:
    sta.b ARG
    rtl
endif

if !SECOND_BOY_WEAPON || !SECOND_BOY_CASTS || !SECOND_BOY_TALKS || !OWN_THINGS || !SECOND_BOY_RING || !SECOND_BOY_SCREENS || !SECOND_BOY_GAME_OVER
; ---------------------------------------------------------------- the second boy
; Two boys: the second one lives in the Dog's records with the Boy's pictures (!DOG_IS_A_BOY). He holds the Boy's weapon,
; and a formula is cast by the boy whose menu it is. While the Dog's place shows a real Dog or a creature, none of this acts.

; Carry set: the Dog's place is the second boy's: his form names the Boy's marker (dog_load_form writes it, nothing else does),
; whatever picture a scene shows him in. Any DB; A is free.
dog_looks_like_boy:
    lda.l WRAM+DOG_MARKER
    cmp.w #BOY_MARKER&$FFFF
    bne looks_not
    lda.l WRAM+DOG_MARKER+2 ; its bank
    and.w #$00FF
    cmp.w #BOY_MARKER>>16
    bne looks_not
    sec
    rts
looks_not:
    clc
    rts
endif

if !SECOND_BOY_GAME_OVER
; The game ends when the Boy dies, whoever else lives; a dead Dog gets up after a while and walks on without HP.
; Replaces `jsl entity_clear_all_particle_effect_slots` in the death command, on its way for the two characters ($90:8546):
; Y = who died. The game notes a dead Boy in FALLEN after it, and the next field frame plays the game over; the second boy
; is noted here. A real Dog or a creature is not. Keeps Y; the command reloads A.
second_boy_dies:
    jsl entity_clear_all_particle_effect_slots
    cpy.w #DOG
    bne dies_done
    jsr dog_looks_like_boy
    bcc dies_done
    sty.w FALLEN
dies_done:
    rtl
endif

if !SECOND_BOY_CASTS || !OWN_THINGS || !SECOND_BOY_RING || !SECOND_BOY_SCREENS
; Carry set: the second boy's menu is open, whoever steers it; with no menu open, a player acts (Two.ctx) and plays the
; second boy (`actor`). Any DB; A is free.
second_boy_acts:
if !SECOND_BOY_RING
    lda.l WRAM+Two.ring_of
    bne acts_for
endif
    lda.l WRAM+Two.p2
    beq menu_his_not          ; player 2 out: the game's one player, whoever leads
    lda.l WRAM+Two.ctx
    beq menu_his_not          ; nobody in particular (a room's enter script)
    jsr actor
acts_for:
    cmp.w #DOG
    bne menu_his_not
    jmp dog_looks_like_boy  ; a real Dog has no formulas and no bag

; Carry set: as second_boy_acts, and he is free (no script holds him, CHAR_NOT_FREE) and in (no scene left him out,
; DOG_UNAVAILABLE). Otherwise the first boy's ring and casts stand, as in the game. Any DB; A is free.
second_boy_menu:
    jsr second_boy_acts
    bcc menu_his_done
if !SECOND_BOY_RING
    lda.l WRAM+Two.ring_of  ; his menu is open: the game asked whether he is free
    bne menu_his_done
endif
    lda.l WRAM+Dog.flags
    and.w #CHAR_NOT_FREE
    bne menu_his_not
    lda.l WRAM+PARTY_UNAVAILABLE
    and.w #DOG_UNAVAILABLE
    bne menu_his_not
    sec
    rts
menu_his_not:
    clc
menu_his_done:
    rts
endif

if !SECOND_BOY_WEAPON
; He carries the Boy's weapon: the animations of the weapon in hand (boy_load_weapon, or the unarmed ones) go from the
; Boy's stats record into the Dog's, where dog_load_form put the act's form. With SECOND_BOY_COLORS the colours too
; (the weapon's palette, or a script's), loaded when they change. Only while the Dog's place shows one of the Boy's
; pictures: a real Dog (an act left as a creature, or !DOG_IS_A_BOY off) keeps its own. Also while the AI plays him (field_pads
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
    lda.w BoyStats.range
    sta.w DogStats.range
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
    jsr second_ammo_entry
    tax
    lda.l weapon_entries,x  ; its record, in WEAPON_RECORDS' bank
    tax
    %weapon_look(DogStats)
if !SECOND_BOY_COLORS
    lda.w SCRIPT_PALETTE    ; as boy_load_weapon: a script's palette (a dark room) wins, else the weapon's
    beq arms_own_palette
    clc
    adc.w #PALETTE_BOY_WEAPONS
    jmp arms_palette
arms_own_palette:
    lda.l WEAPON_RECORDS+WeaponRecord.palette,x
    jmp arms_palette
else
    rts
endif
endif

if !SECOND_BOY_PAINT
; ---------------------------------------------------------------- the second boy's own colours
; Both boys wear the same palettes, one per kind of weapon: colours 1-11 the boy, 12-14 the weapon. So his own cannot be written into
; the ROM's palettes; they go over the copy load_sprite_palette keeps of his slot, and what reads his
; colours again (the low-HP flash, a status effect) has its operands changed to read that copy.

; Replaces `jsl sprite_tile_vram_dma_enqueue` in load_sprite_palette ($90:CFB1), which has just copied the palette into work RAM.
; A = the palette, X = the slot's offset. One of the Boy's palettes in the Dog's slot is the second boy's: colours 1-11 become
; his act's, and the slot is uploaded from the copy. A script's palette (a dark room) stays, as the first boy's. Keeps X.
second_boy_colors:
    cpx.w #SPRITE_SLOT_DOG
    bne colors_as_loaded
    cmp.w #PALETTE_BOY
    bcc colors_as_loaded
    cmp.w #PALETTE_BOY_END
    bcs colors_as_loaded
    phx
    tay                     ; the palette, should his act have no colours
    lda.l WRAM+DOG_FORM_INDEX
    tax
    lda.l SECOND_COLORS_BY_FORM,x
    bmi colors_none
    tax                     ; his act's row of SECOND_COLORS
    %push_db(DB_WRAM)
    ldy.w #0
colors_copy:
    lda.l SECOND_COLORS,x
    sta.w SPRITE_COLORS_DOG,y
    inx
    inx
    iny
    iny
    cpy.w #11*2             ; colours 1-11: the boy
    bcc colors_copy
    plb
    %long_ptr(LONG_PTR, WRAM+SPRITE_COLORS_DOG)
    lda.w #CGRAM_COLORS_DOG
    sta.b CGRAM_TO
    ldx.w #15*2             ; colours 1-15
    jsl cgram_palette_dma_enqueue_or_immediate
    plx
    rtl
colors_none:
    tya
    plx
colors_as_loaded:
    jml sprite_tile_vram_dma_enqueue
endif

; A = the weapon in the second boy's hand (2·weapon): his own, or the first boy's while he mirrors it; 0: none, or the Dog's place
; shows a real Dog. Any DB; keeps X and Y; ends on A's flags.
second_holds:
    jsr dog_looks_like_boy
    bcc holds_none
if !OWN_WEAPON
    jsr second_weapon_found ; 0 while he mirrors the first boy's
    bne holds_done
endif
    lda.l WRAM+WEAPON
holds_done:
    rts
holds_none:
    lda.w #0
    rts

; His strikes hit with the weapon in his hand. Every attack takes its power from the attacker's stats record (+$19, the
; attack) in scale_damage_by_stamina, before the charge scales it. The Boy's attack holds his weapon's power
; (character_defense_and_buff_rebuild adds WeaponRecord.attack, a quarter of it again for school 0: $8F:8485-$8F:84B4); the
; Dog's has no weapon in it (companion_stats_scaling_and_form_rebuild). So for the Dog's character while his place shows the
; second boy, the weapon he holds (second_boy_arms gives him its look) is added here, as the Boy's is there. Nothing is
; stored, so the Dog's own attack, its level and the Atlas stay the game's; a sum past $FFFF stays $FFFF. With the Bazooka in
; hand a strike adds BAZOOKA_STRIKE, as the Boy's (BAZOOKA_BASE_ATTACK_POWER, $8F:8465); its shells have their own power (shell_power).
; Replaces `lda.w Character.stats,x : tax : lda.l StatsBank.attack,x` at $8F:C03E. X = the attacker's
; character record, Y kept, DB the game's (the record is read as the game reads it); A = the power; X is free (the game's
; plx follows).
weapon_power:
    lda.w Character.stats,x
    cpx.w #DOG
    bne power_game
    pha
    jsr second_holds
    beq power_game_pull     ; unarmed, or a real Dog: the Dog's own strike
    cmp.w #WEAPON_BAZOOKA
    beq power_bazooka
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
power_sum:
    plx                     ; the Dog's stats record
    clc
    adc.l StatsBank.attack,x
    bcc power_done
    lda.w #ALL_BITS         ; the Atlas glitch's attack plus a weapon: the most, not a wrap to a weak hit
power_done:
    rtl
power_bazooka:
    lda.w #BAZOOKA_STRIKE
    bra power_sum
power_game_pull:
    pla
power_game:
    tax
    lda.l StatsBank.attack,x
    rtl

; The Bazooka's shells take their power from the Boy's attack, which is the shell's while he holds it ($8F:847C). One the second boy
; fired has his shell's. Replaces `lda.w BoyStats.attack : sta.w Projectile.power,y` in the set-up of such a projectile
; ($90:DD58); Y = the projectile. DB=7E; X is free (the game loads it next), keeps Y.
shell_power:
    lda.w Projectile.thrower,y
    cmp.w #DOG
    bne shell_of_boy
    jsr second_holds
    cmp.w #WEAPON_BAZOOKA
    bne shell_of_boy        ; he let it go since
if !OWN_WEAPON
    jsr second_weapon_found ; 0 while he mirrors the first boy's
    beq shell_of_boy
    jsr second_ammo_entry
    tax
    lda.l weapon_entries,x
    tax
    lda.l WEAPON_RECORDS+WeaponRecord.attack,x
    bra shell_told
endif
shell_of_boy:
    lda.w BoyStats.attack
shell_told:
    sta.w Projectile.power,y
    rtl
endif

if !OWN_LEVELS
; Each boy levels the weapons by his own kills (Second.levels, a word a weapon as WEAPON_LEVELS). A kill counts through the
; attacker's own routine: the Boy's (weapon_mastery_skill_level_experience_tick) raises the weapon in his hand, the Dog's
; (combat_kill_milestone_event_trigger) DOG_ATTACK_LEVEL, which stays the Dog's: the second boy no longer raises it.

; Replaces `lda.w DOG_ATTACK_LEVEL : cmp.w #KILLS_FULL` in the Dog's ($8F:97C0): the second boy's kill runs the Boy's routine with
; his weapon and his levels, the "level up" text included. Returns the comparison for the game's `bpl` (counted, or full).
second_kill:
    jsr second_holds
    beq kill_dogs
    tax
    lda.l WRAM+BOY_CHARGE_MAX   ; the routine sets the first boy's: put back
    pha
    lda.w #1
    jsr kill_counts
    pla
    sta.l WRAM+BOY_CHARGE_MAX
    lda.w #KILLS_FULL
    bra kill_told
kill_dogs:
    lda.w DOG_ATTACK_LEVEL
kill_told:
    cmp.w #KILLS_FULL
    rtl

; Replaces `ldx.w WEAPON : cpx.w #WEAPON_BAZOOKA` at the start of the Boy's ($8F:973E): the first boy may kill while the second's
; script (a text) has the second boy's levels in the game's place. Zero flag set ends the game's routine (the Bazooka has no level).
first_kill:
    ldx.w WEAPON
    lda.l WRAM+Second.in
    and.w #MENU_THINGS
    beq first_kill_here
    lda.w #0
    jsr kill_counts
    ldx.w #WEAPON_BAZOOKA       ; counted
first_kill_here:
    cpx.w #WEAPON_BAZOOKA
    rtl

; A kill with weapon X counts for the first boy (A 0) or the second (1): the Boy's routine, past its first two instructions,
; with that boy's things in the game's places. Keeps Y and DB; A and X are free.
kill_counts:
    phy
    %push_db(DB_WRAM)
    ldy.w Second.in
    phy
    txy
    eor.w Second.in             ; the levels are MENU_THINGS: the purse stays as it is
    and.w #MENU_THINGS
    eor.w Second.in
    jsr second_put              ; keeps Y
    tyx
    cpx.w #WEAPON_BAZOOKA
    jsl weapon_mastery_skill_level_experience_tick+6
    pla
    jsr second_put
    plb
    ply
    rts

; A = the second boy's level with weapon X, while his levels are his copy; the Bazooka has none, as in the game (0). Any DB; keeps X.
second_level:
    cpx.w #WEAPON_BAZOOKA
    beq level_none
    lda.l WRAM+Second.levels,x
    rts
level_none:
    lda.w #0
    rts

; Replaces `ldx.w WEAPON : lda.w WEAPON_LEVELS+1,x` in boy_load_weapon ($8F:8262), which sets how far the first boy may charge:
; his level, wherever it is now. Any DB.
first_level:
    ldx.w WEAPON
    lda.l WRAM+Second.in
    and.w #MENU_THINGS
    bne first_level_kept
    lda.l WRAM+WEAPON_LEVELS+1,x
    rtl
first_level_kept:
    lda.l WRAM+Second.levels+1,x
    rtl

; Replaces `cmp.w DOG_CHARGE_MAX : bcc + : lda.w DOG_CHARGE_MAX : +` in player_human_control_dog ($8F:CEE4), A = the charge: the
; second boy's stops at the level of the weapon in his hand, $0400 a level as the Boy's (BOY_CHARGE_MAX). X is free, keeps Y.
level_charge:
    pha
    jsr second_holds
    beq charge_dogs
    tax
    lda.l WRAM+Second.in
    and.w #MENU_THINGS
    beq charge_his
    cpx.w #WEAPON_BAZOOKA   ; Bazooka has no weapon level (avoid reading past WEAPON_LEVELS)
    beq charge_bazooka
    lda.l WRAM+WEAPON_LEVELS,x  ; his menu is open: his levels are in the game's place
    bra charge_level
charge_bazooka:
    lda.w #0
    bra charge_level
charge_his:
    jsr second_level
charge_level:
    and.w #$FF00            ; high byte = weapon level
    asl a
    asl a
    bra charge_max
charge_dogs:
    lda.w DOG_CHARGE_MAX
charge_max:                     ; A = the most
    cmp 1,s
    bcs charge_kept
    sta 1,s
charge_kept:
    pla
    rtl

; The Action screen greys out the charge levels a weapon does not have yet: the upper row by WEAPON_LEVELS, the lower by
; DOG_ATTACK_LEVEL, in eight places. While it is open the first are the first boy's, also from the second's ring, and the other word is the
; level of the weapon in the second boy's hand. Nothing else runs meanwhile. Any DB.
action_open:                ; replaces ring_option_action's call of the formatter ($8E:947D)
    %push_db(DB_WRAM)
    lda.w #0
    jsr second_put
    lda.w DOG_ATTACK_LEVEL
    sta.w Second.kept
    jsr second_holds
    beq action_dogs
    tax
    jsr second_level
    sta.w DOG_ATTACK_LEVEL
action_dogs:
    plb
    jml action_screen_formatter
action_close:               ; replaces its call of the loop ($8E:948A)
    jsl action_screen_loop
    %push_db(DB_WRAM)
    lda.w Second.kept
    sta.w DOG_ATTACK_LEVEL
    jsr second_boy_menu
    jsr second_put_carry
    plb
    rtl
endif

if !OWN_MONEY
; Each boy has his own purse (Second.money, as MONEY): it is swapped with the rest of his things, so his chests, shops and scripts
; use it. Only a kill pays outside his turns.

; Replaces `tax : lda.b KILL_MONEY : clc` where award_kill_money ($8F:869C) adds the money A of KILL_MONEY to MONEY,x: X =
; the act's currency, moved to the other copy when the purse that is paid is not in the game's place. ENTITY is the dead
; enemy. DB=7E; Y is free.
kill_money:
    tax
if !KILLER_PAID
    ldy.b ENTITY
    lda.w Character.struck_by,y
    cmp.w #DOG
    bne kill_firsts
    jsr dog_looks_like_boy  ; carry set: the second boy made the kill
    bra kill_whose
kill_firsts:
    clc
kill_whose:
    lda.w #0
    rol a
    asl a                   ; PURSE_THINGS for the second boy
    eor.w Second.in
    and.w #PURSE_THINGS
    beq kill_paid           ; the killer's purse is in the game's place
    txa
    clc
    adc.w #Second.money-MONEY
    tax
kill_paid:
else
    lda.b KILL_MONEY        ; every kill pays both in full: here the purse not in the game's place, then the game the other
    clc
    adc.w Second.money,x
    sta.w Second.money,x
    bcc kill_paid
    sep #$20
    inc.w Second.money+2,x  ; 24-bit currency high byte only (do not touch next currency)
    rep #$20
kill_paid:
endif
    lda.b KILL_MONEY
    clc
    rtl

if !KILLER_PAID
; The game knows who struck an enemy (.target), but the enemy's AI may choose another target before it dies, a frame or two later,
; and a formula never writes it. So each strike and each formula's hit also leaves who made it in the victim's .struck_by.

; Replaces `ldx.b ENTITY : txa : sta.w Character.target,y` in combat_attacker_attribution_bind ($8F:C17F): ENTITY strikes Y. DB=7E.
struck:
    ldx.b ENTITY
    txa
    sta.w Character.target,y
    sta.w Character.struck_by,y
    rtl

; Replaces the jsl dispatch_hit_reaction_and_knockback where a formula's damage A lands on its target Y ($91:9CF2). The stack holds,
; after this hook's return address (3 bytes), the game's damage and its place in the target list (2 and 2), then the effect's slot.
; DB=7E; X is free, keeps Y.
spell_hit:
    jsl dispatch_hit_reaction_and_knockback
    lda 8,s
    tax
    lda.w EFFECT_CASTER,x
    sta.w Character.struck_by,y
    rtl
endif
endif

if !OWN_FORMULA_LEVELS
; A formula's power is settled at the cast, in its caster's ring, but its own script asks for the level again while it runs on the field,
; to choose how it looks and what it does (Heal, Cure, Revive...): there the game's places hold the first boy's.
; Replaces `lda.w FORMULA_LEVELS,x : cmp.b EFFECT_LEVEL_LOW` in alchemy_formula_branch_if_variable_in_range ($91:9E1D): X = 2·formula,
; Y = the effect's slot; returns the flags of the comparison. DB=7E; keeps X and Y.
effect_level:
    lda.w EFFECT_CASTER,y
    jsr level_of
    cmp.b EFFECT_LEVEL_LOW
    rtl

; A = the level of formula X (2·formula) of the boy whose character is A. DB=7E; keeps X and Y.
level_of:
    eor.w #DOG
    beq level_whose
    lda.w #1
level_whose:                ; 0: the second boy's, 1: anyone else's
    eor.w Second.in
    and.w #MENU_THINGS
    beq level_in_second
    lda.w FORMULA_LEVELS,x
    rts
level_in_second:            ; that boy's are not in the game's places
    lda.w Second.formulas+FORMULA_LEVELS-FORMULA_PROGRESS,x
    rts

; Regrowth and Slow Burn work on as a status of whoever they hit, at the level their formula has at that moment, and a status does
; not say who cast it. So the caster is noted when the status is put on (or renewed), a word per character at a sixteenth of its
; record's address: records lie more than 32 bytes apart, so no two share one.
STATUS_CASTER = STATUS_RAM-(FIRST_CHARACTER>>4)
assert STATUS_CASTER+(DOG>>4)+2 <= STATUS_RAM_END, "STATUS_CASTER runs past STATUS_RAM_END"

; Replaces `jsl status_effect_apply` in the effect scripts' command for it ($91:AD0A): X = the status, Y = the character, EFFECT_NOW the
; effect's slot. Carry set by the game: it is on. DB=7E; A, X and Y are free.
status_put:
    phx
    phy
    jsl status_effect_apply
    ply
    plx
    bcc status_noted
    cpx.w #STATUS_REGROWTH
    beq status_note
    cpx.w #STATUS_SLOW_BURN
    bne status_noted
status_note:
    jsr status_word
    ldy.b EFFECT_NOW
    lda.w EFFECT_CASTER,y
    sta.w STATUS_CASTER,x
status_noted:
    rtl

; Replaces `lda.l WRAM+FORMULA_LEVELS,x` in Regrowth's tick ($91:B193): X = 2·formula; A = the level of who cast the status. The
; game has just drawn the new HP, so Y is no longer the character: the loop over its statuses pushed it before it called the tick
; (after this hook's return address, 3 bytes, and the tick's, 2). DB=7E; Y is free.
regrowth_level:
    lda 6,s
    tay
    jsr status_level
    rtl

; Replaces `lda.w FORMULA_LEVELS,x : asl a` in Slow Burn's ($91:B3B1): X = 2·formula, Y = who burns. DB=7E; keeps Y.
slow_burn_level:
    jsr status_level
    asl a
    rtl

; A = the level of formula X (2·formula) of who cast the status of the character Y. DB=7E; keeps X and Y.
status_level:
    phx
    jsr status_word
    lda.w STATUS_CASTER,x
    plx
    bra level_of

; X = the offset in STATUS_CASTER of the character Y. A is free, keeps Y.
status_word:
    tya
    lsr a
    lsr a
    lsr a
    lsr a
    tax
    rts
endif

if !OWN_ARMOUR
; Each boy wears his own body, helmet and arm guard (Second.worn, as WORN_CHEST..WORN_GLOVE); the pieces owned are shared, and
; each is worn by one boy: both wear the same kind only with two of it. The game rebuilds both characters' defence whenever
; one changes something, also inside a ring and in a script, where the worn words are the second boy's: so each rebuild asks for
; its boy's pieces wherever they are.

; Replaces `lda.w #0 : ldx.w WORN_CHEST` in character_defense_and_buff_rebuild ($8F:84B4): A = the defence of the first boy's
; pieces; the hook's `bra` goes on past the game's three sums. Any DB; keeps Y.
first_armour:
    ldx.w #WORN_CHEST
    lda.l WRAM+Second.in
    and.w #MENU_THINGS
    beq first_armour_sum
    ldx.w #Second.worn
first_armour_sum:
    jsr armour_sum
    rtl

; Replaces `ldx.w WORN_COLLAR : beq <none>` in companion_stats_scaling_and_form_rebuild ($8F:8643, same address as
; character_stats_recalculate+$43; A = 0): the second boy's pieces; while he wears none, or for a real Dog, the collar as in the game.
; Entered by jml, left by jml into companion_stats_scaling_and_form_rebuild.
second_armour:
    jsr dog_looks_like_boy
    bcc second_collar
    ldx.w #Second.worn
    lda.l WRAM+Second.in
    and.w #MENU_THINGS
    beq second_armour_sum
    ldx.w #WORN_CHEST
second_armour_sum:
    jsr armour_sum
    beq second_collar
    jml companion_stats_scaling_and_form_rebuild+$D0 ; $8F:864D: apply defence sum
second_collar:
    lda.l WRAM+WORN_COLLAR
    beq second_bare
    tax
    lda.w #0
    jml companion_stats_scaling_and_form_rebuild+$CB ; $8F:8648: add collar defence
second_bare:
    jml companion_stats_scaling_and_form_rebuild+$E7 ; $8F:8664: no defence

; A = the defence of the three pieces at X in bank $7E, flags of it. Any DB; X is free, keeps Y.
armour_sum:
    phy
    pea.w 0
    ldy.w #WORN_SIZE/2
armour_piece:
    lda.l WRAM,x            ; its record, 0 for none
    beq armour_next
    phx
    tax
    lda.l ArmorRecord.added,x
    plx
    clc
    adc 1,s
    sta 1,s
armour_next:
    inx
    inx
    dey
    bne armour_piece
    pla
    ply
    and.w #ALL_BITS
    rts

; Carry set: the other boy than the one whose ring is open wears the piece A (its record). Any DB; keeps A, X and Y.
; Swap invariant: second_ring_in / script_menu already placed the active boy's worn gear into WORN_CHEST..WORN_GLOVE, so WRAM+Second.worn holds the other boy's.
worn_by_other:
    pha
    jsr dog_looks_like_boy
    pla
    bcc worn_no             ; real Dog / creature: no second boy wearing armour
    cmp.l WRAM+Second.worn
    beq worn_yes
    cmp.l WRAM+Second.worn+2
    beq worn_yes
    cmp.l WRAM+Second.worn+4
    beq worn_yes
worn_no:
    clc
worn_yes:                   ; carry set by the equal compare
    rts

; Replaces `lda.l ARMOR_RECORDS-2,x` in the armour ring's choice ($8E:9250; X = 2·armour, from 2): A = the piece's record, which the game
; puts on or takes off. The other boy's only piece of its kind is refused: nothing changes, the ring stays open. Entered and left by jml.
wear_piece:
    lda.l ARMOR_RECORDS-2,x
    jsr worn_by_other
    bcc wear_goes_on
    pha
    phx
    txa
    lsr a
    tax
    lda.l WRAM+ARMOR-1,x    ; 1-based armour id: how many of it they own
    and.w #$00FF
    plx
    cmp.w #2                ; need 2 owned to wear on both
    pla
    bcs wear_goes_on
    jml ring_menu_gear_toggle_equip+$6A ; $8E:9295: the ring goes on
wear_goes_on:
    jml ring_menu_gear_toggle_equip+$29 ; $8E:9254

; Replaces the same read where the armour ring draws the small face on what is worn (ring_draw_items, $8E:B48D): the other boy's
; pieces get it too, by answering a piece the game finds worn. Any DB; keeps X and Y.
worn_face:
    lda.l ARMOR_RECORDS-2,x ; 1-based armour id
    jsr worn_by_other
    bcc worn_face_done
    lda.l WRAM+WORN_CHEST   ; also works when WORN_CHEST == 0 (the game matches 0 == 0 and draws the face)
worn_face_done:
    rtl

; Replaces the same read where a shop buys a piece ($8E:8FF2; DB=7E): the game keeps back the last of a kind that is worn; now
; one for each boy who wears it. Y is free. Entered and left by jml.
sell_piece:
    lda.l ARMOR_RECORDS-2,x ; 1-based armour id
    jsr worn_by_other
    bcs sell_worn
    jml shop_sell_armour+$26 ; $8E:8FF6: the game's own question
sell_worn:
    ldy.w #1                ; how many stay
    cmp.w WORN_CHEST
    beq sell_both
    cmp.w WORN_HELM
    beq sell_both
    cmp.w WORN_GLOVE
    bne sell_count
sell_both:
    iny
sell_count:
    txa
    lsr a
    tax
    phy
    lda.w ARMOR-1,x
    and.w #$00FF
    dec a
    cmp 1,s                 ; carry set: more owned than stay
    ply
    bcs sell_it
    jml shop_sell_armour+$48 ; $8E:9018: refused, as the game refuses a worn one
sell_it:
    jml shop_sell_armour+$52 ; $8E:9022
endif

if !OWN_WEAPON
; Each boy holds his own weapon: the game's WEAPON stays the first boy's, Second.weapon is the second boy's. The weapons
; are shared (WEAPONS_OWNED), but one boy cannot take the weapon the other holds; only the bone, the first one found, may
; be in both hands. His strikes add his weapon's power to the Dog's attack (weapon_power); he charges by it with OWN_LEVELS,
; else by DOG_ATTACK_LEVEL.
; The Bazooka's shells are shared too, but which one is loaded is each boy's (AMMO_SELECTED, Second.ammo). Second.weapon is
; saved beside the save slot (save_second, second_load).
; While a script holds the second boy
; (CHAR_NOT_FREE), a weapons ring his player opens is the first boy's, as in the game: its choice is the first boy's weapon.

; A = the second boy's weapon (2·weapon), 0 when he has none of his own and mirrors the first boy (SECOND_BOY_WEAPON):
; no second boy, the first boy unarmed (Act 0, a place that takes the weapon away), or no bone found yet. None chosen, or the
; game itself handed the first boy his (a room's WEAPON_REQUEST): the bone. The same with one pad, when he is the AI's. Any
; DB; keeps X and Y; ends on A's flags.
second_weapon:
    jsr dog_looks_like_boy
    bcc held_none
second_weapon_found:    ; ... once the Dog's place is known to show the Boy (second_boy_arms)
    lda.l WRAM+WEAPON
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

; A = the weapon in hand of the boy whose menu it is (second_boy_menu). Any DB; keeps X and Y.
ring_held:
    jsr second_boy_menu   ; carry set: the Dog's place shows the second boy (dog_looks_like_boy)
    bcc held_first
    jsr second_weapon_found
    bne held_his
held_first:
    lda.l WRAM+WEAPON
held_his:
    rts

; Replaces `ldx.w WEAPON : cpx.b RING_WEAPON` in ring_weapons_build ($8E:9A13)
; and puts its cursor on the weapon in hand: on that of the boy whose menu it is. Its flags go to the game's `bne`. Any DB; keeps Y.
ring_held_cmp:
    jsr ring_held
    tax
    cpx.b RING_WEAPON
    rtl

; Replaces `ldx.w WEAPON : lda.l weapon_entries,x` in ring_weapons_loop ($8E:A49A): the attack shown beside the chosen
; weapon's ("held ^ chosen") is the weapon's of the boy whose menu it is. The game's `tax` follows. Any DB; keeps Y.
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
    sta.l WRAM+Second.kept
    jsr ring_held
    sta.l WRAM+WEAPON
    jml ring_menu_character_stats_card_render
skill_close:                ; replaces the entry of ring_option_weapon_skill_close ($8E:941C)
    lda.l WRAM+Second.kept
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
; nothing changed, as choosing the weapon in hand does; the second boy's player chooses Second.weapon and the
; ring closes; the first boy's choice goes on as in the game (WEAPON_REQUEST). The Bazooka opens its ammunition ring for either
; (ammo_pick). Any DB; entered by jml, left by jml into the routine.
ring_pick:
    phx
    pha
    jsr second_boy_menu   ; keeps X
    bcs pick_second
    jsr second_weapon       ; the other boy's
    jsr pick_taken
    bcs pick_kept
    pla
    plx
    cmp.w #WEAPON_BAZOOKA
    beq pick_bazooka
    jml ring_weapons_choose+$3C ; $8E:91E8: WEAPON_REQUEST, the ring closes and the game equips him
pick_second:
    lda.l WRAM+WEAPON
    jsr pick_taken
    bcs pick_kept
    pla
    plx
    cmp.w #WEAPON_BAZOOKA
    beq pick_bazooka
    sta.l WRAM+Second.weapon ; second_boy_arms gives him its look on the next field frame
    jml ring_close          ; the ring closes, as after the game's choice
pick_kept:                  ; the other boy's: each keeps his weapon, the ring closes
    pla
    plx
    jml ring_close
pick_bazooka:
    jml ring_weapons_choose+$29 ; $8E:91D5: the Bazooka's ammunition ring

; Replaces `sep #$20 : sta.l WRAM+AMMO_SELECTED` in the ammunition ring's choice (ring_menu_bazooka_ammo_select, $8E:9213; A = the shell):
; the second boy's player chooses his shell and with it the Bazooka, and the ring closes; the first boy's goes on as in the game.
; Any DB; entered by jml, left by jml.
ammo_pick:
    pha
    jsr second_boy_menu
    pla
    sep #$20
    bcs ammo_his
    sta.l WRAM+AMMO_SELECTED
    jml ring_menu_bazooka_ammo_select+$19 ; $8E:9219
ammo_his:
    sta.l WRAM+Second.ammo
    rep #$20
    lda.w #WEAPON_BAZOOKA
    sta.l WRAM+Second.weapon
    jml ring_close

; Replaces `lda.w AMMO_SELECTED : and.w #$00FF` where the ammunition ring puts its cursor ($8E:9A74): the shell of the boy
; whose menu it is. Any DB; keeps X and Y; ends on A's flags.
ring_ammo:
    jsr second_boy_menu
    lda.l WRAM+Second.ammo
    bcs ring_ammo_told
    lda.l WRAM+AMMO_SELECTED
ring_ammo_told:
    and.w #$00FF
    rtl

; Replaces `ldx.w WEAPON : cpx.w #WEAPON_BAZOOKA` where the ammunition ring prints "held ^ chosen" ($8E:A58B): X = the place
; in weapon_entries of the weapon of the boy whose menu it is, with his shell in it. The hook's `bra` goes on past the
; game's own sum. Any DB; Y is free.
ring_held_ammo:
    jsr ring_held
    cmp.w #WEAPON_BAZOOKA
    bne held_ammo_told
    jsl ring_ammo
    clc
    adc.w #WEAPON_BAZOOKA
held_ammo_told:
    tax
    rtl

; Replaces `lda.w AMMO_SELECTED : and.w #$00FE` (bit 0 cleared: even word index 0, 2, 4) where an attack takes a shell from the bag ($90:831E, Y = the attacker's character):
; the second boy's shell for his own Bazooka. DB=7E; X is free (the game's `tax` follows), keeps Y.
shell_used:
    cpy.w #DOG
    bne shell_first
    jsr second_weapon
    cmp.w #WEAPON_BAZOOKA
    bne shell_first
    lda.w Second.ammo
    bra shell_index
shell_first:
    lda.w AMMO_SELECTED
shell_index:
    and.w #$00FE
    rtl

; A = the place in weapon_entries of the second boy's weapon A (2·weapon): the Bazooka's by his shell. Any DB; keeps X and Y.
second_ammo_entry:
    cmp.w #WEAPON_BAZOOKA
    bne ammo_entry_done
    lda.l WRAM+Second.ammo
    and.w #$00FF
    clc
    adc.w #WEAPON_BAZOOKA
ammo_entry_done:
    rts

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
; The game has a menu for the Boy and one for the Dog, each with its own request (RING_BOY, RING_DOG). With two boys the Dog's
; request opens the second boy's: the Boy's rings (RING_CALLER is the Boy) with the second boy's things in them. Two.ring_of tells
; whose menu it is; whose pad steers it (Two.ctx) changes nothing in it. A real Dog or a creature keeps the Dog's.

; The menu of character A comes up. DB=7E, direct page 0; A is free.
menu_enter:
    sta.w Two.ring_of
    jsr menu_is_second
    bcc menu_entered
    lda.w #BOY
    sta.w RING_CALLER
    lda.w #RING_FLOWS&$FFFF
    sta.b RING_FLOW
    lda.w Boy.ring_place    ; each boy's opens on the ring he left
    sta.w Two.first_place
    lda.w Dog.ring_place
    sta.w Boy.ring_place
menu_entered:
    rts

; ... and is left. DB=7E; A is free.
menu_leave:
    jsr menu_is_second
    stz.w Two.ring_of
    bcc menu_left
    lda.w RING_CALLER
    cmp.w #BOY
    bne menu_first_place    ; he cast: RING_CALLER is he, and the game noted the ring in his own record
    lda.w Boy.ring_place
    sta.w Dog.ring_place
menu_first_place:
    lda.w Two.first_place
    sta.w Boy.ring_place
menu_left:
    rts

; Carry set: the open menu is the second boy's. Any DB; A is free.
menu_is_second:
    lda.l WRAM+Two.ring_of
    cmp.w #DOG
    bne menu_not_his
    jmp dog_looks_like_boy
menu_not_his:
    clc
    rts

; The partner button inside an open menu. Replaces `lda.w RING_CALLER : cmp.w #BOY` ($8E:A341), where the game goes from the Boy's rings
; to the Dog's (zero flag set) or back: between two boys always to the Boy's rings, filled anew with the other's things.
menu_change:
    jsr dog_looks_like_boy
    bcs menu_other_boy
    lda.w RING_CALLER
    cmp.w #BOY
    rtl
menu_other_boy:
    %push_db(DB_WRAM)
    lda.w Two.ring_of
    pha
    jsr menu_leave
    pla
    eor.w #BOY
    eor.w #DOG
    jsr menu_enter
if !OWN_THINGS
    jsr second_boy_acts
    jsr second_put_carry
endif
    plb
    jsl ring_weapons_build ; the four builders of an opening menu ($8E:A0BC): weapons,
    jsl ring_items_build
    jsl ring_alchemy_build
    jsl init_equipment_screen_slots ; options
    lda.w #1                ; zero flag clear: the Boy's rings
    rtl

; Replaces `lda.w RING_CALLER : eor.w #BOY^DOG` ($8E:AE61): A = the character the partner button would change to. Any DB; X is free.
menu_partner:
    lda.l WRAM+Two.ring_of
    bne menu_partner_of
    lda.l WRAM+RING_CALLER
menu_partner_of:
    eor.w #BOY
    eor.w #DOG
    rtl

; The game draws the menu around RING_CALLER and keeps him in frame; the second boy's goes around him. Only the two reads of
; the place change. DB is the ring's ($8E): low WRAM through its mirror.
; Replaces `lda.l Character.x,x` ($8E:A0EA, X = RING_CALLER): the menu's boy's x, and he is CAMERA_SECOND (the game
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

; A = the character an opening ring goes around: the second boy for his menu or his script's shop, else RING_CALLER (X). Keeps X.
ring_anchor:
    cpx.w #BOY
    bne ring_anchor_caller
    jsr second_boy_menu   ; keeps X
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
; have: the page of the boy whose menu it is.
stats_page_open:
    jsr second_boy_acts
    bcs page_second
    jml status_menu_boy_stats_screen_formatter

; Replaces the first `lda.w #0 : sta.w PAGE_TITLE+Window.left` of the Dog's formatter ($8D:A9A0): reached from the Dog's
; ring and by R from the Boy's page.
; With a second boy R changes between the boys, and his page tells which one is up.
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
    lda.w #DOG_PAGE_PICTURE ; the game's own two lines
    ldx.w #DOG_PAGE_PICTURE_AT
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
if !OWN_THINGS
    %push_db(DB_WRAM)
    jsr second_boy_menu   ; the ring it goes back to has its own boy's things
    jsr second_put_carry
    plb
endif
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
if !OWN_THINGS
    lda.w #ALL_THINGS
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
if !OWN_THINGS
    lda.w #0                ; the first boy's page shows the first boy's, also from the second's ring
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
    %swap_words(Boy.xp_required, Dog.xp_required, XP_REQUIRED_SIZE, page_swap_xp)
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
action_word_right:
    jsr dog_looks_like_boy
    lda.w #SPRITE_AGGRESSIVE&$FFFF
    bcs word_left
    lda.w #SPRITE_FIGHT&$FFFF
    bra word_left
action_word_x:              ; ... and its x, further left for the longer word ($8D:895D)
    jsr dog_looks_like_boy
    lda.w #AGGRESSIVE_X
    bcs word_x
    lda.w #FIGHT_X
word_x:
    sta.b SPRITE_X
    rtl

; Replaces `lda.w RING_CALLER : cmp.w #DOG` in action_screen_loop ($8D:8664): the cursor starts on the row of the boy whose
; menu it is, as it starts on the Dog's from the Dog's ring.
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
; What the second boy's menu does, he does: a formula, an item, a Call Bead takes its user, its caster and where the target cursor
; starts from RING_CALLER, the Boy in both boys' menus. Replaces `lda.l RingItem.index,x` before each of the three rings'
; `jsr (<actions>,x)` ($8E:A766, $8E:A861, $8E:AD38). A cast leaves the menu with the caster in RING_CALLER, as the game
; leaves the last one. Any DB; returns A = X = the index.
second_boy_casts:
    jsr second_boy_menu   ; keeps X
    bcc casts_kept
    lda.w #DOG
    sta.l WRAM+RING_CALLER
casts_kept:
    lda.l RingItem.index,x
    tax
    rtl

; Nothing cast, and another ring of the open menu comes up: it is a Boy's menu again (what the armour ring lists goes by RING_CALLER).
; Replaces `lda.w RING_CALLER : sta.b ENTITY` ($8E:A201), where the game starts each ring. DB is the ring's.
ring_comes_up:
    jsr menu_is_second
    bcc ring_same_caller
    lda.w #BOY
    sta.w RING_CALLER
ring_same_caller:
    lda.w RING_CALLER
    sta.b ENTITY
    rtl
endif

if !OWN_THINGS
; Each boy has his own of what the !OWN_ switches name. The game keeps one of each at a fixed place; the places hold the second
; boy's while his menu is open and while a script his player started uses them (a chest, a gourd, a shop, an alchemist):
; what it gives, sells or spends is his. Otherwise, and always while the game saves (save_first), they hold the first boy's, so
; the slot keeps the first boy's (the second boy's go into its SecondSave block, save_second, and come back with a load,
; second_load). Charms, trade goods, key items and story flags stay shared.

; Two groups, swapped apart: scripts only read/write bag and purse (every frame in a long scene);
; the rest, six times as many bytes, only a menu reads.
MENU_THINGS = 1
PURSE_THINGS = 2
ALL_THINGS = MENU_THINGS|PURSE_THINGS

struct SecondRow 0
    .game: skip 2
    .copy: skip 2
    .size: skip 2
    .group: skip 2
    .end:
endstruct
; What is swapped: a row per thing: the game's place, the second boy's copy, its bytes, its group.
second_rows:
if !OWN_ALCHEMY_RING
    dw ALCHEMY_RING, Second.ring, ALCHEMY_RING_SLOTS, MENU_THINGS ; which formulas sit on the ring's slots
endif
if !OWN_INGREDIENTS
    dw INGREDIENTS, Second.ingredients, INGREDIENT_COUNT, PURSE_THINGS
endif
if !OWN_CONSUMABLES
    dw CONSUMABLES, Second.consumables, CONSUMABLE_COUNT, PURSE_THINGS
endif
if !OWN_FORMULA_LEVELS
    dw FORMULA_PROGRESS, Second.formulas, FORMULA_BOOK, MENU_THINGS ; progress, levels, ingredients used
endif
if !OWN_LEVELS
    dw WEAPON_LEVELS, Second.levels, WEAPON_LEVELS_SIZE, MENU_THINGS
endif
if !OWN_ARMOUR
    dw WORN_CHEST, Second.worn, WORN_SIZE, MENU_THINGS
endif
if !OWN_MONEY
    dw MONEY, Second.money, MONEY_SIZE, PURSE_THINGS
endif
second_rows_end:

; The game's places get the second boy's things of the groups A and the first boy's others. DB=7E; A and X are free, keeps Y.
second_put_carry:       ; all are the second boy's if carry is set, else the first's
    lda.w #ALL_THINGS
    bcs second_put
    lda.w #0
second_put:
    cmp.w Second.in
    beq second_put_done     ; already so
    phy
    tax
    eor.w Second.in
    pha                     ; the groups that change places
    stx.w Second.in
    ldx.w #0
second_row:                 ; X = the row's offset
    cpx.w #second_rows_end-second_rows
    beq second_rows_done
    phx
    lda.l second_rows+SecondRow.group,x
    and 3,s                 ; is its group one of them?
    beq second_row_done
    lda.l second_rows+SecondRow.size,x
    sta.w Second.left
    lda.l second_rows+SecondRow.copy,x
    tay                     ; Y = the copy
    lda.l second_rows+SecondRow.game,x
    tax                     ; X = the game's place
second_word:
    lda.w $0000,x
    pha
    lda.w $0000,y
    dec.w Second.left
    beq second_byte         ; one byte left: only that one
    sta.w $0000,x
    pla
    sta.w $0000,y
    inx
    inx
    iny
    iny
    dec.w Second.left
    bne second_word
    bra second_row_done
second_byte:
    sep #$20
    sta.w $0000,x
    pla                     ; the low byte
    sta.w $0000,y
    pla
    rep #$20
second_row_done:
    pla
    clc
    adc.w #SecondRow.end
    tax
    bra second_row
second_rows_done:
    pla
    ply
second_put_done:
    rts
; A room loaded during one of his scripts' turns may drop that script before slot_done: his things stay in until the next
; script's turn (slot_done puts the first boy's back after every turn), ring (second_ring_in decides afresh) or save
; (save_first); nothing else reads them in between.

; The second boy as a new game has him: nothing of his own, the bone in hand (second_weapon). DB=7E; A is free, keeps X.
second_new:
    phx
    ldx.w #SECOND_THINGS-2
new_nothing:
    stz.w Second.things,x
    dex
    dex
    bpl new_nothing
    sep #$20
    ldx.w #ALCHEMY_RING_SLOTS-1
    lda.b #RING_SLOT_EMPTY
new_ring_slot:
    sta.w Second.ring,x
    dex
    bpl new_ring_slot
    rep #$20
    ldx.w #WEAPON_LEVELS_SIZE-2
    lda.w #WEAPON_LEVEL_1
new_level:
    sta.w Second.levels,x
    dex
    dex
    bpl new_level
    plx
    rts

; As a ring opens: the things of the boy whose menu it is (second_boy_menu, the same test as his casts with SECOND_BOY_CASTS, so ring
; and caster agree); second_ring_out puts back what was there (a shop's ring opens during its script's turn). DB=7E; A, X free.
second_ring_in:
    lda.w Second.in
    sta.w Second.was_ring
    jsr second_boy_menu
    jmp second_put_carry
second_ring_out:
    lda.w Second.was_ring
    jmp second_put

if !OWN_ALCHEMY_RING
; Both boys know every formula either learned, but it sits on one boy's ring at a time, like a weapon in one hand: the
; other gets it once the first takes it off.
; Replaces `jsl alchemy_ring_put` (which puts formula X into the first empty slot of ALCHEMY_RING;
; carry set: the ring is full) in the alchemist's menu (alchemy_menu_selection_loop, $8D:BCAD, opcode $63): a formula on
; the other boy's ring is refused the same way, so the menu goes on and nothing changes. The menu runs inside its script's
; turn, so ALCHEMY_RING is the ring of the boy whose player started it, Second.ring the other's. DB is the menu's; keeps X, Y.
alchemy_put:
    pha
    jsr dog_looks_like_boy
    pla
    bcs put_check
    jml alchemy_ring_put    ; real Dog / creature: only one alchemy ring
put_check:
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
    jml alchemy_ring_put
put_taken:
    rep #$20
    plx
    sec                     ; as a full ring
    rtl
endif

endif

if !OWN_THINGS
; A menu a script opens shows what is its boy's: the calls of the alchemist's menu ($8C:DF9C, opcode $63) and of the two shop rings
; ($8C:EFBD, $8C:F001). His bag and purse are in already; slot_done puts all back. Any DB; A is free, as in the game.
script_alchemist:
    jsr script_menu
    jml alchemy_menu_selection_loop
script_shop:
    jsr script_menu
    jml shop_mode_catalog_loader
script_stock:
    jsr script_menu
    jml shop_inventory_menu_setup
script_menu:
    %push_db(DB_WRAM)
    jsr script_is_his
    jsr second_put_carry
    plb
    rts

; Replaces `jsl save_menu_slot_picker_loop` in the save script's opcode ($8C, $8C:E3CB). The picker writes the game's places
; into the save slot the player picks, so they hold the first boy's things while it runs, whoever started the script; his own
; come back after it. Part of the Own switches, no switch of its own. Any widths and DB; keeps A, X, Y, DB and the flags.
save_first:
    %call_keeping_regs(save_in)
    jsl save_menu_slot_picker_loop
    %call_keeping_regs(save_out)
    rtl
save_in:
    lda.w Second.in
    sta.w Second.was_menu
    lda.w #0
    jmp second_put
save_out:
    lda.w Second.was_menu
    jmp second_put

; Replaces the picker's one call that writes a save slot ($8D:D432). The slot's SecondSave block is written right after it, not
; when the picker closes: the players may switch off while "saved" is still on the screen. Any widths and DB, as save_first.
save_second:
    jsl save_menu_sram_slot_checksum_and_validator
    %call_keeping_regs(second_block_save)
    rtl
second_block_save:        ; also keeps Y (the block's loops use it)
    phy
    ldx.w ACTIVE_SAVE_SLOT
    jsr slot_sum
    jsr second_block_write
    ply
    rts

; A = the checksum word of save slot X (slot·2) as it is in battery RAM. Keeps X. DB=7E.
slot_sum:
    phx
    lda.l SAVE_SLOT_BASES,x
    tax
    lda.l SRAM,x
    plx
    rts

; Writes the second boy's things into the SecondSave block of slot X (slot·2), whose checksum word is A. Keeps X. DB=7E.
; Called inside the picker (save_first put the first boy's things in the game's places): Second holds his own.
second_block_write:
    phx
    pha
    jsr block_offset
    tax
    pla
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.slot_sum,x
    lda.w #SECOND_SAVE_MAGIC
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.magic,x
    phx
    ldy.w #0
block_write_word:
    lda.w Second.things,y
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.things,x
    inx
    inx
    iny
    iny
    cpy.w #SECOND_THINGS
    bne block_write_word
    plx
    jsr second_block_sum
    sta.l SRAM+SECOND_SAVE_SRAM+SecondSave.sum,x
    plx
    rts

; A = the offset of the SecondSave block of slot X (slot·2): slot·2·$100 = slot·SECOND_SAVE_BLOCK. Keeps X.
block_offset:
    txa
    xba
    rts

; A = SECOND_SAVE_MAGIC plus every word of the things in the block at offset X. Keeps X.
second_block_sum:
    phx
    ldy.w #SECOND_THINGS
    lda.w #SECOND_SAVE_MAGIC
block_sum_word:
    clc
    adc.l SRAM+SECOND_SAVE_SRAM+SecondSave.things,x
    inx
    inx
    dey
    dey
    bne block_sum_word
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
    ldy.w #0
restore_word:
    lda.l SRAM+SECOND_SAVE_SRAM+SecondSave.things,x
    sta.w Second.things,y
    inx
    inx
    iny
    iny
    cpy.w #SECOND_THINGS
    bne restore_word
    inc.w Second.loaded
restore_none:
    ply
    rts
endif

if !LOOT || !SECOND_BOY_TALKS
; freeze_boy and unfreeze_boy hold who opened the container in the loot scripts, and the second boy in the BOY_SCRIPTS
; (names_second_boy). A = whom: 1 the Boy, 2 the Dog.
freeze_looter:
    jsr looter
    jml freeze_characters
unfreeze_looter:
    jsr looter
    jml unfreeze_characters
looter:
if !LOOT
    jsr in_loot_script
    bcc looter_asker
    jsr loot_opener
    cmp.w #DOG
    beq looter_dog
    bra looter_boy
looter_asker:
endif
if !SECOND_BOY_TALKS
    jsr names_second_boy
    bcs looter_dog
endif
looter_boy:
    lda.w #FREEZE_BOY
    rts
looter_dog:
    lda.w #FREEZE_DOG
    rts
endif

if !LOOT || !LOOTER_BENDS_DOWN || !OWN_SCRIPTS
; Carry set: the script runs inside one of the four loot scripts: loot_nature, loot_gourd, loot_other_gourd, loot_remains.
in_loot_script:
    sep #$20
    lda.b SCRIPT_PC+2
    cmp.b #LOOT_SCRIPTS>>16
    rep #$20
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
; "Put this character in control" (player_control, opcode $98), A = whom: the camera goes there, and the script goes
; on as nobody's (both pads answer the rest of the scene). The character it asked for is `active` while it leads
; (Two.scene_lead, script_active), also while nobody has joined. A and X are free here: the command returns next.
script_control:
    %push_db(DB_WRAM)
    cmp.w LEADER
    beq script_leads    ; already in control: the scene's choice all the same
    ldx.w Two.p2_ai
    beq script_swap     ; player 2 plays the Dog (or no second pad): the scene's swap is the game's own
if !FIRST_IS_DOG
    cmp.w #BOY
else
    cmp.w #DOG
endif
    bne script_swap     ; player 1's character: swap as usual
    jsr p1_away
    bne script_swap     ; player 1's is left out: swap so player 2's leads
    bra script_controls ; player 2's is the AI's: only player 2 plays it, so the swap is ignored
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
    stz.w SLOT_CTX+SLOT_PRESSER,x
    lda.w #0
    jsr set_ctx
    plb
    rtl
endif

; B in front of a sign or pot, and talking: not while the partner's own script holds the partner, or a text waits. Two such
; scripts at once would share the words they pass on (the shared loot mailbox at $2391 and others).
;; Until v0.575 it also waited while 5 or fewer of the 20 script slots were free (!SLOTS_SPARE): the allocator
;; overwrites a running script when all are taken. Dropped as unasked (docs/2p/two-player-mode.md, "Script slots").
; DB=7E. check_trigger is hooked at the entry of player_b_trigger_search_box_setup (B in the control code, $8F:CE49
; and $8F:CF7B, are its callers); talk replaces the call of script_start_entity_event_script in the talk code.
if !OWN_SCRIPTS || !ONE_AT_A_TIME
check_trigger:
    jsr partner_acts
    bcs check_refused
if !OWN_SCRIPTS
    jsr note_talker
endif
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
if !OWN_SCRIPTS
    jsr note_talker
endif
    jsl script_start_entity_event_script
talk_refused:
    rtl

if !OWN_SCRIPTS
; B at a person, sign or pot: the character that pressed it is the one the script that starts means by `active`, however
; the leader changes before the script asks (player 1's Select the frame after B). Kept A, X, Y and the carry flag. DB=7E.
note_talker:
    pha
    jsr actor
    sta.w Two.talker
    pla
    rts
endif
endif

if !ONE_AT_A_TIME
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
partner_acts:           ; nobody waits
    clc
    rts
endif

; ---------------------------------------------------------------- step-on boxes

if !P2_STEP_ON
; In the game the leader opens the door, comes out first and is `active` in the new room's enter script. So the player who
; opened it leads into the room: that character takes the lead here, on the black screen. After player 2's door player 1's
; (with !CAMERA whoever took the camera) leads again once no script holds the two (!CAMERA_BOY: leads_again; without it, from player 1's next door on).
; Replaces `jsl reset_per_room_state` in the script command that loads a room ($8C:DB9C); its script is the player's who
; walked into the door or started the talk (Two.ctx; 0: a scene, the lead stays). Not the room drawn again after a menu.
; A, X and Y are free.
room_leader:
    %push_db(DB_WRAM)
    lda.w Two.p2
    beq room_leader_kept    ; the AI has player 2's: player 1's leads already
    lda.w Two.ctx
    beq room_leader_kept
    cmp.w #PLAYER_2
    beq room_leader_two
    lda.w Two.ai1
    bne room_leader_kept
    jsr p1_away             ; Y = player 1's
    bne room_leader_kept
    lda.w #0                ; `active` is player 1's without a note
    bra room_leader_swap
room_leader_two:
    jsr p2_away
    bne room_leader_kept
    tya
if !SECOND_BOY_TALKS
    and.w #~LED_BY_SCENE    ; `active` while it leads (script_active), by a door
endif
room_leader_swap:
    sta.w Two.scene_lead
    cpy.w LEADER
    beq room_leader_kept
    jsl character_swap_palette_flash_and_camera_retarget
    stz.w Two.ai_holds_p2
room_leader_kept:
    plb
    jml reset_per_room_state

; Hooked in front of the game's step-on test for the leader at $8F:B06D. Alone, it loads what the hook replaced and
; returns carry clear, so the game's own test runs on unchanged. While both play, each played character starts the
; boxes it walks into and owns the script; one the AI plays starts none. Carry set then skips the game's test to its rtl.
; With both characters the AI's, the leader starts them, as in the game. DB=7E.
step_on:
    lda.w Two.p2
    bne step_both
    ldy.w LEADER
    lda.w Character.flags,y
    clc
    rtl
step_both:
if !OWN_SCRIPTS
    stz.w Two.talker      ; a B this frame that started nothing is not about the areas walked into
endif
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

; Y = character, X = FIELD_BOY/FIELD_DOG (keeps both). Two.latch = box already fired (NO_BOX: none);
; Two.armed = 1 if walked in (0 after a JUMP or AI walk; leader is always armed).
;   1. not leader and moved >= JUMP -> armed = 0; 2. AI holds it -> armed = 0, latch = none;
;   3. held -> neither changes; 4. off a trigger cell -> latch = none, armed = 1 (on one but in no box: armed = 1);
;   5. a box that is not the latch: leader or armed -> its script starts, and it is latched. Only latched when not armed, or while a
;      script waits for that box to be left; while partner_acts says wait, neither: asked again next frame;
;   6. always: save the position (step_place).
step_present:           ; a character a scene left out sets off nothing where it was left (its latch: none)
    jsr away
    beq step_character
    lda.w #NO_BOX
    sta.w Two.latch,x
    rts
step_character:
    lda.w Two.ai1
    beq step_who
    cpy.w Two.p2
    bne step_ai             ; player 1's, the AI's: it sets off nothing, leading or not
step_who:
    cpy.w LEADER
    beq step_plays
    lda.w Character.x,y       ; the follower is put down next to the leader, at times on the door they came through
    sec
    sbc.w Two.last_x,x
    jsr is_jump
    bcs step_jumped
    lda.w Character.y,y
    sec
    sbc.w Two.last_y,x
    jsr is_jump
    bcc step_walked
step_jumped:
    stz.w Two.armed,x
step_walked:
    lda.w Two.ai_holds_p2
    beq step_plays
step_ai:
    stz.w Two.armed,x       ; the AI walks it back
    lda.w #NO_BOX
    sta.w Two.latch,x
    bra step_place
step_plays:             ; played: the game's own leader test, for this character
    lda.w Character.flags,y
    bit.w #CHAR_HELD
    bne step_place
    lda.w Character.cell_flags,y
    bit.w #CELL_TRIGGER
    bne step_marked
    lda.w #NO_BOX
    sta.w Two.latch,x
step_arm:
    lda.w #ARMED
    sta.w Two.armed,x
step_place:
    lda.w Character.x,y
    sta.w Two.last_x,x
    lda.w Character.y,y
    sta.w Two.last_y,x
    rts
step_marked:            ; on a trigger cell: which box, and is it a new one
    jsr step_box_find
    bcc step_arm
    lda.w Two.box
    cmp.w Two.latch,x
    beq step_place
    cpy.w LEADER
    beq step_into
    lda.w Two.armed,x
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
    lda.w Two.latch,x
    sta.w STEP_BOX
    lda.w #WALKED_IN        ; as in the game, where only the leader can walk in: `active` is this character (script_active)
    sta.w Two.talker
    phx
    phy
    sty.b ENTITY
    jsl step_on_trigger_search
    ply
    plx
    stz.w Two.talker        ; also when no script took it
step_latch:
    lda.w Two.box
    sta.w Two.latch,x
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
%step_box_find_routines(Two.finding, Two.box)
; Whether a script waits until Two.box is left (in the game only the desert's wind).
%box_waited_for_routine(Two.box)

; Replaces `lda STEP_BOX : cmp ScriptSlot.box,y` at $8C:D05C, the wait for a box to be left. Z set: one of them is still in it.
step_left:
    lda.w Two.p2
    beq step_left_one
    lda.w Two.latch+FIELD_BOY
    cmp.w ScriptSlot.box,y
    beq step_left_done
    lda.w Two.latch+FIELD_DOG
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
    lda.w Two.latch+FIELD_BOY
    bra latch_loaded
latch_dog:
    lda.w Two.latch+FIELD_DOG
latch_loaded:
    sta.w STEP_BOX
    rts
endif

if !EDGE_WALK
; Replaces the call of entity_screen_tile_projection in probe_metatile_collision ($8F:AF9C). Despite its name it asks: is PROBE_X, PROBE_Y
; inside ROOM_EDGE_MIN..MAX and clear of walls? Carry set: yes. Whoever an entrance put outside gets a no for every step. So for the
; two characters it is asked once more, with the walls at the box's edge, unless the step leads further out than they stand. DB=7E.
walk_from_edge:
    jsl entity_screen_tile_projection
    bcs edge_answered
    lda.w Two.p2 : ora.w Two.p2_ai
    beq edge_answered       ; one player: the game's answer (carry is still clear)
    ldy.b ENTITY
    cpy.w #BOY : beq edge_party
    cpy.w #DOG : bne edge_refused
edge_party:
    lda.b PROBE_X : pha
    lda.b PROBE_Y : pha
    iny : iny               ; both axes, y first: X = 2 or 0 indexes the probe and the box, Y the character's place
    ldx.w #2
edge_axis:
    lda.b PROBE_X,x
    cmp.w ROOM_EDGE_MIN,x
    bpl edge_far_side
    cmp.w Character.x,y
    bmi edge_outwards
    lda.w ROOM_EDGE_MIN,x
    bra edge_moved
edge_far_side:
    cmp.w ROOM_EDGE_MAX,x
    bmi edge_next           ; inside on this axis
    dec a
    cmp.w Character.x,y
    bpl edge_outwards
    lda.w ROOM_EDGE_MAX,x
    dec a
edge_moved:
    sta.b PROBE_X,x
edge_next:
    dey : dey
    dex : dex
    bpl edge_axis
    lda.b PROBE_X : cmp 3,s : bne edge_ask
    lda.b PROBE_Y : cmp 1,s : beq edge_outwards       ; nothing moved: a wall said no
edge_ask:
    jsl entity_screen_tile_projection
    bra edge_restore
edge_outwards:
    clc
edge_restore:               ; keeps the carry
    pla : sta.b PROBE_Y
    pla : sta.b PROBE_X
edge_answered:
    rtl
edge_refused:
    clc : rtl
endif

; ---------------------------------------------------------------- the AI buttons, the camera

; Replaces the call of joypad_sequence_matcher in the field tick ($8E:E426). Player 2 takes the own character on the first
; field frame with pads in both ports, unless player 2 gave it to the AI; the AI buttons then hand over and take back.
; Select switches no characters: the game's matcher (whose one entry is that switch) runs only for a room's own Select
; script (SELECT_SCRIPT) before anyone joined, and while no character is steered.
field_pads:
    %push_db(DB_WRAM)
if !OWN_SCRIPTS
    stz.w Two.talker      ; a B that found nothing to start leaves no mark for a script of another origin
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
if !CAMERA
    bcs field_lead      ; acted: who has the camera may lead again at once, or it would turn to the other one for a frame
    jsr camera_buttons
else
    bcs field_pads_done ; acted: the game's own Select must not see that press as well
endif
    jsr leader_present
if !CAMERA
field_lead:
if !OWN_SCRIPTS
    lda.w Boy.flags         ; no script holds the two: a scene's or door's choice of who leads is over, for `active` and the camera
    ora.w Dog.flags
    bit.w #CHAR_SCRIPTED
    bne field_lead_held
    stz.w Two.scene_lead
field_lead_held:
endif
endif
    lda.w Two.p2
    beq pads_select
if !CAMERA_BOY
    jsr leads_again
endif
field_pads_done:
    lda.w Two.p2
    beq pads_select         ; the AI has player 2's: the game's words are pad 1 already, and Two.held1 is an old note of it
    inc.w Two.busy
    jsr load_ctx
    dec.w Two.busy
    jmp pads_select

if !CAMERA
; Each player's camera button (CAMERA_BUTTON) gives the own character the camera, whether its player or the AI moves it, until the
; other player's does. Not while a script holds the character or it cannot have the camera (camera_owner). The press is not used
; up: the title screen and scripts read Start too, and taking the camera again changes nothing. Held by both, player 1 has it. A
; charge or strike does not stop it (only CHAR_SCRIPTED is asked). While both play, make_leader follows: see there. DB=7E.
camera_buttons:
    lda.w Two.unused2
    and.l CAMERA_BUTTON+PAD_ROW_2
    beq camera_button_one
    jsr camera_owner_two
    bne camera_button_one
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED
    bne camera_button_one
    sty.w Two.camera_two
camera_button_one:
    lda.w Two.p2
    beq camera_one_alone
    lda.w Two.unused1
    bra camera_one_pad
camera_one_alone:
    lda.w PAD_UNUSED        ; the AI has player 2's: the game's words are pad 1
camera_one_pad:
    and.l CAMERA_BUTTON
    beq camera_buttons_done
    jsr p1_away
    bne camera_buttons_done
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED
    bne camera_buttons_done
    stz.w Two.camera_two
camera_buttons_done:
    rts

; Y = the character whose player took the camera. Z set: it can have it. Z clear (bne): a scene left it out, or it is player 2's
; and has no HP (player 1's: the game is over), and the other one has the camera meanwhile. DB=7E, keeps X.
camera_owner:
    lda.w Two.camera_two
    bne camera_owner_two
    jmp p1_away
camera_owner_two:
    jsr p2_away
    bne camera_owner_known
    lda.w Character.hp,y
    bne camera_owner_well
    tya                     ; no HP: a character's address, never 0
    rts
camera_owner_well:
    lda.w #0
camera_owner_known:
    rts
endif
; Y becomes the leader, unless a scene holds a character: the doors and the AI follow it, and the camera too unless
; camera_target (!CAMERA_BOY) keeps it where it was. The game's swap flashes the palette and, as its Select, ends the
; old leader's charge. DB=7E.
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
if !CAMERA
; With !CAMERA it is the one whose player took the camera, while it can have it.
endif
leads_again:
    lda.w Two.ai1     ; player 1 gave the own character to the AI: player 2's leads (camera_target keeps the camera where it was)
    bne leads_again_done
if !CAMERA
    jsr camera_owner
    beq make_leader
endif
    jmp p1_leads
leads_again_done:
    rts

; Replaces `lda.w Character.x,x : ldy.w Character.y,x` at $90:9EB5, where the field camera reads where the leader (X)
; stands (the camera's second actor after it is untouched).
; Player 1 handed the Boy to the AI while player 2 plays: the leader must be player 2's (the AI plays only the
; partner), yet the camera stays on the Boy (player 1's), which the AI walks after player 2's. Otherwise the
; leader, as in the game. DB=7E. Returns A = x, Y = y (the game's deadzone filter reads only those).
if !CAMERA
; With !CAMERA, in this order: nobody joined: the leader; the one who took it is out (camera_owner): the other one, if that one is in;
; a scene or player 2's door chose who leads (Two.scene_lead): the leader; else the one who took it, whoever leads or plays it.
endif
camera_target:
if !CAMERA
    lda.w Two.p2
    ora.w Two.p2_ai
    beq camera_target_found
    jsr camera_owner
    beq camera_target_owner
    tya
    eor.w #OTHER
    tay
    jsr away
    bne camera_target_found
    tyx
    bra camera_target_found
camera_target_owner:
if !OWN_SCRIPTS
    lda.w Two.scene_lead
if !SECOND_BOY_TALKS
    ora.w #LED_BY_SCENE
endif
    cmp.w LEADER
    beq camera_target_found
endif
    tyx
else
    lda.w Two.ai1
    beq camera_target_own
    lda.w Two.p2
    beq camera_target_found ; nobody plays: the camera stays with the leader
    jsr p1_away
    bne camera_target_found ; a scene left player 1's out: the leader, whom leader_present keeps in
    tyx
if !CAMERA_BETWEEN
    bra camera_target_found
endif
endif
camera_target_own:
if !CAMERA_BETWEEN
    ; Both characters in view (camera_both) while both are played and no scene holds them; else X alone.
    ldy.w Two.p2
    beq camera_target_found ; player 2's is the AI's
if !CAMERA
    lda.w Two.ai1
    bne camera_target_found ; player 1's is the AI's
    txa
    eor.w #OTHER
    tay                     ; the other one, to be kept in view as well
else
    cpx.w Two.p2
    beq camera_target_found ; player 2's leads: a scene left player 1's out or put player 2's in control
endif
    jsr away
    bne camera_target_found ; a scene left the other one out
    lda.w Character.hp,y
    beq camera_target_found ; the other one is dead: the one with the camera may walk on
    lda.w Boy.flags
    and.w Dog.flags
    bit.w #CHAR_SCRIPTED
    beq camera_both         ; no scene holds both
endif
camera_target_found:
    lda.w Character.x,x
    ldy.w Character.y,x
    rtl
endif
if !CAMERA_BETWEEN

; The game's deadzone filter moves the camera's goal just enough to have one place inside the room's window on the screen.
; X = the character that has the camera (player 1's, or !CAMERA's). Run for the other one and then for X, it has both inside; when they are too far apart for that, the
; second run undoes part of the first. X gives half of that part: both are as far outside the window, the camera
; is in the middle. It gives no more than CAMERA_REACH, so X stays in view. Speed, room edges and a room's own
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
    ply                     ; the goal for the other one: back in place, so that the game's own run of the filter,
    tya                     ; with X's place moved by what it gives, pulls it back only that far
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
    pea.w CAMERA_SCROLL_RTL-1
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
    sta.w Two.latch+FIELD_BOY
    sta.w Two.latch+FIELD_DOG
    stz.w Two.armed+FIELD_BOY
    stz.w Two.armed+FIELD_DOG
    ldx.w #FIELD_BOY
    lda.w LEADER
    cmp.w #DOG
    bne takes_latch
    ldx.w #FIELD_DOG
takes_latch:
    lda.w STEP_BOX
    sta.w Two.latch,x
endif
    jsr p1_away
    bne takes_held      ; only player 2's is in: it led all along, no companion target to drop
    lda.w #HOLDS_TAKEN ; the companion's target is dropped on its first controlled frame
    sta.w Two.ai_holds_p2
takes_held:
    lda.w Two.ai1     ; player 1 gave the own character to the AI meanwhile: the lead goes to the one who plays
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
    stz.w Two.ai1
if !CAMERA
    stz.w Two.camera_two
endif
if !OWN_SCRIPTS
    stz.w Two.scene_lead
endif
if !OWN_THINGS
    stz.w Second.in         ; the game's places hold what the new or loaded game put there: the first boy's
    lda.w Second.loaded
    stz.w Second.loaded
    bne session_kept        ; a save just loaded gave him his things (second_load)
    jsr second_new
session_kept:
endif
    plb
    pla
    plp
    jml init_entity_pool

; AI toggle (`AI_BUTTON`, Select by default): each pad hands its own character to the AI or takes it back
; independently, when its button is the only one down (game matcher rule). DB=7E; carry set if it acted.
ai_buttons:
    lda.w Two.unused2
    and.l AI_BUTTON+PAD_ROW_2
    beq ai_one
    lda.w Two.held2         ; as the game's matcher: it fires when the pad is Select alone. Another button down keeps the press
    eor.l AI_BUTTON+PAD_ROW_2 ; noted (not used up): letting the others go then counts, so Select first, then left released, works
    bne ai_one
    lda.l AI_BUTTON+PAD_ROW_2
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
    ldy.w Two.p2
    lda.w Character.flags,y
    bit.w #CHAR_NOT_FREE
    bne ai_two_used         ; a script holds it, and lets go of it by `active`: not the player's to hand over, as player 1's
    lda.w Two.ai1
    bne ai_two_hand         ; player 1 gave the own character to the AI: nobody plays, the camera stays
    jsr p1_away
    bne ai_two_hand         ; player 1's is out: player 2's keeps the camera and `active`, nobody steers it
    jsr p1_leads           ; alone, pad 1 steers the leader: it must be player 1's character
    bne ai_two_used         ; refused (used up): a scene holds a character, and pad 1 would steer player 2's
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
    beq ai_idle             ; one pad: no second player, nothing to hand over (and nobody switches characters)
                            ; the Dog is the AI's: the game's words are pad 1 (Two.unused1 is kept only while player 2 plays)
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
    lda.w Two.ai1
    bne ai_one_own          ; the AI has player 1's: the press takes it back
    jsr room_select
    bcs ai_room
ai_one_own:
    jsr p1_away
    bne ai_acted            ; a scene left player 1's out: nothing to hand over (the press is used up)
    lda.w Two.ai1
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
    inc.w Two.ai1
    jsr stop_charging
    bra ai_acted
ai_one_back:
if !CAMERA
    lda.w Two.p2
    bne ai_one_taken        ; player 2 plays: whoever took the camera leads (field_lead)
endif
    jsr p1_leads           ; the lead back to player 1's (when both went to the AI it stayed on player 2's)
    beq ai_one_taken
    ldx.w Two.p2
    beq ai_acted            ; refused (used up, alone): a scene holds a character, and pad 1 would steer player 2's
ai_one_taken:
    stz.w Two.ai1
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
    lda.w Two.ai1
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
; the AI stays the AI's when it leads (party_tick). A safety net: the scenes' own swaps (player_control, opcode $98) do it first, this catches
; what they leave (the game would swap back to the Boy at once: Camera: Boy, a load). Not with nobody joined. DB=7E.
leader_present:
    lda.w Two.p2        ; nobody joined (one pad): the game's choice
    ora.w Two.p2_ai
    beq present_done
    ; Player 2 gave the own to the AI and player 1 still plays: pad 1 steers the leader, so player 1's leads (also when it
    ; comes back after a stretch where only player 2's was in).
    lda.w Two.p2
    bne present_leader
    lda.w Two.ai1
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
