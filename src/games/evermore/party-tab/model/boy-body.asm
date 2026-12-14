; Ownership: the Boy's body in the Party tab's ROM: another palette per act (Bad Boy), or any other
; character's pictures. The Boy's own animation scripts keep running, so his speed, weapons, strikes,
; cutscenes and waits are the game's; where he is drawn, each picture of his becomes the body's pose
; for what he does, and a body that slides in its attack slides him too. The tables, the code, the bodies, then the hooks.
; Entered with A/X/Y 16 bits, data bank $7E (the palette hooks: any bank that mirrors low RAM).

; The game's words and values (BOY, DOG_FORM_INDEX, SCRIPT_PALETTE, WEAPON, the character record's fields as
; Character.picture, BOY_PICTURES, the palettes) come from evermore-ram.asm and evermore.asm, the headers every
; Evermore patch shares. ACT_COLORS and ACT_BODIES are the builder's tables, at the start of this feature's bank.
!BODY_BANK = ACT_COLORS-(ACT_COLORS&$FFFF) ; the bank this code and the bodies lie in
SWING = 4               ; the poses of an attack, whatever the detail

; Ours, in WRAM the game never touches (BODY_RAM, evermore.asm)
struct Body BODY_RAM
    .at: skip 2             ; this act's body (ACT_BODIES), then plus the facing's poses
    .kind: skip 2           ; what he does: offset of its poses
    .step: skip 2           ; which of them
    .pose: skip 2           ; the pose drawn
    .slid: skip 2           ; not 0: this swing has been through the attack's poses once
    .end:
endstruct
assert Body.end <= BODY_RAM_END, "Body runs past BODY_RAM_END"

; A body in this bank (body_prehistoria and the others, after the code):
struct BodyRecord 0
    .palette: skip 2
    .standing: skip 2       ; how many standing poses
    .walking: skip 2        ; how many walking ones
    .banks: skip 4          ; its two picture banks, each in a high byte (the bank word is read one byte low)
    .poses:                 ; a byte per pose, then the pictures
endstruct
SECOND_BANK = $0080     ; a pose byte: bit 7, its pictures lie in the second bank
PICTURE = $007F         ; the rest: which of the body's pictures
; A facing's poses: the standing ones, the walking ones, the attack's, the hurt one; then the attack's steps and the
; walking and running step (0: it does not walk). The build keeps fewer poses when the empty ROM gets short: it gives
; STAND_POSES and WALK_POSES.
WALKS = STAND_POSES
ATTACKS = WALKS+WALK_POSES
HURT = ATTACKS+SWING
STEPS = HURT+1          ; the step of each attacking pose
WALK_STEP = STEPS+SWING ; then the running step
PER_FACING = WALK_STEP+2
FACING_COUNT = 4
PICTURES = BodyRecord.poses+(FACING_COUNT*PER_FACING) ; then the pictures: Character.picture's word, Character.picture2's
SECOND_PICTURE = 2
PICTURE_SIZE = 4        ; a picture entry: two words
assert PICTURE_SIZE == 4, "the picture lookup shifts by two for ·PICTURE_SIZE"

; Replaces the call of entity_sprite_depth where a character is drawn ($8F:C6C7). Y = the character.
body_draw:
    cpy.w #BOY
    beq body_boy
body_drawn:
    jml entity_sprite_depth
body_boy:
    lda.w Character.picture+2,y ; its bank
    and.w #$00FF
    cmp.w #BOY_PICTURES>>16
    beq body_picture
    cmp.w #BOY_PICTURES_END>>16
    bne body_drawn
    lda.w Character.picture,y
    cmp.w #BOY_PICTURES_END&$FFFF
    bcs body_drawn
body_picture:           ; a new picture of the Boy: the script went one step on
    ldx.w DOG_FORM_INDEX
    lda.l ACT_BODIES,x
    beq body_drawn
    sta.w Body.at
    tax
    lda.w Character.action,y
    bit.w #ACT_HURT
    bne body_hurt
    bit.w #ACT_ATTACK
    bne body_attacks
    bit.w #ACT_WALK|ACT_RUN
    bne body_walks
    lda.l !BODY_BANK+BodyRecord.standing,x
    tax
    lda.w #0
    bra body_kind
body_walks:
    lda.l !BODY_BANK+BodyRecord.walking,x
    tax
    lda.w #WALKS
    bra body_kind
body_attacks:
    ldx.w #SWING
    lda.w #ATTACKS
    bra body_kind
body_hurt:
    ldx.w #1
    lda.w #HURT
body_kind:              ; A = first pose, X = how many
    cmp.w Body.kind
    beq body_goes_on
    sta.w Body.kind
    stz.w Body.step
    bra body_pose
body_goes_on:
    inc.w Body.step
    cpx.w Body.step
    beq body_again
    bcs body_pose
body_again:
    stz.w Body.step
    inc.w Body.slid
body_pose:
    lda.w Character.facing,y
    and.w #FACE_MASK
    tax
    lda.l FACINGS,x
    clc
    adc.w Body.kind
    adc.w Body.step
    adc.w Body.at
    tax
    lda.l !BODY_BANK+BodyRecord.poses,x
    sta.w Body.pose
    and.w #SECOND_BANK
    beq body_bank
    lda.w #2            ; its bank word is the next one
