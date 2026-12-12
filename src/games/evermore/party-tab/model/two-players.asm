; Ownership: the two-player mode of the Party tab's ROM. One idea carries it: the game reads pad 1
; from $0EC6 (held) and $0104 (held, minus what was used up) in some sixty places, so those words
; hold the pad of whoever acts right now and no reader changes. "Who acts" is CTX: a character while
; it is controlled, the player who pressed the button while a ring menu is open, the player who
; started it while a script runs. two-players.ts assembles this file, places it and writes the hooks.
;
; CTX values: 0 both pads merged (nobody in particular), 2 player 1, 4 player 2.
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

; BOY, DOG and LEADER come from evermore.asm, the header every Evermore patch shares.
OTHER = $01BE           ; BOY eor DOG

; The game's own words
HELD = $0EC6
TRIG = $0104
RINGS = $05A9           ; ring requests: 2 the Boy's, 4 the Dog's
SCRIPT_BUSY = $1436     ; a script runs: the field tick inside it is a wait (text, menu)
SLOTS = $28FC
SLOTS_END = $2F28
SLOT_SIZE = $4F
STEP_BOX = $2429        ; the step-on box the character stands in (its script id), $FFFF none

; Ours, in WRAM the game never touches
H1 = $AE00
T1 = $AE02
H2 = $AE04
T2 = $AE06
CTX = $AE08
BUSY = $AE0A            ; not 0: the NMI leaves every pad word alone
P2 = $AE0C              ; player 2's character, 0 when not in
OPEN_BOY = $AE0E        ; CTX of who asked for the Boy's ring
OPEN_DOG = $AE10
START = $AE12           ; frames the join button is held; negative: already acted on
AWAY = $AE14            ; player 2's (or 1's) companion is off screen and walks back on its own
R1 = $AE16
R2 = $AE18
KEEP = $AE1A
WHO = $AE1C
RING0 = $AE1E
if LAYOUT
RAWH = $AE20
RAWT = $AE22
CANT = $AE24
endif
RING_NEW = $AE26
COUNT = $AE2A
PARTNER_CTX = $AE2C
;; $AE30-$AE39 are boy-body.asm's.
LATCH = $AE3A           ; STEP_BOX of the Boy and of the Dog, while both play
ARMED = $AE3E           ; 0: came into the box other than by walking; it starts nothing until left
LAST_X = $AE42          ; where the Boy and the Dog were a frame ago
LAST_Y = $AE46
BOX = $AE4A
if WALK_ON
WALKED = $AE4C          ; counts down from the last frame player 2 held a direction
endif
if AI
AI1 = $AE4E             ; not 0: player 1 handed the own character to the AI, which follows player 2's
endif
SLOT_CTX = $B000-SLOTS ; a word per script slot, indexed by the slot's own address

HOLD_TO_LEAVE = 60
if WALK_ON
WALKING = 20            ; the join button this soon after a direction hands over a walking character
IDLE_WALK = $000D       ; the Dog's idle state +$78: straight on, until a wall or the leash
endif
JUMP = 32               ; pixels in one frame: a script moved it
if PARTNER
RING_FIELD_ONLY = 3     ; PARTNER_RING: 0 no, 1 who pressed steers, 2 the partner steers, 3 as 2, not inside a ring
endif
SOUND = $0018           ; the chime of a full charge
SLOTS_SPARE = 5         ; script slots player actions leave free (the game has no check of its own)

; ---------------------------------------------------------------- the pads, once per NMI

; Replaces the pad read at $80:847A. Y is kept; returns A = TRIG, as the code it replaces.
nmi_pads:
    phb
    pea $7E7E
    plb
    plb
    lda.w BUSY
    beq pads_read
    lda.w TRIG
    plb
    rtl
pads_read:
    stz.w R1
    stz.w R2
    lda.l $004016       ; bit 0: pad 1 plugged in, bit 8 ($4017): pad 2
    bit.w #$0001
    beq pads_one
    bit.w #$0100
    beq pads_first
    lda.l $00421A
    sta.w R2
pads_first:
    lda.l $004218
    bra pads_store
