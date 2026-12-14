; The build menu's held extras (play-start index.ts `addHolds`): the Jaguar Ring, and invincibility, no clip and the
; Atlas glitch for the Boy and the Dog, set again every field frame, the way the emulator's CHEATS hold them
; (games/evermore/emulator/webview/bottom-bar/01b-cheats.js), since the game rebuilds them (a level up, new gear,
; a room change). The field loop calls play_holds instead of its tick; play_holds ends in the routine that call
; had before (the cheat menu's hook or per_frame_field_tick), whose rtl returns to the field loop.
; The build writes the words at the end: holds_flags, holds_atlas, holds_ring. Registers: any on entry, kept by php/plp;
; any data bank, so every word is read long (WRAM+...).

play_holds:
    php
    rep #$30
    lda.l holds_ring
    beq ph_flags
    lda.l WRAM+BUFF_FLAGS       ; the run step tests the Jaguar Ring's bit; without it the Boy walks
    ora.w #BUFF_JAGUAR_RING
    sta.l WRAM+BUFF_FLAGS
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
    sta.l WRAM+BOY_EVADE
    sta.l WRAM+BOY_MAGIC_DEFENCE
    sta.l WRAM+DOG_EVADE
    sta.l WRAM+DOG_MAGIC_DEFENCE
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
