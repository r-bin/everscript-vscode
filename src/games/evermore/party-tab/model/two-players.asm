; Ownership: the two-player mode of the Party tab's ROM. One idea carries it: the game reads pad 1
; from PAD_HELD and PAD_UNUSED (held, minus what was used up) in some sixty places, so those words
; hold the pad of whoever acts right now and no reader changes. "Who acts" is Two.ctx: a character while
; it is controlled, the player who pressed the button while a ring menu is open, the player who
; started it while a script runs. The hooks that call it follow, grouped by goal.
;
; Two.ctx values: 0 both pads merged (nobody in particular), 2 player 1, 4 player 2.
; Entered with A/X/Y 16 bits and direct page 0. "DB=7E" marks a routine that needs data bank $7E.
;;
;; Lines that start with ";;" are notes on this file and stay out of builds. Blocks `if NAME` ... `endif`
;; are parts only some setups use; two-players.ts keeps the ones a setup needs (`PARTS`) and drops the
;; rest before it assembles, so a build holds no code it does not run, and its Asar export none either:
;;   LAYOUT        a pad's buttons differ from the game's: translated before the control code
;;   LEASH         a player who leaves the screen walks back
;;   CAMERA        a button that takes the camera to the own character
;;   AI            a button that hands the own character to the AI and takes it back
;;   PARTNER       the partner's ring button does something else than the game's (`PARTNER_RING`)
;;   LOOT          somebody else than the Boy loots (`LOOT_RULE`)
;;   TWO_BOYS      with LOOT: the Dog's place looks like the Boy, so he is the one shown looting
;;   FIRST_IS_DOG  player 1 plays the Dog, player 2 joins as the Boy
;;   WALK_ON       the join button while walking leaves, and the Dog walks on

; The game's words and values (PAD_HELD, RING_REQUESTS, the script slots, STEP_BOX, BOY, DOG, OTHER, the character
; record's fields as Character.x) come from evermore-ram.asm and evermore.asm, the headers every Evermore patch shares.

; Who acts (Two.ctx), and whose pad steers a ring menu (Two.who): a player, or 0 for nobody in particular
PLAYER_1 = 2
PLAYER_2 = 4
PLAYERS = PLAYER_1|PLAYER_2 ; eor a player with it: the other one
if PARTNER|LOOT
RULE_ROW = 4            ; a rule table: a row per player, a word per character
endif
BOTH_RINGS = RING_BOY|RING_DOG ; eor a ring with it: the other character's
; What the partner's ring button does while both play (a word per character, from the Party tab's rules)
PARTNER_NOTHING = 0
PARTNER_WHO_PRESSED = 1 ; it opens the partner's ring, steered by who pressed it
PARTNER_STEERS = 2      ; the partner's pad steers it

; Ours, in WRAM the game never touches (OUR_RAM, evermore.asm). Every field is a word unless it says otherwise.
struct Two OUR_RAM
    .held1: skip 2          ; player 1's pad: held
    .unused1: skip 2        ; held and not yet used up
    .held2: skip 2          ; player 2's pad: held
    .unused2: skip 2        ; held and not yet used up
    .ctx: skip 2            ; who acts: PLAYER_1, PLAYER_2, or 0 for both pads merged
    .busy: skip 2           ; not 0: the NMI leaves every pad word alone
    .p2: skip 2             ; player 2's character, 0 when not in
    .open_boy: skip 2       ; Two.ctx of who asked for the Boy's ring
    .open_dog: skip 2       ; ... for the Dog's
    .start: skip 2          ; frames the join button is held; ACTED: already acted on
    .away: skip 2           ; player 2's (or 1's) companion is off screen and walks back on its own
    .read1: skip 2          ; pad 1 as read this frame
    .read2: skip 2          ; pad 2 as read, then the pad the game's words get
    .keep: skip 2           ; the buttons the game has not used up (note_used)
    .who: skip 2            ; whose pad steers the ring menu asked for: a player, or 0
    .rings_before: skip 2   ; RING_REQUESTS before the control code ran, to tell its new requests
