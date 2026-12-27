; The build menu's held extras: the Jaguar Ring, and invincibility, no clip and the Atlas glitch for the Boy and the
; Dog, set again every field frame, since the game rebuilds them (a level up, new gear, a room change). The field loop calls play_holds instead of its tick; play_holds ends in the routine that call
; had before (the cheat menu's hook or per_frame_field_tick), whose rtl returns to the field loop.
; No clip while L is held is the one that lets go again: L on either pad gives it to both characters, L released takes it away.
; Let go inside a wall, a character is stuck there until L is held again.
; The build writes the words at the end: holds_flags, holds_atlas, holds_ring, holds_l. Registers: any on entry, kept by php/plp;
; any data bank, so every word is read long (WRAM+...).

; NO_CLIP_BY_L: who has no clip from L, so that letting go takes back no other (a script's, opcode $A9).
L_GAVE_BOY = $0001
L_GAVE_DOG = $0002

play_holds:
    php
    rep #$30
    lda.l holds_ring
    beq ph_l
    lda.l WRAM+BUFF_FLAGS       ; the run step tests the Jaguar Ring's bit; without it the Boy walks
    ora.w #BUFF_JAGUAR_RING
    sta.l WRAM+BUFF_FLAGS
ph_l:                           ; before ph_flags: with No clip picked too, that one sets the bit again
    lda.l holds_l
    bne ph_l_asked
    jmp ph_flags                ; too far for a branch
ph_l_asked:
    lda.l WRAM+PAD_HELD
    bit.w #PAD_L
    bne ph_l_held
    %pads_both(ph_l_released)   ; no second pad: only pad 1 counts
    lda.l JOY2L
    bit.w #PAD_L
    beq ph_l_released
ph_l_held:                      ; each gets no clip and its mark, unless it has no clip already or a script moves it
    lda.l WRAM+Boy.flags
    bit.w #CHAR_SCRIPTED|CHAR_NO_CLIP
    bne ph_l_held_dog
    ora.w #CHAR_NO_CLIP
    sta.l WRAM+Boy.flags
    lda.l WRAM+NO_CLIP_BY_L
    ora.w #L_GAVE_BOY
    sta.l WRAM+NO_CLIP_BY_L
ph_l_held_dog:
    lda.l WRAM+Dog.flags
    bit.w #CHAR_SCRIPTED|CHAR_NO_CLIP
    bne ph_flags
    ora.w #CHAR_NO_CLIP
    sta.l WRAM+Dog.flags
    lda.l WRAM+NO_CLIP_BY_L
    ora.w #L_GAVE_DOG
    sta.l WRAM+NO_CLIP_BY_L
    bra ph_flags
ph_l_released:                  ; each marked one loses it; while a script moves it, it is asked again next frame
    lda.l WRAM+NO_CLIP_BY_L
    bit.w #L_GAVE_BOY
    beq ph_l_released_dog
    lda.l WRAM+Boy.flags
    bit.w #CHAR_SCRIPTED
    bne ph_l_released_dog
    and.w #$FFFF^CHAR_NO_CLIP
    sta.l WRAM+Boy.flags
    lda.l WRAM+NO_CLIP_BY_L
    and.w #$FFFF^L_GAVE_BOY
    sta.l WRAM+NO_CLIP_BY_L
ph_l_released_dog:
    lda.l WRAM+NO_CLIP_BY_L
    bit.w #L_GAVE_DOG
    beq ph_flags
    lda.l WRAM+Dog.flags
    bit.w #CHAR_SCRIPTED
    bne ph_flags
    and.w #$FFFF^CHAR_NO_CLIP
    sta.l WRAM+Dog.flags
    lda.l WRAM+NO_CLIP_BY_L
    and.w #$FFFF^L_GAVE_DOG
    sta.l WRAM+NO_CLIP_BY_L
ph_flags:
    lda.l holds_flags
    beq ph_atlas
    ora.l WRAM+Boy.flags
    sta.l WRAM+Boy.flags
    lda.l holds_flags
    ora.l WRAM+Dog.flags
    sta.l WRAM+Dog.flags
ph_atlas:
    lda.l holds_atlas
    beq ph_done
    lda.w #ATLAS_STAT           ; the value the Atlas glitch overflows the stat words to
    sta.l WRAM+BoyStats.attack
    sta.l WRAM+BoyStats.defence
    sta.l WRAM+DogStats.attack
    sta.l WRAM+DogStats.defence
    sta.l WRAM+Boy.boost_attack
    sta.l WRAM+Boy.boost_defend
    sta.l WRAM+Dog.boost_attack
    sta.l WRAM+Dog.boost_defend
    lda.l WRAM+Boy.protection
    ora.w #PROTECT_ATLAS
    sta.l WRAM+Boy.protection
    lda.l WRAM+Dog.protection
    ora.w #PROTECT_ATLAS
    sta.l WRAM+Dog.protection
ph_done:
    plp
    jml play_holds_next

holds_flags:
    dw 0                        ; ORed into the character records' flags: CHAR_INVINCIBLE, CHAR_NO_CLIP
holds_atlas:
    dw 0                        ; not 0: hold the Atlas glitch
holds_ring:
    dw 0                        ; not 0: hold the Jaguar Ring
holds_l:
    dw 0                        ; not 0: no clip while L is held
