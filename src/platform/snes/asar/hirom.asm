; HiROM helpers for Everscript's Asar patches. SNES facts only, no game: any HiROM patch may include this.
; Exported beside the patch as include/hirom.asm; it defines macros and writes nothing by itself.

; Grows the ROM by whole banks: banks `first` to `last` (HiROM $C0-$FF numbering) are added, filled with `byte`.
; Asar fills one bank at a time, so the banks are filled one by one. A game's empty ROM is often not $00;
; filling the new part with the game's own empty byte keeps it alike.
;   %hirom_grow($F0, $FF, $57)    ; a 3 MB game becomes 4 MB, the new part filled with $57
macro hirom_grow(first, last, byte)
    fillbyte <byte>
    !hirom_grow_bank #= <first>
    while !hirom_grow_bank <= <last>
        org !hirom_grow_bank<<16
        fill $10000
        !hirom_grow_bank #= !hirom_grow_bank+1
    endwhile
endmacro