if LAYOUT
    .raw_held: skip 2       ; the pad before translation, held
    .raw_unused: skip 2     ; ... not yet used up
    .moved: skip 2          ; the translated buttons that were not used up yet
else
    skip 6                  ; unused
endif
    .rings_new: skip 2      ; the ring requests the control code just made
    skip 2                  ; unused
    .busy_slots: skip 2     ; partner_acts: script slots in use
    .partner_ctx: skip 2    ; partner_acts: the partner's player
    skip 2                  ; unused
endstruct                   ; ends at BODY_RAM, another feature's
; What the two players do on the field: step-on boxes, handing over, walking on.
struct Field BODY_RAM_END
    .latch: skip 4          ; STEP_BOX of the Boy and of the Dog, while both play
    .armed: skip 4          ; 0: came into the box other than by walking; it starts nothing until left
    .last_x: skip 4         ; where the Boy and the Dog were a frame ago
    .last_y: skip 4
    .box: skip 2            ; the script of the step-on box found (in_step_box)
if WALK_ON
    .walked: skip 2         ; counts down from the last frame player 2 held a direction
else
    skip 2                  ; unused
endif
if AI
    .ai1: skip 2            ; not 0: player 1 handed the own character to the AI, which follows player 2's
else
    skip 2                  ; unused
endif
endstruct                   ; ends at OUR_RAM_END
SLOT_CTX = OUR_SLOT_RAM-SCRIPT_SLOTS ; a word per script slot, indexed by the slot's own address

HOLD_TO_LEAVE = 60      ; frames the join button is held to leave
ACTED = $8000           ; Two.start: the press was acted on
if WALK_ON
WALKING = 20            ; the join button this soon after a direction hands over a walking character
endif
JUMP = 32               ; pixels in one frame: a script moved it
if PARTNER
RING_FIELD_ONLY = 3     ; PARTNER_RING: as PARTNER_STEERS, but not inside an open ring
endif
SLOTS_SPARE = 5         ; script slots player actions leave free (the game has no check of its own)

; ---------------------------------------------------------------- the pads, once per NMI

; Replaces the pad read at $80:847A. Y is kept; returns A = PAD_UNUSED, as the code it replaces.
nmi_pads:
    phb
    pea.w DB_WRAM
    plb
    plb
    lda.w Two.busy
    beq pads_read
    lda.w PAD_UNUSED
    plb
    rtl
pads_read:
    stz.w Two.read1
    stz.w Two.read2
    lda.l JOYSER0
    bit.w #JOYSER_PAD1
    beq pads_one
    bit.w #JOYSER_PAD2
    beq pads_first
    lda.l JOY2L
    sta.w Two.read2
pads_first:
    lda.l JOY1L
    bra pads_store
pads_one:               ; only the second port in use: it plays player 1, as in the game
    bit.w #JOYSER_PAD2
    beq pads_update
    lda.l JOY2L
pads_store:
    sta.w Two.read1
pads_update:            ; trig = held and (trig or newly pressed), per pad, then for the game's words
    lda.w Two.held1
    eor.w Two.unused1
    eor.w #$FFFF
    and.w Two.read1
    sta.w Two.unused1
    lda.w Two.read1
    sta.w Two.held1
    lda.w Two.held2
    eor.w Two.unused2
    eor.w #$FFFF
    and.w Two.read2
    sta.w Two.unused2
    lda.w Two.read2
    sta.w Two.held2
    lda.w Two.ctx
    beq pads_both
    cmp.w #PLAYER_2
    beq pads_main
pads_mine:
    lda.w Two.read1
    sta.w Two.read2
    bra pads_main
pads_both:
    lda.w Two.p2
    beq pads_mine
    lda.w Two.read1
    tsb.w Two.read2
pads_main:
    lda.w PAD_HELD
    eor.w PAD_UNUSED
    eor.w #$FFFF
    and.w Two.read2
    sta.w PAD_UNUSED
    lda.w Two.read2
    sta.w PAD_HELD
    lda.w PAD_UNUSED
    plb
    rtl

