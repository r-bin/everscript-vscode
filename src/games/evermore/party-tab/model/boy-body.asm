; Ownership: the Boy's body in the Party tab's ROM: another palette per act (Bad Boy), or any other
; character's pictures. The Boy's own animation scripts keep running, so his speed, weapons, strikes,
; cutscenes and waits are the game's; only where he is drawn, each picture of his becomes the body's
; pose for what he does. boy-body.ts assembles this file and writes the tables and hooks.
; Entered with A/X/Y 16 bits, data bank $7E (the palette hooks: any bank that mirrors low RAM).

BOY = $4E89
DOG_FORM_INDEX = $2363  ; stands for the act
DOG_FORM_REQUEST = $2443
SCRIPT_PALETTE = $23CD  ; a dark room's colors for the Boy
WEAPON = $0ABA
WEAPON_LOADED = $1434

; The Boy's pictures: $CA:0003-$CB:17DC, and nobody else's
FIRST_BANK = $CA
LAST_BANK = $CB
LAST_END = $17DD

; Ours, in WRAM the game never touches
BODY = $AE30
KIND = $AE32            ; what he does: offset of its poses
STEP = $AE34            ; which of them
POSE = $AE36

; A body in this bank: +0 palette, +2 how many standing poses, +4 how many walking ones, +6 and +8
; picture banks (high byte, as the bank word is read one byte low), +10 a byte per pose, then the poses.
BANKS = 6
POSES = 10
PER_FACING = 17         ; 4 standing, 8 walking, 4 attacking, 1 hurt
PICTURES = 78           ; POSES + 4 * PER_FACING

; Replaces the call of entity_sprite_depth where a character is drawn ($8F:C6C7). Y = the character.
body_draw:
    cpy.w #BOY
    beq body_boy
body_drawn:
    jml $8FC773
body_boy:
    lda.w $0008,y
    and.w #$00FF
    cmp.w #FIRST_BANK
    beq body_picture
    cmp.w #LAST_BANK
    bne body_drawn
    lda.w $0006,y
    cmp.w #LAST_END
    bcs body_drawn
body_picture:           ; a new picture of the Boy: the script went one step on
    ldx.w DOG_FORM_INDEX
    lda.l BODIES,x
    beq body_drawn
    sta.w BODY
    tax
    lda.w $0016,y
    bit.w #$0001
    bne body_hurt
    bit.w #$0010
    bne body_attacks
    bit.w #$000C
    bne body_walks
    lda.l $810002,x
    tax
    lda.w #0
    bra body_kind
body_walks:
    lda.l $810004,x
    tax
    lda.w #4
    bra body_kind
body_attacks:
    ldx.w #4
    lda.w #12
    bra body_kind
body_hurt:
    ldx.w #1
    lda.w #16
body_kind:              ; A = first pose, X = how many
    cmp.w KIND
    beq body_goes_on
    sta.w KIND
    stz.w STEP
    bra body_pose
body_goes_on:
    inc.w STEP
    cpx.w STEP
    beq body_again
    bcs body_pose
body_again:
    stz.w STEP
body_pose:
    lda.w $0022,y
    and.w #$000E
    tax
    lda.l FACINGS,x
    clc
    adc.w KIND
    adc.w STEP
    adc.w BODY
    tax
    lda.l $810000+POSES,x
    sta.w POSE
    and.w #$0080        ; the second bank
    beq body_bank
    lda.w #2
body_bank:
    clc
    adc.w BODY
    tax
    lda.l $810000+BANKS,x
    sta.w $0007,y
    ldx.w BODY
    lda.l $810000+BANKS,x
    sta.w $000A,y
    lda.w POSE
    and.w #$007F
    asl a
    asl a
    adc.w BODY
    tax
    lda.l $810000+PICTURES,x
    sta.w $0006,y
    lda.l $810002+PICTURES,x
    sta.w $0009,y
    bne body_done
    sta.w $000A,y       ; no second picture
body_done:
    jml $8FC773
FACINGS:                ; by the facing at +$22, diagonals as the game turns them
    dw 0,PER_FACING,PER_FACING,PER_FACING,PER_FACING*2,PER_FACING*3,PER_FACING*3,PER_FACING*3

; The palette by act, or Z set for the weapon's. A body comes first, then a script's, then other colors.
own_colors:
    ldx.w DOG_FORM_INDEX
    lda.l BODIES,x
    beq colors_script
    tax
    lda.l $810000,x
    rts
colors_script:
    lda.w SCRIPT_PALETTE
    beq colors_act
    clc
    adc.w #$A7CB
    rts
colors_act:
    lda.l COLORS,x
    rts

; Replaces the choice of colors in boy_load_weapon ($8F:8246). X = the weapon's record, kept.
colors_armed:
    phx
    jsr own_colors
    bne colors_found
    plx
    lda.l $C40004,x
    rtl
colors_found:
    plx
    rtl

; The same for the Boy without a weapon ($8F:9342).
colors_unarmed:
    jsr own_colors
    bne colors_unarmed_set
    lda.w #$AD0B
colors_unarmed_set:
    rtl

; Where the Dog's form changes ($8F:9471), the act may have: choose again. Armed, the weapon loader
; does once it forgets the weapon it loaded; unarmed that would load record 0 and hang.
form_load:
    cpx.w DOG_FORM_INDEX
    stx.w DOG_FORM_INDEX
    stz.w DOG_FORM_REQUEST
    beq form_loaded
    lda.w WEAPON
    beq form_unarmed
    lda.w #$FFFF
    sta.w WEAPON_LOADED
    rtl
form_unarmed:
    phx
    jsl $8F9342
    plx
form_loaded:
    rtl
