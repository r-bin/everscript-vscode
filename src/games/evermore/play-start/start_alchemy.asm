; Start in the field runs a two-command script, select_alchemy then end: the alchemists' formula selection (opcode $63,
; the screen an alchemist's talk opens) for the character whose player pressed Start. The hooks take the first
; instructions of the Boy's and the Dog's control code (player_human_control_boy, _dog). The game runs that code only for
; a character a player steers, with that player's pad in PAD_UNUSED (with two players, the steering player's), so the
; press is that player's, never the AI's, and never while a script holds the character. With two players the script
; allocator's slot_new gives the script to the player whose pad acts: the screen answers that player only and, with two
; boys, holds his ring.
; Registers: 16-bit A, X and Y on entry, as the control code has them; X and Y kept. The control code's data bank is $7E
; (launch_trigger_script counts the script on the character with it).

boy:
    lda.l WRAM+PAD_UNUSED
    bit.w #PAD_START
    beq boy_replay
    phx
    phy
    ldy.w #BOY
    jsr pressed
    ply
    plx
boy_replay:
    lda.l BOY_IDLE_TIMER            ; the two instructions the hook took
    sta.b $10
    rtl

dog:
    lda.l WRAM+PAD_UNUSED
    bit.w #PAD_START
    beq dog_replay
    phx
    phy
    ldy.w #DOG
    jsr pressed
    ply
    plx
dog_replay:
    lda.l ENTITY_TICK_FLAGS_12      ; the two instructions the hook took; the branch after the hook reads the bit
    bit.w #$0800                    ; test's flags, which rtl keeps
    rtl

; Y = the character that pressed Start (A holds PAD_UNUSED). The press is used up, as the control code uses up Y for
; the ring, and the script starts bound to the character as a trigger's does: the end of launch_trigger_script, past its
; look-up of the pointer (Y = the character; a full script table is then that routine's matter, as for every trigger).
pressed:
    and.w #$FFFF^PAD_START
    sta.l WRAM+PAD_UNUSED
    lda.w #((((script>>16)-(SCRIPTS>>16))<<15)|(script&$7FFF))&$FFFF
    sta.b LONG_PTR                  ; the packed pointer's low word: the bank count's low bit in bit 15, the address below it
    lda.w #(((script>>16)-(SCRIPTS>>16))>>1)
    sta.b LONG_PTR+2                ; its high byte, the rest of the bank count (a word store: $29 is scratch, as the game's own)
    jsl launch_trigger_script+$16
    rts

; The script. A script lies in a bank from SCRIPTS' on, in its upper half: a packed pointer p names bank $92 + p >> 15
; and address $8000 | p & $7FFF, as script_allocate_slot reads it. The 3 MB game has no free space there; this bank of
; the 4th MB has.
script:
    %select_alchemy()
    %end()
assert script&$8000 == $8000, "the script must lie in its bank's upper half"