; Puts the pad of Two.ctx A in the game's words; what was used up of the old one is noted first.
; DB=7E. Keeps X and Y.
set_ctx:
    cmp.w #PLAYER_2
    bne set_ctx_known
    lda.w Two.p2
    beq set_ctx_known   ; player 2 left: nobody in particular (A = 0)
    lda.w #PLAYER_2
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

note_used:              ; what the game used up of the words, taken off the pads of Two.ctx
    lda.w PAD_HELD
    eor.w PAD_UNUSED
    eor.w #$FFFF
    sta.w Two.keep
    lda.w Two.ctx
    cmp.w #PLAYER_2
    beq used_two
    lda.w Two.unused1
    and.w Two.keep
    sta.w Two.unused1
    lda.w Two.ctx
    bne used_done
used_two:
    lda.w Two.unused2
    and.w Two.keep
    sta.w Two.unused2
used_done:
    rts

load_ctx:               ; the game's words from the pads of Two.ctx
    lda.w Two.ctx
    cmp.w #PLAYER_2
    beq load_two
    lda.w Two.held1
    sta.w PAD_HELD
    lda.w Two.unused1
    sta.w PAD_UNUSED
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
; Y = the character. DB=7E.
party_tick:
    lda.w Two.p2
    bne tick_joined
    cpy.w LEADER
    beq tick_alone
    jmp follow
tick_alone:
    lda.w #PLAYER_1
    bra drive
tick_joined:
    lda.w #PLAYER_1
    cpy.w Two.p2
    bne tick_whose
    lda.w #PLAYER_2
tick_whose:
    sta.w Two.who
    cpy.w LEADER
if AI
    bne tick_partner
    cmp.w #PLAYER_1
    bne drive_who
    lda.w Field.ai1           ; a script gave player 1's character the camera: it is played again
    beq drive_who
    stz.w Field.ai1
    jsr drop_target
    bra drive_who
tick_partner:
    cmp.w #PLAYER_1
    bne tick_leash
    lda.w Field.ai1
    beq tick_leash
    jmp follow
tick_leash:
else
    beq drive_who
endif
if LEASH
    jsr on_screen       ; off screen: walks back by the game's own following
    bcs tick_visible
    lda.w Two.away
    bne follow
    inc.w Two.away
    jsr follow_anchor
    bra follow
tick_visible:
endif
    lda.w Two.away
    beq drive_who
    stz.w Two.away
    jsr drop_target
drive_who:
    lda.w Two.who
drive:
    ldx.w Two.ctx
    phx
    jsr set_ctx
    lda.w RING_REQUESTS
    and.w #BOTH_RINGS
    sta.w Two.rings_before
    inc.w Two.busy          ; the NMI leaves the words alone while the character is steered
if LAYOUT
    jsr layout_in
endif
    cpy.w #DOG
    beq drive_dog
    jsl player_human_control_boy
    bra drive_done
drive_dog:
    jsl player_human_control_dog
drive_done:
if LAYOUT
    jsr layout_out
endif
    dec.w Two.busy
    jsr ring_rule
    pla
    jsr set_ctx
    rtl
follow:
    cpy.w #DOG
    beq follow_dog
    jml ai_companion_boy+8     ; the game's own following, past its first test (the controlled Boy is the pad's)
follow_dog:
    jml ai_companion_dog_follow

if LEASH
; Carry set: the character Y is on screen. Coming back takes more than staying. Keeps Y. DB=7E.
on_screen:
    ldx.w #0
    lda.w Two.away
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

; The AI takes over the character Y: its place on the leader's trail is here, now. Keeps Y. DB=7E.
follow_anchor:
    ldx.w Character.trail_anchor,y
    bmi follow_anchored
    stx.b ENTITY_ARG
    lda.b ENTITY
    pha
    sty.b ENTITY
    phy
    jsl companion_waypoint_anchor_init
    ply
    pla
    sta.b ENTITY
follow_anchored:
    rts