pads_one:               ; only the second port in use: it plays player 1, as in the game
    bit.w #$0100
    beq pads_update
    lda.l $00421A
pads_store:
    sta.w R1
pads_update:            ; trig = held and (trig or newly pressed), per pad, then for the game's words
    lda.w H1
    eor.w T1
    eor.w #$FFFF
    and.w R1
    sta.w T1
    lda.w R1
    sta.w H1
    lda.w H2
    eor.w T2
    eor.w #$FFFF
    and.w R2
    sta.w T2
    lda.w R2
    sta.w H2
    lda.w CTX
    beq pads_both
    cmp.w #4
    beq pads_main
pads_mine:
    lda.w R1
    sta.w R2
    bra pads_main
pads_both:
    lda.w P2
    beq pads_mine
    lda.w R1
    tsb.w R2
pads_main:
    lda.w HELD
    eor.w TRIG
    eor.w #$FFFF
    and.w R2
    sta.w TRIG
    lda.w R2
    sta.w HELD
    lda.w TRIG
    plb
    rtl

; Puts the pad of CTX A in the game's words; what was used up of the old one is noted first.
; DB=7E. Keeps X and Y.
set_ctx:
    cmp.w #4
    bne set_ctx_known
    lda.w P2
    beq set_ctx_known   ; player 2 left: nobody in particular (A = 0)
    lda.w #4
set_ctx_known:
    cmp.w CTX
    bne switch_ctx
    rts
switch_ctx:
    inc.w BUSY
    pha
    jsr note_used
    pla
    sta.w CTX
    jsr load_ctx
    dec.w BUSY
    rts

note_used:              ; what the game used up of the words, taken off the pads of CTX
    lda.w HELD
    eor.w TRIG
    eor.w #$FFFF
    sta.w KEEP
    lda.w CTX
    cmp.w #4
    beq used_two
    lda.w T1
    and.w KEEP
    sta.w T1
    lda.w CTX
    bne used_done
used_two:
    lda.w T2
    and.w KEEP
    sta.w T2
used_done:
    rts

load_ctx:               ; the game's words from the pads of CTX
    lda.w CTX
    cmp.w #4
    beq load_two
    lda.w H1
    sta.w HELD
    lda.w T1
    sta.w TRIG
    lda.w CTX
    bne load_done
    lda.w P2
    beq load_done
    lda.w H2
    tsb.w HELD
    lda.w T2
    tsb.w TRIG
    bra load_done
load_two:
    lda.w H2
    sta.w HELD
    lda.w T2
    sta.w TRIG
load_done:
    rts

; ---------------------------------------------------------------- characters

; Replaces the choice "leader: the pad, other: the AI" of both party behaviours ($8F:D05E, $8F:D0A8).
; Y = the character. DB=7E.
party_tick:
    lda.w P2
    bne tick_joined
    cpy.w LEADER
    beq tick_alone
    jmp follow
tick_alone:
    lda.w #2
    bra drive
tick_joined:
    lda.w #2
    cpy.w P2
    bne tick_whose
    lda.w #4
tick_whose:
    sta.w WHO
    cpy.w LEADER
if AI
    bne tick_partner
    cmp.w #2
    bne drive_who
    lda.w AI1           ; a script gave player 1's character the camera: it is played again
    beq drive_who
    stz.w AI1
    jsr drop_target
    bra drive_who
tick_partner:
    cmp.w #2
    bne tick_leash
    lda.w AI1
    beq tick_leash
    jmp follow
tick_leash:
else
    beq drive_who
endif
if LEASH
    jsr on_screen       ; off screen: walks back by the game's own following
    bcs tick_visible
    lda.w AWAY
    bne follow
    inc.w AWAY
    jsr follow_anchor
    bra follow
endif
tick_visible:
    lda.w AWAY
    beq drive_who
    stz.w AWAY
    jsr drop_target
drive_who:
    lda.w WHO
drive:
    ldx.w CTX
    phx
    jsr set_ctx
    lda.w RINGS
    and.w #6
    sta.w RING0
    inc.w BUSY          ; the NMI leaves the words alone while the character is steered
if LAYOUT
    jsr layout_in
