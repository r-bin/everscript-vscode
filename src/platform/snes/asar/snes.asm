; SNES hardware names for Everscript's Asar patches. SNES facts only, no game: any patch may include this.
; Exported beside the patch as include/snes.asm; it defines values and writes nothing by itself.

; ---- Pads -------------------------------------------------------------------------------------------
JOYSER0 = $004016           ; read: bit 0 pad 1's serial line (1: a pad is plugged in); as a word bit 8 is $4017's, pad 2's
JOY1L = $004218             ; pad 1 as the auto-read left it, a word (JOY1L, JOY1H)
JOY2L = $00421A             ; pad 2, the same
JOYSER_PAD1 = $0001         ; JOYSER0 read as a word: a pad is plugged into port 1
JOYSER_PAD2 = $0100         ; ... into port 2
; pads_both: branches to <skip> unless pads are plugged into both ports (a lone pad in port 2 is not a second player).
; A 16 bits; reads JOYSER0 long, so any DB.
macro pads_both(skip)
    lda.l JOYSER0
    and.w #JOYSER_PAD1|JOYSER_PAD2
    cmp.w #JOYSER_PAD1|JOYSER_PAD2
    bne <skip>
endmacro
; pad2_read: <dest> = pad 2's auto-read word when pads are plugged into both ports, else 0 (a lone pad in port 2 is
; not a second player). A 16 bits, a DB that reaches <dest>; branches to <done>, which the caller puts right after.
macro pad2_read(dest, done)
    stz.w <dest>
    %pads_both(<done>)
    lda.l JOY2L
    sta.w <dest>
endmacro

; The buttons in an auto-read pad word (JOY1L): one bit each.
PAD_B = $8000
PAD_Y = $4000
PAD_SELECT = $2000
PAD_START = $1000
PAD_UP = $0800
PAD_DOWN = $0400
PAD_LEFT = $0200
PAD_RIGHT = $0100
PAD_A = $0080
PAD_X = $0040
PAD_L = $0020
PAD_R = $0010
ALL_BITS = $FFFF            ; eor with it: every bit flipped
PAD_DPAD = $0F00            ; any direction

; ---- Picture ----------------------------------------------------------------------------------------
BRIGHTNESS_FULL = $0F       ; INIDISP ($2100) bits 0-3: the screen fully lit
INIDISP_FORCED_BLANK = $80  ; INIDISP bit 7: the screen is off
TILE_2BPP_BYTES = 16        ; an 8 × 8 tile of 2 bits a pixel

; The data bank: kept on the stack, then set to `banks` (a bank twice, $7E7E), as pea puts a word; plb restores it.
macro push_db(banks)
    phb : pea.w <banks> : plb : plb
endmacro
macro push_db_of(address)   ; DB = the bank of a label or long address
    %push_db((<address>/$10000)*$0101)
endmacro

; Two blocks of <size> bytes (even) in bank $7E change places; <loop> is the label it takes. DB=7E, A/X/Y 16 bits, all used.
macro swap_words(a, b, size, loop)
    ldx.w #<size>-2
<loop>:
    lda.w <a>,x
    ldy.w <b>,x
    sta.w <b>,x
    tya
    sta.w <a>,x
    dex
    dex
    bpl <loop>
endmacro
OAM_TOP = $30               ; a sprite's attribute byte: priority 3, above every layer; its palette 0-7 is
                            ; bits 1-3 (OAM_TOP|(palette<<1))