; A player takes over the character Y: forget where the AI was going. Keeps Y. DB=7E.
drop_target:
    ldx.w Character.waypoint,y
    bmi drop_none
    phy
    jsl waypoint_node_release
    ply
    sta.w Character.waypoint,y
drop_none:
    rts

if LAYOUT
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
    eor.w #$FFFF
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

; Replaces "the leader has no charge limit" at $8F:CC77. Carry set: no limit for the character Y.
charge_limit:
    cpy.w #BOY
    bcc charge_free
    cpy.w LEADER
    beq charge_free
    lda.w Two.p2
    beq charge_limited
    lda.w Two.away
    beq charge_free
charge_limited:
    clc
    rtl
charge_free:
    sec
    rtl

; ---------------------------------------------------------------- ring menus

; The requests the control code just made, sent to the ring the rule names. Two.who: whose pad steers it. DB=7E.
ring_rule:
    lda.w Two.rings_before
    eor.w #$FFFF
    and.w RING_REQUESTS
    and.w #BOTH_RINGS
    bne ring_asked
    rts
ring_asked:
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
if PARTNER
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
ring_ruled:
    rts

if PARTNER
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
    phb
    pea.w DB_WRAM
    plb
    plb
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

; Replaces the two calls that open a ring ($8E:E520, $8E:E53F): its buttons are the asker's.
ring_open:
    phb
    pea.w DB_WRAM
    plb
    plb
    lda.w RING_CALLER
    cmp.w #DOG
    beq ring_open_dog
    lda.w Two.open_boy
    bra ring_opened
ring_open_dog:
    lda.w Two.open_dog
ring_opened:
    jsr set_ctx
    plb
    lda.l WRAM+RING_CALLER
    jsl conditional_setup_hook
    bra ctx_none

; ---------------------------------------------------------------- scripts

; Replaces `jsl reset_per_room_state` in enter_room and in the opcode that loads a room: a new room
; starts with nobody acting, whoever opened the door, so its enter script means the camera's character.
room_enter:
    jsl reset_per_room_state
    lda.w #0
    sta.l WRAM+Field.armed
    sta.l WRAM+Field.armed+2
ctx_none:               ; Two.ctx 0, every register kept, any DB
    phb
    pea.w DB_WRAM
    plb
    plb
    pha
    stz.w Two.busy
    lda.w #0
    jsr set_ctx
    pla
    plb
    rtl

; A new script slot X belongs to whoever acts now. Replaces `lda #2 : sta 3,x` of the allocator. DB=7E.
slot_new:
    lda.w Two.ctx
    sta.w SLOT_CTX,x
    lda.w #SLOT_RUNS
    sta.w ScriptSlot.state,x
    rtl

; Around one script's turn in the scheduler ($8C:D011, $8C:D01B). DB=7E.
slot_turn:
    stx.b RUN_INDEX
    sty.b SCRIPT_SLOT
    lda.w SLOT_CTX,y
    jsr set_ctx
    lda.w Two.p2
    beq slot_turns
    jsr latch_load      ; a script that waits until its box is left means its own player's
slot_turns:
    rtl
slot_done:
    lda.w #0
    jsr set_ctx
    ldx.b RUN_INDEX
    inx
    inx
    rtl

; A = the character that acts: the one a script means by "active". Keeps X and Y.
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

; The script operands `active`, `inactive` and `camera_on_dog`.
operand_active:
if LOOT
    jsr loot_test
    bcs operand_active_set
endif
    jsr actor
operand_active_set:
    sta.b ARG
    rtl
operand_inactive:
    jsr actor
    cmp.w #0
    beq operand_inactive_set
    eor.w #OTHER
operand_inactive_set:
    sta.b ARG
    rtl
operand_on_dog:         ; Z set: the acting character is the Dog
    jsr actor
    cmp.l WRAM+DOG_PTR
    rtl

if LOOT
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
    jsr actor_index
    lda.l LOOT_RULE,x
    sec
    rts
endif

if PARTNER|LOOT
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

