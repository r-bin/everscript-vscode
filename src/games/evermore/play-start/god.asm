; The build menu's God mode. While the Boy is below the top level (a new game, or a save from before), cheat_god_mode
; (cheat_menu.asm) fills everything once, which lifts him to it; so it runs once a game and never again after.
; The field loop calls play_god instead of its tick; play_god ends in the routine that call had before (the held
; extras, the cheat menu's hook or per_frame_field_tick), whose rtl returns to the field loop.
; Registers: any on entry, kept by php/plp; any data bank, so the level is read long (WRAM+...).

play_god:
    php
    rep #$30
    lda.l WRAM+BOY_LEVEL
    cmp.w #TOP_LEVEL
    bcs pg_done
    jsl cheat_god_mode
pg_done:
    plp
    jml play_god_next