endif
    cpy.w #DOG
    beq drive_dog
    jsl $8FCD88         ; player_human_control_boy
    bra drive_done
drive_dog:
    jsl $8FCECC         ; player_human_control_dog
drive_done:
if LAYOUT
    jsr layout_out
endif
    dec.w BUSY
    jsr ring_rule
    pla
    jsr set_ctx
    rtl
follow:
    cpy.w #DOG
    beq follow_dog
    jml $8FD066
follow_dog:
    jml $8FD0B0

if LEASH
; Carry set: the character Y is on screen. Coming back takes more than staying. Keeps Y. DB=7E.
on_screen:
    ldx.w #0
    lda.w AWAY
    beq on_screen_test
    ldx.w #2
on_screen_test:
    lda.w $001A,y
    sec
    sbc.w $2401         ; the camera's left edge
    sec
    sbc.l MARGIN,x
    bmi off_screen
    cmp.l WIDTH,x
    bcs off_screen
    lda.w $001C,y
    sec
    sbc.w $2405         ; the camera's top edge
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
    ldx.w $0098,y
    bmi follow_anchored
    stx.b $4E
    lda.b $4C
    pha
    sty.b $4C
    phy
    jsl $8F9937         ; companion_waypoint_anchor_init
    ply
    pla
    sta.b $4C
follow_anchored:
    rts

; A player takes over the character Y: forget where the AI was going. Keeps Y. DB=7E.
drop_target:
    ldx.w $006A,y
    bmi drop_none
    phy
    jsl $8F9916         ; waypoint_node_release
    ply
    sta.w $006A,y
drop_none:
    rts

if LAYOUT
; The layout of the pad in CTX, as the buttons the game's code asks for. DB=7E, keeps Y.
layout_in:
    phy
    lda.w CTX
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
    lda.w HELD
    sta.w RAWH
    and.w #$0F00
    sta.w HELD
    lda.w TRIG
    sta.w RAWT
    and.w #$0F00
    sta.w TRIG
    ldy.w #8
layout_in_next:
    lda.l LAYOUT,x
    and.w RAWH
    beq layout_in_step
    lda.l LAYOUT+2,x
    tsb.w HELD
    lda.l LAYOUT,x
    and.w RAWT
    beq layout_in_step
    lda.l LAYOUT+2,x
    tsb.w TRIG
layout_in_step:
    inx
    inx
    inx
    inx
    dey
    bne layout_in_next
    lda.w TRIG
    sta.w CANT
layout_in_done:
    ply
    rts

layout_out:
    lda.w CTX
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
    lda.w TRIG          ; used up: was set, is not any more
    eor.w #$FFFF
    and.w CANT
    sta.w CANT
    ldy.w #8
layout_out_next:
    lda.l LAYOUT+2,x
    and.w CANT
    beq layout_out_step
    lda.l LAYOUT,x
    trb.w RAWT
layout_out_step:
    inx
    inx
    inx
    inx
    dey
    bne layout_out_next
    lda.w RAWH
    sta.w HELD
    lda.w RAWT
    sta.w TRIG
layout_out_done:
    rts
endif

; Replaces "the leader has no charge limit" at $8F:CC77. Carry set: no limit for the character Y.
charge_limit:
    cpy.w #BOY
    bcc charge_free
    cpy.w LEADER
    beq charge_free
    lda.w P2
    beq charge_limited
    lda.w AWAY
    beq charge_free
charge_limited:
    clc
    rtl
charge_free:
    sec
    rtl

; ---------------------------------------------------------------- ring menus

; The requests the control code just made, sent to the ring the rule names. WHO: whose pad steers it. DB=7E.
ring_rule:
    lda.w RING0
    eor.w #$FFFF
    and.w RINGS
    and.w #6
    bne ring_asked
    rts
ring_asked:
    sta.w RING_NEW
    trb.w RINGS
    lda.w CTX
    sta.w WHO           ; table index: 8 per player, 4 per character, 2 for the partner's
    dec a
    dec a
    asl a
    asl a
    tax
    ldy.b $4C
    lda.w #2
    cpy.w #DOG
    bne ring_own
    inx
    inx
    inx
    inx
    lda.w #4