if TWO_BOYS
; `boy` in "animate boy, loot": the looter, when it has the Boy's pictures. Replaces `lda $0F3E : sta $02`.
operand_boy:
    jsr in_loot_script
    bcc operand_the_boy
    lda.b SCRIPT_PC
    cmp.w #LOOT_ANIMATES_BOY&$FFFF
    bne operand_the_boy
    jsr actor
    bra operand_boy_set
operand_the_boy:
    lda.l WRAM+BOY_PTR
operand_boy_set:
    sta.b ARG
    rtl
endif

if LOOT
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
    jsr actor
    cmp.w #DOG
    bne looter_boy
    lda.w #FREEZE_DOG
    rts
looter_boy:
    lda.w #FREEZE_BOY
    rts
endif

if LOOT|TWO_BOYS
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

; "Put this character in control" (opcode $98), A = whom: the camera goes there, and the script goes
; on as nobody's, so that `active` is the one it asked for.
script_control:
    phb
    pea.w DB_WRAM
    plb
    plb
    cmp.w LEADER
    beq script_controls
    jsl character_swap_palette_flash_and_camera_retarget
    stz.w Two.away
script_controls:
    ldx.b SCRIPT_SLOT
    stz.w SLOT_CTX,x
    lda.w #0
    jsr set_ctx
    plb
    rtl

; B in front of a sign or pot, and talking: not while the partner's own script holds the partner, or a
; text waits. Two such scripts at once would share the words they pass on (LOOT_MAILBOX and others).
; DB=7E. check_trigger replaces the calls of $8F:AC84, talk the one of $8C:CE4D in the talk code.
check_trigger:
    jsr partner_acts
    bcs check_refused
    jsl player_b_trigger_search_box_setup
check_refused:
    rtl
talk:
    pha
    jsr partner_acts
    pla
    bcs talk_refused
    jsl script_start_entity_event_script
talk_refused:
    rtl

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
    stz.w Two.busy_slots
    lda.w Two.p2
    ldx.w Two.ctx
    cpx.w #PLAYER_2
    bne partner_is
    eor.w #OTHER
partner_is:
    tay
    lda.w Character.flags,y
    and.w #CHAR_SCRIPTED
    tax                 ; not 0: the partner is held by a script
    ldy.w #SCRIPT_SLOTS
partner_slot:
    lda.w ScriptSlot.state,y
    beq partner_next
    inc.w Two.busy_slots
    txa
    beq partner_next
    lda.w SLOT_CTX,y
    cmp.w Two.partner_ctx
    beq partner_found
partner_next:
    tya
    clc
    adc.w #SCRIPT_SLOT_SIZE
    tay
    cpy.w #SCRIPT_RUN_LIST
    bcc partner_slot
    lda.w Two.busy_slots
    cmp.w #SCRIPT_SLOT_COUNT-SLOTS_SPARE ; carry set when too few are left
    ply
    plx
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

; ---------------------------------------------------------------- step-on boxes

; Replaces the game's test for the leader at $8F:B06D, which the hook's branch then skips to its rtl. Alone, the
; game's test as it was (leader_step_on_test, leader_step_on_cell_test). While both play, each starts the boxes walked
; into and owns the script; a character the AI plays starts none, as in the game. DB=7E.
;; A jml into this, returning to the game's own test alone, hung the game once player 2 joined (v0.572, not understood).
step_on:
    lda.w Two.p2
    bne step_both
    ldy.w LEADER
    lda.w Character.flags,y
    bit.w #CHAR_HELD
    bne step_none
    lda.w Character.cell_flags,y
    bit.w #CELL_TRIGGER
    bne step_search
    lda.w #NO_BOX
    sta.w STEP_BOX
step_none:
    rtl
step_search:
    sty.b ENTITY
    jsl step_on_trigger_search
    rtl
step_both:
    lda.w Two.ctx
    pha
    ldy.w #BOY
    ldx.w #0
    jsr step_character
    ldy.w #DOG
    ldx.w #2
    jsr step_character
    pla
    jsr set_ctx
    jsr latch_load
    rtl

