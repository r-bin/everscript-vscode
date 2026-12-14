; Secret of Evermore (US): the ROM layout and the values Everscript's Asar patches share, by our own names.
; Every patch the extension exports includes this file (after include/snes.asm and evermore-ram.asm), and the tabs
; assemble their code against it, so a name means the same in the tab's code and in the patch. Values and macros
; only: this file writes nothing. RAM: evermore-ram.asm; event-script commands: evermore-script.asm; the routines
; and tables a patch calls come with it in names.asm (generated, only what it uses).
; Evidence: the knowledge entries (soe://rom/..., soe://ram/...) and the comments in our patches' sources.

; ---- ROM layout ------------------------------------------------------------------------------------
; The game is 3 MB of HiROM: banks $C0-$EF, code mirrored at $80-$AF.
EMPTY_81 = $819BDC          ; empty ROM in bank $81 that nothing reads (knowledge BANK81_PAD_9BDC)
EMPTY_81_END = $81A758      ; the first byte after it
EMPTY_FILL = $57            ; the byte the game's empty ROM holds
FOURTH_MB = $F00000         ; a patch that grows the ROM to 4 MB adds banks $F0-$FF here (to $FF:FFFF)
BOY_PICTURES = $CA0003      ; the Boy's own pictures, $CA:0003-$CB:17DC; nobody else's lie there
BOY_PICTURES_END = $CB17DD
WEAPON_RECORDS = $C40000    ; the bank of the weapons' records (boy_load_weapon has one in X)
struct WeaponRecord 0
    skip 4
    .palette: skip 2        ; the Boy's palette with this weapon, in bank $90
endstruct
BOY_UNARMED_COLORS = $8F9342 ; stamina_prime_and_weapon_slice_dispatch+$53: the Boy without a weapon takes his palette and loads it (to its rtl)

; ---- Sprite palettes -------------------------------------------------------------------------------
; The characters' palettes lie in bank $90: 16 colors of a word each, color 0 see-through (knowledge
; dog_load_form, BOY_WEAPON_TABLE and the character records give each by its address in the bank).
; %palette(address) goes to color 1 of the palette at $90:address; the words after it are colors 1, 2, ...
;   %palette(PALETTE_BOY)
;       dw rgb(31, 0, 0)    ; color 1 becomes red (rgb: include/colors.asm)
PALETTES = $900000
PALETTE_BOY = $AD0B         ; the Boy without a weapon
PALETTE_BOY_WEAPONS = $A7CB ; the Boy's palettes with a weapon, one per weapon kind
macro palette(address)
    org PALETTES+<address>+2
endmacro

; ---- What the character record's words hold (evermore-ram.asm Character) -----------------------------
CHAR_BIT0 = $0001           ; +$10 bit 0: its meaning is not known yet
CHAR_INVINCIBLE = $0002     ; takes no damage
CHAR_SCRIPTED = $0020       ; a script holds the character: Select will not switch, its walks keep their time
CHAR_NO_CLIP = $0400        ; walks through walls
CHAR_BIT12 = $1000          ; +$10 bit 12: its meaning is not known yet
CHAR_HELD = CHAR_BIT0|CHAR_SCRIPTED ; not free to walk into a step-on box
CHAR_NOT_FREE = CHAR_HELD|CHAR_BIT12 ; not free to open a ring menu or be handed to the AI
CHAR2_CHARGING = $0800      ; +$12: an attack is being charged
PROTECT_ATLAS = $0008       ; +$14: the Atlas glitch's invincibility
ATLAS_STAT = $EFFF          ; what the Atlas glitch leaves in the stats it overflows
BUFF_JAGUAR_RING = $0002    ; BUFF_FLAGS: the Jaguar Ring (run without it in the inventory)
ACT_HURT = $0001            ; +$16: what the character does
ACT_WALK = $0004
ACT_RUN = $0008
ACT_ATTACK = $0010
ACT_CAST = $0020
FACE_MASK = $000E           ; +$22: the facing, an even number 0-14
CELL_TRIGGER = $4000        ; +$3C: the cell is marked: some step-on box is here
AI_IDLE_WALK = $000D        ; +$78: the Dog's AI walks straight on, until a wall or the leash
NO_BOX = $FFFF              ; STEP_BOX and the like: none
NO_SCRIPT = $FFFF           ; SELECT_SCRIPT: none
NO_WEAPON = $FFFF           ; WEAPON_LOADED: none, so the loader loads the weapon again
FREEZE_BOY = $0001          ; freeze_characters, unfreeze_characters: whom (bit 3 would be a child entity)
FREEZE_DOG = $0002

; ---- Rings, scripts, sounds ------------------------------------------------------------------------
RING_BOY = $0002            ; RING_REQUESTS: the Boy's ring menus
RING_DOG = $0004            ; the Dog's
RING_OPEN = $0001           ; RING_FLAGS: a ring menu is open
SLOT_RUNS = $0002           ; ScriptSlot.state: a new or running script
SLOT_WAITS_FOR_BOX = $0008  ; waits until its box is left (in the game only the desert's wind)
SCRIPT_SLOT_SIZE = $4F
SCRIPT_SLOT_COUNT = 20
SOUND_CHARGED = $0018       ; the chime of a full charge
ATTR_INVINCIBLE = $14       ; attribute_bit selector: invincible, and no contact damage from the character either
FORM_STICK_WOLF = 8         ; DOG_FORM_REQUEST: the wolf with the stick (Act 1)
WEAPON_LASER_LANCE = 8      ; WEAPON_REQUEST: the Laser Lance
ALL_WEAPONS = $3FFE         ; WEAPONS_OWNED: every weapon

; ---- Rooms ------------------------------------------------------------------------------------------
ROOM_BRIAN = $15            ; Brian's room (the Boy's start in the Party tab)
ROOM_JUNGLE = $5B           ; the jungle, Act 1's start

; ---- WRAM the game never touches, which our patches use --------------------------------------------
; Two players: $AE00-$AE2F and $AE3A-$AE4F, and a word per script slot from $B000 (party-tab two-players.asm).
; The Boy's body: $AE30-$AE39 (party-tab boy-body.asm).
OUR_RAM = $AE00
OUR_RAM_END = $AE50
OUR_SLOT_RAM = $B000