ring_own:
    bit.w RING_NEW
    beq ring_other
    pha
    lda.l RING_RULE,x
    jsr ring_request
    pla
ring_other:
    eor.w #6
    bit.w RING_NEW
    beq ring_ruled
if PARTNER
    jsr partner_ring
    bcc ring_ruled
    cmp.w #2
    bcc ring_partner
    lda.w CTX           ; handed over: the partner's pad steers
    eor.w #6
    sta.w WHO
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
    lda.l $7E0000+P2
    beq partner_ring_free
    phx
    jsr actor_index
    lda.l PARTNER_RING,x
    plx
    cmp.w #1            ; carry set: allowed
    rts
partner_ring_free:
    lda.w #1
    sec
    rts

; In an open ring the partner button changes to the other character's. Replaces `lda $05AB : bit #1`
; at $8E:AE59; Z clear: not now.
ring_switch:
    jsr partner_ring
    bcc ring_stays
    cmp.w #RING_FIELD_ONLY
    beq ring_stays
    lda.l $7E05AB
    bit.w #$0001
    rtl
ring_stays:
    lda.w #1
    rtl

; The change itself. Replaces `jsl $808597` (uses up the buttons A) at $8E:AE79: the menu may come with its player.
ring_handed:
    phb
    pea $7E7E
    plb
    plb
    trb.w TRIG
    jsr partner_ring
    cmp.w #2
    bne ring_kept
    lda.w CTX
    eor.w #6
    jsr set_ctx
ring_kept:
    plb
    rtl
endif

; Asks for the ring A (2 the Boy's, 4 the Dog's, 0 none), steered by WHO, when its character is free. Keeps X.
ring_request:
    cmp.w #2
    beq ring_request_boy
    cmp.w #4
    bne ring_no_request
    lda.w DOG+$10
    bit.w #$1021
    bne ring_no_request
    lda.w #4
    tsb.w RINGS
    lda.w WHO
    sta.w OPEN_DOG
    rts
ring_request_boy:
    lda.w BOY+$10
    bit.w #$1021
    bne ring_no_request
    lda.w #2
    tsb.w RINGS
    lda.w WHO
    sta.w OPEN_BOY
ring_no_request:
    rts

; Replaces the two calls that open a ring ($8E:E520, $8E:E53F): its buttons are the asker's.
ring_open:
    phb
    pea $7E7E
    plb
    plb
    lda.w $05A7
    cmp.w #DOG
    beq ring_open_dog
    lda.w OPEN_BOY
    bra ring_opened
ring_open_dog:
    lda.w OPEN_DOG
ring_opened:
    jsr set_ctx
    plb
    lda.l $7E05A7
    jsl $8EA091
    bra ctx_none

; ---------------------------------------------------------------- scripts

; Replaces `jsl reset_per_room_state` in enter_room and in the opcode that loads a room: a new room
; starts with nobody acting, whoever opened the door, so its enter script means the camera's character.
room_enter:
    jsl $908E90
    lda.w #0
    sta.l $7E0000+ARMED
    sta.l $7E0000+ARMED+2
ctx_none:               ; CTX 0, every register kept, any DB
    phb
    pea $7E7E
    plb
    plb
    pha
    stz.w BUSY
    lda.w #0
    jsr set_ctx
    pla
    plb
    rtl

; A new script slot X belongs to whoever acts now. Replaces `lda #2 : sta 3,x` of the allocator. DB=7E.
slot_new:
    lda.w CTX
    sta.w SLOT_CTX,x
    lda.w #$0002
    sta.w $0003,x
    rtl

; Around one script's turn in the scheduler ($8C:D011, $8C:D01B). DB=7E.
slot_turn:
    stx.b $80
    sty.b $7E
    lda.w SLOT_CTX,y
    jsr set_ctx
    lda.w P2
    beq slot_turns
    jsr latch_load      ; a script that waits until its box is left means its own player's
slot_turns:
    rtl
slot_done:
    lda.w #0
    jsr set_ctx
    ldx.b $80
    inx
    inx
    rtl