; Y = the character, X = 0 the Boy, 2 the Dog. Keeps both.
step_character:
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
    lda.w Two.away
if AI
    ora.w Field.ai1
endif
    beq step_plays
    stz.w Field.armed,x       ; the AI walks it back
    lda.w #NO_BOX
    sta.w Field.latch,x
    bra step_place
step_plays:
    lda.w Character.flags,y
    bit.w #CHAR_HELD
    bne step_place
    lda.w Character.cell_flags,y
    bit.w #CELL_TRIGGER
    bne step_marked
    lda.w #NO_BOX
    sta.w Field.latch,x
step_arm:
    lda.w #1
    sta.w Field.armed,x
step_place:
    lda.w Character.x,y
    sta.w Field.last_x,x
    lda.w Character.y,y
    sta.w Field.last_y,x
    rts
step_marked:
    jsr find_box
    bcc step_arm
    lda.w Field.box
    cmp.w Field.latch,x
    beq step_place
    cpy.w LEADER
    beq step_into
    lda.w Field.armed,x
    beq step_latch
step_into:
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
    eor.w #$FFFF
    inc a
is_jump_far:
    cmp.w #JUMP
    rts

; Carry set: the character Y stands in a step-on box; Field.box = its script. The boxes are StepBox records, in
; 16-pixel cells. Y walks a record field by field; a test that fails skips the rest of it. Keeps X and Y. DB=7E.
find_box:
    lda.w Character.x,y
    lsr a
    lsr a
    lsr a
    lsr a
    clc
    adc.w ROOM_ORIGIN_X
    sta.b POINT_X
    lda.w Character.y,y
    lsr a
    lsr a
    lsr a
    lsr a
    clc
    adc.w ROOM_ORIGIN_Y
    sta.b POINT_Y
    lda.w STEP_BOXES            ; the 24-bit pointer, as two overlapping words
    sta.b LONG_PTR
    lda.w STEP_BOXES+1
    sta.b LONG_PTR+1
    phy
    ldy.w #0
    sep #$20
box_next:
    cpy.w STEP_BOXES_END
    bcs box_none
    lda.b POINT_Y
    cmp.b [LONG_PTR],y          ; StepBox.top
    bcc box_failed_top
    iny
    lda.b POINT_X
    cmp.b [LONG_PTR],y          ; StepBox.left
    bcc box_failed_left
    iny
    lda.b POINT_Y
    cmp.b [LONG_PTR],y          ; StepBox.bottom
    bcs box_failed_bottom
    iny
    lda.b POINT_X
    cmp.b [LONG_PTR],y          ; StepBox.right
    bcs box_failed_right
    rep #$20
    iny
    lda.b [LONG_PTR],y          ; StepBox.script
    sta.w Field.box
    ply
    sec
    rts
box_failed_top:                 ; Y at the field that failed: on to the next StepBox
    iny
box_failed_left:
    iny
box_failed_bottom:
    iny
box_failed_right:
    iny
    iny                         ; past StepBox.script
    iny
    bra box_next
box_none:
    rep #$20
    ply
    clc
    rts

