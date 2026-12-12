; SNES colors for Everscript's Asar patches. SNES facts only, no game: any patch may include this.
; Exported beside the patch as include/colors.asm when it writes colors; it writes nothing by itself.

; A color as the SNES keeps it in a palette (CGRAM): one word, 5 bits each of red, green and blue, 0-31,
; red lowest. rgb(31, 31, 31) is white, rgb(31, 0, 0) red.
function rgb(red, green, blue) = red|(green<<5)|(blue<<10)