; A = the character that acts: the one a script means by "active". Keeps X and Y.
actor:
    lda.l $7E0000+P2
    beq actor_leader
    lda.l $7E0000+CTX
    beq actor_leader
    cmp.w #4
    beq actor_two
    lda.l $7E0000+P2
    eor.w #OTHER
    rts
actor_two:
    lda.l $7E0000+P2
    rts
actor_leader:
    lda.l $7E0000+LEADER
    rts

; The script operands `active`, `inactive` and `camera_on_dog`.
operand_active:
if LOOT
    jsr loot_test
    bcs operand_active_set
endif
    jsr actor
operand_active_set:
    sta.b $02
    rtl
operand_inactive:
    jsr actor
    cmp.w #0
    beq operand_inactive_set
    eor.w #OTHER
operand_inactive_set:
    sta.b $02
    rtl
operand_on_dog:         ; Z set: the acting character is the Dog
    jsr actor
    cmp.l $7E0F40
    rtl

if LOOT
; Carry set when the script is at the "is it the Boy?" of one of the three loot scripts; then A is
; the Boy for whoever may loot and the Dog for whoever may not.
loot_test:
    lda.b $84
    and.w #$00FF
    cmp.w #$0092
    bne loot_elsewhere
    lda.b $82
    cmp.w #$A450
    beq loot_here
    cmp.w #$A486
    beq loot_here
    cmp.w #$A4B7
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
; X = 4 per player + 2 for the Dog, of who acts.
actor_index:
    jsr actor
    pha
    ldx.w #0
    cmp.l $7E0000+P2
    bne actor_index_one
    ldx.w #4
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
    lda.b $82
    cmp.w #$A456
    bne operand_the_boy
    jsr actor
    bra operand_boy_set
operand_the_boy:
    lda.l $7E0F3E
operand_boy_set:
    sta.b $02
    rtl
endif

if LOOT
; freeze_boy and unfreeze_boy in the loot scripts hold the looter. A = whom: 1 the Boy, 2 the Dog.
freeze_looter:
    jsr looter
    jml $8CDB31
unfreeze_looter:
    jsr looter
    jml $8CDADB
looter:
    jsr in_loot_script
    bcc looter_boy
    jsr actor
    cmp.w #DOG
    bne looter_boy
    lda.w #2
    rts
looter_boy:
    lda.w #1
    rts
endif

if LOOT|TWO_BOYS
; Carry set: the script runs inside loot_nature, loot_gourd or loot_other_gourd.
in_loot_script:
    lda.b $84
    and.w #$00FF
    cmp.w #$0092
    bne not_in_loot
    lda.b $82
    cmp.w #$A44C
    bcc not_in_loot
    cmp.w #$A4E1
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
    pea $7E7E
    plb
    plb
    cmp.w LEADER
    beq script_controls
    jsl $8CF1A7
    stz.w AWAY
script_controls:
    ldx.b $7E
    stz.w SLOT_CTX,x
    lda.w #0
    jsr set_ctx
    plb
    rtl

; B in front of a sign or pot, and talking: not while the partner's own script holds the partner, or a
; text waits. Two such scripts at once would share the words they pass on ($2391, $2421 and others).
; DB=7E. check_trigger replaces the calls of $8F:AC84, talk the one of $8C:CE4D in the talk code.
check_trigger:
    jsr partner_acts
    bcs check_refused
    jsl $8FAC84
check_refused:
    rtl
talk:
    pha
    jsr partner_acts
    pla
    bcs talk_refused
    jsl $8CCE4D
talk_refused:
    rtl

partner_acts:           ; carry set: wait. Keeps X and Y.
    lda.w P2
    beq partner_free
    lda.w SCRIPT_BUSY
    bne partner_waits
    phx
    phy
    lda.w CTX
    eor.w #6
    sta.w PARTNER_CTX
    stz.w COUNT
    lda.w P2
    ldx.w CTX
    cpx.w #4
    bne partner_is
    eor.w #OTHER
partner_is:
    tay
    lda.w $0010,y
    and.w #$0020
    tax                 ; not 0: the partner is held by a script
    ldy.w #SLOTS
