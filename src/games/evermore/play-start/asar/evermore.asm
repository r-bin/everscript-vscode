; Secret of Evermore (US): the constants Everscript's Asar patches share, by our own names.
; Every patch the extension exports includes this file, and the tabs assemble their code against it, so a
; name here means the same in the tab's code and in the patch. Values only: this file writes nothing.
; The routines and RAM a patch needs besides these come with the patch, in names.asm (generated, only what it uses).
; Evidence: the knowledge entries named in the comments (soe://rom/..., soe://ram/...).

; ---- ROM layout ------------------------------------------------------------------------------------
; The game is 3 MB of HiROM: banks $C0-$EF, code mirrored at $80-$AF.
EMPTY_81 = $819BDC          ; empty ROM in bank $81 that nothing reads (knowledge BANK81_PAD_9BDC)
EMPTY_81_END = $81A758      ; the first byte after it
EMPTY_FILL = $57            ; the byte the game's empty ROM holds
FOURTH_MB = $F00000         ; a patch that grows the ROM to 4 MB adds banks $F0-$FF here (to $FF:FFFF)

; ---- The party -------------------------------------------------------------------------------------
BOY = $4E89                 ; $7E:4E89, the Boy's character record
DOG = $4F37                 ; $7E:4F37, the Dog's
LEADER = $0F42              ; $7E:0F42, the character the camera and the doors follow (BOY or DOG)

; ---- WRAM the game never touches, which our patches use --------------------------------------------
; Two players: $AE00-$AE2F and $AE3A-$AE4F, and a word per script slot from $B000 (party-tab two-players.asm).
; The Boy's body: $AE30-$AE39 (party-tab boy-body.asm).
OUR_RAM = $AE00
OUR_RAM_END = $AE50
OUR_SLOT_RAM = $B000
