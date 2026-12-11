; The build menu's held extras (play-start index.ts `addHolds`): the Jaguar Ring, and invincibility, no clip and the
; Atlas glitch for the Boy and the Dog, set again every field frame, the way the emulator's CHEATS hold them
; (games/evermore/emulator/webview/bottom-bar/01b-cheats.js), since the game rebuilds them (a level up, new gear,
; a room change). The field loop calls play_holds instead of its tick; play_holds ends in the routine that call
; had before (the cheat menu's hook or per_frame_field_tick), whose rtl returns to the field loop.
; The build writes the words at the end: holds_flags, holds_atlas, holds_ring. Registers: any on entry, kept by php/plp.

; the party's entity records: the Boy at $7E:4E89, the Dog at $7E:4F37 (knowledge/wram/ENTITY_PLAYER_BOY.md)
!boy_flags = $7E4E99    ; +$10 FLAGS_1 (bit $02 invincible) and +$11 FLAGS_2 (bit $04 no clip), as one word
!dog_flags = $7E4F47
!boy_flags5 = $7E4E9D   ; +$14 FLAGS_5: bit $08, the Atlas glitch's invincibility
!dog_flags5 = $7E4F4B
!boy_a0 = $7E4F29       ; +$A0 / +$A2: the stat words the Atlas glitch overflows
!boy_a2 = $7E4F2B
!dog_a0 = $7E4FD7
!dog_a2 = $7E4FD9

play_holds:
    php
    rep #$30
    lda.l holds_ring
    beq ph_flags
    lda.l $7E2262           ; the Jaguar Ring: $2262 bit $02, which the run step tests at $90:82AB
    ora.w #$0002            ; (knowledge/wram/RUN_BUTTON.md); without it the Boy walks
    sta.l $7E2262
ph_flags:
    lda.l holds_flags
    beq ph_atlas
    ora.l !boy_flags
    sta.l !boy_flags
    lda.l holds_flags
    ora.l !dog_flags
    sta.l !dog_flags
ph_atlas:
    lda.l holds_atlas
    beq ph_done
    lda.w #$EFFF
    sta.l $7E0A3F           ; the Boy's and the Dog's stat words ($0A3F / $0A41, $0A89 / $0A8B)
    sta.l $7E0A41
    sta.l $7E0A89
    sta.l $7E0A8B
    sta.l !boy_a0
    sta.l !boy_a2
    sta.l !dog_a0
    sta.l !dog_a2
    lda.l !boy_flags5
    ora.w #$0008
    sta.l !boy_flags5
    lda.l !dog_flags5
    ora.w #$0008
    sta.l !dog_flags5
ph_done:
    plp
    jml play_holds_next

holds_flags:
    dw $0000                ; OR mask for +$10/+$11: $0002 invincible, $0400 no clip
holds_atlas:
    dw $0000                ; not 0: hold the Atlas glitch
holds_ring:
    dw $0000                ; not 0: hold the Jaguar Ring