partner_slot:
    lda.w $0003,y
    beq partner_next
    inc.w COUNT
    txa
    beq partner_next
    lda.w SLOT_CTX,y
    cmp.w PARTNER_CTX
    beq partner_found
partner_next:
    tya
    clc
    adc.w #SLOT_SIZE
    tay
    cpy.w #SLOTS_END
    bcc partner_slot
    lda.w COUNT
    cmp.w #20-SLOTS_SPARE ; carry set when too few are left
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

; Replaces the game's test for the leader at $8F:B06D. While both play, each starts the boxes walked
; into and owns the script; a character the AI plays starts none, as in the game. DB=7E.
step_on:
    lda.w P2
    bne step_both
    ldy.w LEADER
    lda.w $0010,y
    bit.w #$0021
    bne step_none
    lda.w $003C,y
    bit.w #$4000        ; the cell is marked: some box is here
    bne step_search
    lda.w #$FFFF
    sta.w STEP_BOX
step_none:
    rtl
step_search:
    sty.b $4C
    jsl $8FACB1         ; step_on_trigger_search
    rtl
step_both:
    lda.w CTX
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
    lda.w $001A,y       ; the follower is put down next to the leader, at times on the door they came through
    sec
    sbc.w LAST_X,x
    jsr is_jump
    bcs step_jumped
    lda.w $001C,y
    sec
    sbc.w LAST_Y,x
    jsr is_jump
    bcc step_walked
step_jumped:
    stz.w ARMED,x
step_walked:
    lda.w AWAY
if AI
    ora.w AI1
endif
    beq step_plays
    stz.w ARMED,x       ; the AI walks it back
    lda.w #$FFFF
    sta.w LATCH,x
    bra step_place
step_plays:
    lda.w $0010,y
    bit.w #$0021
    bne step_place
    lda.w $003C,y
    bit.w #$4000
    bne step_marked
    lda.w #$FFFF
    sta.w LATCH,x
step_arm:
    lda.w #1
    sta.w ARMED,x
step_place:
    lda.w $001A,y
    sta.w LAST_X,x
    lda.w $001C,y
    sta.w LAST_Y,x
    rts
step_marked:
    jsr find_box
    bcc step_arm
    lda.w BOX
    cmp.w LATCH,x
    beq step_place
    cpy.w LEADER
    beq step_into
    lda.w ARMED,x
    beq step_latch
step_into:
    jsr box_waited_for
    bcs step_latch      ; the partner is in there, and its script goes on until both left
    lda.w #2
    cpy.w P2
    bne step_whose
    lda.w #4
step_whose:
    jsr set_ctx
    jsr partner_acts
    bcs step_place      ; not now: asked again next frame
    lda.w LATCH,x
    sta.w STEP_BOX
    phx
    phy
    sty.b $4C
    jsl $8FACB1
    ply
    plx
step_latch:
    lda.w BOX
    sta.w LATCH,x
    bra step_place

is_jump:                ; carry set: the distance A is JUMP or more, either way
    bpl is_jump_far
    eor.w #$FFFF
    inc a
is_jump_far:
    cmp.w #JUMP
    rts

; Carry set: the character Y stands in a step-on box; BOX = its script. The boxes are six bytes, in 16-pixel
; cells: top, left, bottom, right (both exclusive), script. Keeps X and Y. DB=7E.
find_box:
    lda.w $001A,y
    lsr a
    lsr a
    lsr a
    lsr a
    clc
    adc.w $0F86         ; the room's origin
    sta.b $46
    lda.w $001C,y
    lsr a
    lsr a
    lsr a
    lsr a
    clc
    adc.w $0F88
    sta.b $48
    lda.w $1064
    sta.b $26
    lda.w $1065
    sta.b $27
    phy
    ldy.w #0
    sep #$20
box_next:
    cpy.w $1062
    bcs box_none
    lda.b $48
    cmp.b [$26],y
    bcc box_6
    iny
    lda.b $46
    cmp.b [$26],y
    bcc box_5
    iny
    lda.b $48
    cmp.b [$26],y
    bcs box_4
    iny
    lda.b $46
    cmp.b [$26],y
    bcs box_3
    rep #$20
    iny
    lda.b [$26],y
    sta.w BOX
    ply
    sec
    rts