; Carry set: a script waits until Field.box is left (SLOT_WAITS_FOR_BOX; in the game only the desert's wind). Keeps X and Y.
box_waited_for:
    phx
    ldx.w #SCRIPT_SLOTS
box_slot:
    lda.w ScriptSlot.state,x
    cmp.w #SLOT_WAITS_FOR_BOX
    bne box_slot_next
    lda.w ScriptSlot.box,x
    cmp.w Field.box
    beq box_held
box_slot_next:
    txa
    clc
    adc.w #SCRIPT_SLOT_SIZE
    tax
    cpx.w #SCRIPT_RUN_LIST
    bcc box_slot
    plx
    clc
    rts
box_held:
    plx
    sec
    rts

; Replaces `lda STEP_BOX : cmp 5,y` at $8C:D05C, the wait for a box to be left. Z set: one of them is still in it.
step_left:
    lda.w Two.p2
    beq step_left_one
    lda.w Field.latch
    cmp.w ScriptSlot.box,y
    beq step_left_done
    lda.w Field.latch+2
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
    lda.w Field.latch
    bra latch_loaded
latch_dog:
    lda.w Field.latch+2
latch_loaded:
    sta.w STEP_BOX
    rts

; ---------------------------------------------------------------- joining, leaving, the camera

; Replaces the call of joypad_sequence_matcher in the field tick ($8E:E426).
field_pads:
    phb
    pea.w DB_WRAM
    plb
    plb
    lda.w SCRIPT_BUSY
    bne pads_vanilla    ; a wait inside a script: its pad stays
    lda.w LEADER
    beq pads_vanilla
    stz.w Two.busy
    lda.w #0
    jsr set_ctx
    inc.w Two.busy
    jsr note_used
    dec.w Two.busy
    jsr join_button
if AI
    jsr ai_buttons
    bcs camera_done     ; acted: the game's own Select must not see that press as well
endif
    lda.w Two.p2
    beq pads_vanilla
if CAMERA
if AI
    lda.w Field.ai1           ; the AI has player 1's character: it cannot have the camera
    bne camera_two
endif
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
    beq camera_done
    trb.w Two.unused2
    ldy.w Two.p2
    jsr take_camera
endif
camera_done:
    inc.w Two.busy
    jsr load_ctx
    dec.w Two.busy
    plb
    rtl
pads_vanilla:
    plb
    jml joypad_sequence_matcher ; Select with one player

if CAMERA
; The camera, and with it the doors, go to the character Y. DB=7E.
take_camera:
    ldx.w SELECT_SCRIPT ; a room may have put a script on Select: it runs instead
    bmi camera_switch
    ldy.w LEADER
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED
    bne camera_kept
    jsl launch_trigger_script
    lda.w #NO_SCRIPT
    sta.w SELECT_SCRIPT
    rts
endif
; The camera to the character Y, unless a scene holds one of them. DB=7E.
camera_switch:
    cpy.w LEADER
    beq camera_kept
    lda.w Boy.flags
    ora.w Dog.flags
    bit.w #CHAR_SCRIPTED
    bne camera_kept
    jsl character_swap_palette_flash_and_camera_retarget
    stz.w Two.away
camera_kept:
    rts

; Player 2's join button: in; then a tap swaps the characters and holding it leaves. DB=7E.
join_button:
if WALK_ON
    lda.w Two.held2            ; a tap while walking leaves too, with the Dog walking on
    bit.w #PAD_DPAD
    beq join_stands
    lda.w #WALKING+1
    sta.w Field.walked
join_stands:
    lda.w Field.walked
    beq join_read
    dec.w Field.walked
join_read:
endif
    lda.w Two.held2
    and.l JOIN_BUTTON
    beq join_released
    trb.w Two.unused2
    lda.w Two.start
    bmi join_waits
    inc a
    sta.w Two.start
    cmp.w #1
    bne join_held
    lda.w Two.p2
if WALK_ON
    bne join_again
else
    bne join_waits      ; in already: the release swaps
endif
    jsr join
    bra join_handled
if WALK_ON
join_again:
    lda.w Field.walked
    beq join_waits
    jsr hand_over
    bra join_handled
endif
join_held:
    cmp.w #HOLD_TO_LEAVE
    bcc join_waits
    lda.w Two.p2
    beq join_handled
    jsr leave
join_handled:
    lda.w #ACTED
    sta.w Two.start
join_waits:
    rts
join_released:
    lda.w Two.start
    stz.w Two.start
    beq join_waits
    bmi join_waits
    lda.w Two.p2
    beq join_waits
    ; a tap: swap, when both can be controlled and player 1's is not the AI's
if AI
    lda.w Field.ai1
    bne join_waits
endif
    lda.w Boy.flags
    ora.w Dog.flags
    bit.w #CHAR_NOT_FREE
    bne join_waits
    lda.w Two.p2
    eor.w #OTHER
    sta.w Two.p2
if CAMERA
else
    eor.w #OTHER        ; camera stays on player 1 when no camera button is set
    tay
    jsr camera_switch
endif
    jsr stop_charging
    bra chime

join:
if FIRST_IS_DOG
    lda.w #BOY          ; player 1 plays the Dog
else
    lda.w LEADER
    eor.w #OTHER
endif
    sta.w Two.p2
    lda.w #NO_BOX       ; the boxes: the leader's goes on, the other starts where the AI brought it
    sta.w Field.latch
    sta.w Field.latch+2
    stz.w Field.armed
    stz.w Field.armed+2
    ldx.w #0
    lda.w LEADER
    cmp.w #DOG
    bne join_latch
    inx
    inx
join_latch:
    lda.w STEP_BOX
    sta.w Field.latch,x
    lda.w #1            ; the companion's target is dropped on its first controlled frame
    sta.w Two.away
    bra chime

leave:
    lda.w Two.p2
    eor.w #OTHER
    tay
if AI
    lda.w Field.ai1           ; player 1 gets the own character back
    beq leave_camera
    stz.w Field.ai1
    jsr drop_target
leave_camera:
endif
    jsr camera_switch   ; player 1 keeps the own character, when it can have the camera
    stz.w Two.p2
    jsr latch_load
    lda.w Two.away
    bne left
    lda.w LEADER
    eor.w #OTHER
    tay
    jsr follow_anchor
left:
    stz.w Two.away
    jsr stop_charging
chime:
    lda.w #SOUND_CHARGED
    jsl play_sound
    rts

if WALK_ON
; Leaves, and the Dog's AI goes on the way he faces: the idle walk the game's AI itself starts now and
; then. In the game the same comes of a direction and Select, when the AI happened to be in that state.
hand_over:
    lda.w Two.p2
    pha
    jsr leave
    pla
    cmp.w #DOG
    bne handed_over     ; the Boy's AI has no walk of its own
    cmp.w LEADER
    beq handed_over
    lda.w Dog.flags
    bit.w #CHAR_NOT_FREE
    bne handed_over
    lda.w Dog.hp
    beq handed_over
    lda.w #AI_IDLE_WALK
    sta.w Dog.ai_state
    ldx.w FORM_WALK
    ldy.w #DOG
    jsl entity_set_flag_0040 ; then starts the animation
handed_over:
    rts
endif

if AI
; The button that hands the own character to the AI and takes it back (`AI_BUTTON`, Select in the
; Default rule set). The AI follows the other player's character as the game's partner does, leash and
; all; nobody switches characters. Player 2's comes in and leaves by it. Player 1's works while both
; play: player 2 gets the camera. DB=7E. Carry set: it acted.
ai_buttons:
    lda.w Two.unused2
    and.l AI_BUTTON+2
    beq ai_one
    trb.w Two.unused2
    lda.w Two.p2
    bne ai_two_leaves
    jsr join
    sec
    rts
ai_two_leaves:
    jsr leave
    sec
    rts
ai_one:
    lda.w Two.p2
    beq ai_done
    lda.w Two.unused1
    and.l AI_BUTTON
    beq ai_done
    trb.w Two.unused1
    lda.w Field.ai1
    bne ai_one_back
    ldy.w Two.p2            ; the camera to player 2's character first; a held scene refuses it
    jsr camera_switch
    lda.w LEADER
    cmp.w Two.p2
    bne ai_done
    eor.w #OTHER
    tay
    jsr follow_anchor
    inc.w Field.ai1
    jsr stop_charging
    bra ai_acted
ai_one_back:
    stz.w Field.ai1
    lda.w Two.p2
    eor.w #OTHER
    tay
    jsr drop_target
ai_acted:
    jsr chime
    sec
    rts
ai_done:
    clc
    rts
endif

; Neither goes on charging an attack the other pad began.
stop_charging:
    lda.w #CHAR2_CHARGING
    trb.w Boy.flags2
    trb.w Dog.flags2
    rts