body_bank:
    clc
    adc.w Body.at
    tax
    lda.l !BODY_BANK+BodyRecord.banks,x
    sta.w Character.picture+1,y ; the bank, as the high byte of the word one below it
    ldx.w Body.at
    lda.l !BODY_BANK+BodyRecord.banks,x
    sta.w Character.picture2+1,y
    lda.w Body.pose
    and.w #PICTURE
    asl a               ; ·PICTURE_SIZE
    asl a
    adc.w Body.at
    tax
    lda.l !BODY_BANK+PICTURES,x
    sta.w Character.picture,y
    lda.l !BODY_BANK+PICTURES+SECOND_PICTURE,x
    sta.w Character.picture2,y
    bne body_done
    sta.w Character.picture2+1,y ; no second picture
body_done:
    jml entity_sprite_depth

; Replaces the call of a character's animation tick ($8F:B05F). The Boy's script knows nothing of the
; body's slide, so he is moved here, as the `step` command of the body's own attack would: by the
; game's mover, walls and all. Once per swing, and never while a script holds him. Y = the character.
body_tick:
    cpy.w #BOY
    bne body_ticked
    lda.w Character.action,y
    and.w #ACT_ATTACK|ACT_HURT|ACT_CAST ; attacking, and neither hurt nor casting
    cmp.w #ACT_ATTACK
    beq body_swings
    stz.w Body.slid
body_ticked:
    jml entity_anim_frame_advance_step
body_swings:
    lda.w Body.slid
    bne body_ticked
    lda.w Body.kind
    cmp.w #ATTACKS      ; not drawn attacking yet
    bne body_ticked
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED
    bne body_ticked
    ldx.w DOG_FORM_INDEX
    lda.l ACT_BODIES,x
    beq body_ticked
    sta.w Body.at
    lda.w Character.facing,y
    sta.b ARG2
    and.w #FACE_MASK
    tax
    lda.l FACINGS,x
    clc
    adc.w Body.step
    adc.w Body.at
    tax
    lda.l !BODY_BANK+BodyRecord.poses+STEPS,x
    and.w #$00FF
    beq body_ticked
    clc
    adc.w STEP_DITHER
    lsr a
    lsr a
    sta.b ARG
    jsl entity_mover_step_direction_table
    ldy.b ENTITY
    bra body_ticked

; Replaces `sta ARG : lda Character.facing,y` of the animation command `step` ($90:8678). The Party tab hooks it
; only for a setup that asks for the body's speed; a patch that has the hook asked. A = the script's distance, (n + dither) / 4. While the player walks
; or runs the Boy (not swinging, hurt or held by a script), a body that walks takes its own step instead:
; its walk, or running its run step (set per build: the walk scaled as the Boy's run is, or
; the walk again for no running).
; Returns A = the facing, as the code it replaces. DB=7E, Y = the character; keeps X and Y.
body_walk_step:
    cpy.w #BOY
    bne walk_own
    pha
    lda.w Character.action,y
    and.w #ACT_HURT|ACT_WALK|ACT_RUN|ACT_ATTACK|ACT_CAST ; walking or running, and nothing else
    cmp.w #ACT_WALK
    beq walk_moves
    cmp.w #ACT_WALK|ACT_RUN
    bne walk_kept
walk_moves:
    lda.w Character.flags,y
    bit.w #CHAR_SCRIPTED        ; a script holds him: its walks keep their time
    bne walk_kept
    phx
    ldx.w DOG_FORM_INDEX
    lda.l ACT_BODIES,x
    beq walk_none
    sta.w Body.at
    lda.w Character.facing,y
    and.w #FACE_MASK
    tax
    lda.l FACINGS,x
    clc
    adc.w Body.at
    sta.w Body.at
    lda.w Character.action,y
    and.w #ACT_RUN      ; running: the run step, the byte after WALK_STEP
    lsr a
    lsr a
    lsr a
    clc
    adc.w Body.at
    tax
    lda.l !BODY_BANK+BodyRecord.poses+WALK_STEP,x
    and.w #$00FF
    beq walk_none
    clc
    adc.w STEP_DITHER
    lsr a
    lsr a
    plx
    sta.b ARG
    pla                 ; the script's own distance
    bra walk_facing
walk_none:
    plx
walk_kept:
    pla
walk_own:
    sta.b ARG
walk_facing:
    lda.w Character.facing,y
    rtl

FACINGS:                ; by Character.facing, diagonals as the game turns them
    dw 0,PER_FACING,PER_FACING,PER_FACING,PER_FACING*2,PER_FACING*3,PER_FACING*3,PER_FACING*3

; The palette by act, or Z set for the weapon's. A body comes first, then a script's, then other colors.
own_colors:
    ldx.w DOG_FORM_INDEX
    lda.l ACT_BODIES,x
    beq colors_script
    tax
    lda.l !BODY_BANK+BodyRecord.palette,x
    rts
colors_script:
    lda.w SCRIPT_PALETTE
    beq colors_act
    clc
    adc.w #PALETTE_BOY_WEAPONS
    rts
colors_act:
    lda.l ACT_COLORS,x
    rts

; Replaces the choice of colors in boy_load_weapon ($8F:8246). X = the weapon's record, kept.
colors_armed:
    phx
    jsr own_colors
    bne colors_found
    plx
    lda.l WEAPON_RECORDS+WeaponRecord.palette,x
    rtl
colors_found:
    plx
    rtl

; The same for the Boy without a weapon ($8F:9342).
colors_unarmed:
    jsr own_colors
    bne colors_unarmed_set
    lda.w #PALETTE_BOY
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
    lda.w #NO_WEAPON
    sta.w WEAPON_LOADED
    rtl
form_unarmed:
    phx
    jsl BOY_UNARMED_COLORS
    plx
form_loaded:
    rtl