box_6:
    iny
box_5:
    iny
box_4:
    iny
box_3:
    iny
    iny
    iny
    bra box_next
box_none:
    rep #$20
    ply
    clc
    rts

; Carry set: a script waits until BOX is left (slot state 8; in the game only the desert's wind). Keeps X and Y.
box_waited_for:
    phx
    ldx.w #SLOTS
box_slot:
    lda.w $0003,x
    cmp.w #8
    bne box_slot_next
    lda.w $0005,x
    cmp.w BOX
    beq box_held
box_slot_next:
    txa
    clc
    adc.w #SLOT_SIZE
    tax
    cpx.w #SLOTS_END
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
    lda.w P2
    beq step_left_one
    lda.w LATCH
    cmp.w $0005,y
    beq step_left_done
    lda.w LATCH+2
    cmp.w $0005,y
step_left_done:
    rtl
step_left_one:
    lda.w STEP_BOX
    cmp.w $0005,y
    rtl

latch_load:             ; the game's word for who acts. Keeps X and Y. DB=7E.
    jsr actor
    cmp.w #DOG
    beq latch_dog
    lda.w LATCH
    bra latch_loaded
latch_dog:
    lda.w LATCH+2
latch_loaded:
    sta.w STEP_BOX
    rts

; ---------------------------------------------------------------- joining, leaving, the camera

; Replaces the call of joypad_sequence_matcher in the field tick ($8E:E426).
field_pads:
    phb
    pea $7E7E
    plb
    plb
    lda.w SCRIPT_BUSY
    bne pads_vanilla    ; a wait inside a script: its pad stays
    lda.w LEADER
    beq pads_vanilla
    stz.w BUSY
    lda.w #0
    jsr set_ctx
    inc.w BUSY
    jsr note_used
    dec.w BUSY
    jsr join_button
if AI
    jsr ai_buttons
    bcs camera_done     ; acted: the game's own Select must not see that press as well
endif
    lda.w P2
    beq pads_vanilla
if CAMERA
if AI
    lda.w AI1           ; the AI has player 1's character: it cannot have the camera
    bne camera_two
endif
    lda.w T1
    and.l CAMERA_BUTTON
    beq camera_two
    trb.w T1
    lda.w P2
    eor.w #OTHER
    tay
    jsr take_camera
camera_two:
    lda.w T2
    and.l CAMERA_BUTTON+2
    beq camera_done
    trb.w T2
    ldy.w P2
    jsr take_camera
endif
camera_done:
    inc.w BUSY
    jsr load_ctx
    dec.w BUSY
    plb
    rtl
pads_vanilla:
    plb
    jml $8CF121         ; joypad_sequence_matcher: Select with one player

if CAMERA
; The camera, and with it the doors, go to the character Y. DB=7E.
take_camera:
    ldx.w $0EB2         ; a room may have put a script on Select: it runs instead
    bmi camera_switch
    ldy.w LEADER
    lda.w $0010,y
    bit.w #$0020
    bne camera_kept
    jsl $8CCE5C
    lda.w #$FFFF
    sta.w $0EB2
    rts
endif
; The camera to the character Y, unless a scene holds one of them. DB=7E.
camera_switch:
    cpy.w LEADER
    beq camera_kept
    lda.w BOY+$10
    ora.w DOG+$10
    bit.w #$0020
    bne camera_kept
    jsl $8CF1A7         ; character_swap_palette_flash_and_camera
    stz.w AWAY
camera_kept:
    rts

; Player 2's join button: in; then a tap swaps the characters and holding it leaves. DB=7E.
join_button:
if WALK_ON
    lda.w H2            ; a tap while walking leaves too, with the Dog walking on
    bit.w #$0F00
    beq join_stands
    lda.w #WALKING+1
    sta.w WALKED
join_stands:
    lda.w WALKED
    beq join_read
    dec.w WALKED
join_read:
endif
    lda.w H2
    and.l JOIN_BUTTON
    beq join_released
    trb.w T2
    lda.w START
    bmi join_waits
    inc a
    sta.w START
    cmp.w #1
    bne join_held
    lda.w P2
if WALK_ON
    bne join_again
else
    bne join_waits      ; in already: the release swaps
endif
    jsr join
    bra join_handled
if WALK_ON
join_again:
    lda.w WALKED
    beq join_waits
    jsr hand_over
    bra join_handled
endif
join_held:
    cmp.w #HOLD_TO_LEAVE
    bcc join_waits
    lda.w P2
    beq join_handled
    jsr leave
join_handled:
    lda.w #$8000
    sta.w START
join_waits:
    rts
join_released:
    lda.w START
    stz.w START
    beq join_waits
    bmi join_waits
    lda.w P2
    beq join_waits
    ; a tap: swap, when both can be controlled and player 1's is not the AI's
if AI
    lda.w AI1
    bne join_waits
endif
    lda.w BOY+$10
    ora.w DOG+$10
    bit.w #$1021
    bne join_waits
    lda.w P2
    eor.w #OTHER
    sta.w P2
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
    sta.w P2
    lda.w #$FFFF        ; the boxes: the leader's goes on, the other starts where the AI brought it
    sta.w LATCH
    sta.w LATCH+2
    stz.w ARMED
    stz.w ARMED+2
    ldx.w #0
    lda.w LEADER
    cmp.w #DOG
    bne join_latch
    inx
    inx
join_latch:
    lda.w STEP_BOX
    sta.w LATCH,x
    lda.w #1            ; the companion's target is dropped on its first controlled frame
    sta.w AWAY
    bra chime

leave:
    lda.w P2
    eor.w #OTHER
    tay
if AI
    lda.w AI1           ; player 1 gets the own character back
    beq leave_camera
    stz.w AI1
    jsr drop_target
leave_camera:
endif
    jsr camera_switch   ; player 1 keeps the own character, when it can have the camera
    stz.w P2
    jsr latch_load
    lda.w AWAY
    bne left
    lda.w LEADER
    eor.w #OTHER
    tay
    jsr follow_anchor
left:
    stz.w AWAY
    jsr stop_charging
chime:
    lda.w #SOUND
    jsl $8C82DC
    rts

if WALK_ON
; Leaves, and the Dog's AI goes on the way he faces: the idle walk the game's AI itself starts now and
; then. In the game the same comes of a direction and Select, when the AI happened to be in that state.
hand_over:
    lda.w P2
    pha
    jsr leave
    pla
    cmp.w #DOG
    bne handed_over     ; the Boy's AI has no walk of its own
    cmp.w LEADER
    beq handed_over
    lda.w DOG+$10
    bit.w #$1021
    bne handed_over
    lda.w DOG+$2A
    beq handed_over
    lda.w #IDLE_WALK
    sta.w DOG+$78
    ldx.w $1445         ; his form's walk
    ldy.w #DOG
    jsl $90811B         ; entity_set_flag_0040, then starts the animation
handed_over:
    rts
endif

if AI
; The button that hands the own character to the AI and takes it back (`AI_BUTTON`, Select in the
; Default rule set). The AI follows the other player's character as the game's partner does, leash and
; all; nobody switches characters. Player 2's comes in and leaves by it. Player 1's works while both
; play: player 2 gets the camera. DB=7E. Carry set: it acted.
ai_buttons:
    lda.w T2
    and.l AI_BUTTON+2
    beq ai_one
    trb.w T2
    lda.w P2
    bne ai_two_leaves
    jsr join
    sec
    rts
ai_two_leaves:
    jsr leave
    sec
    rts
ai_one:
    lda.w P2
    beq ai_done
    lda.w T1
    and.l AI_BUTTON
    beq ai_done
    trb.w T1
    lda.w AI1
    bne ai_one_back
    ldy.w P2            ; the camera to player 2's character first; a held scene refuses it
    jsr camera_switch
    lda.w LEADER
    cmp.w P2
    bne ai_done
    eor.w #OTHER
    tay
    jsr follow_anchor
    inc.w AI1
    jsr stop_charging
    bra ai_acted
ai_one_back:
    stz.w AI1
    lda.w P2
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
    lda.w #$0800
    trb.w BOY+$12
    trb.w DOG+$12
    rts

code_end:
