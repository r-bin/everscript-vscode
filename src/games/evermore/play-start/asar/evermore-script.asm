; Secret of Evermore (US): event-script addresses, ranges and command macros. Writes nothing by itself.

SCRIPTS = $928000           ; script pointers count from here: three bytes, the offset (tbl_room_enter_scripts)
SCRIPT_ENTER_BRIAN = $928084 ; the pointer to Brian's room's enter script (none in the game: 0)
SCRIPT_INTRO = $92E0CA      ; the intro's first script (room $61's enter script)
SCRIPT_INTRO_END = $92E3AD  ; its end (after its return at $92:E3AC): a start written over it must stop here
GLOBAL_WEST_ENTRANCE = $1D  ; call_id: the room change of an outdoor east exit into a west entrance (the arrival's walk-in and state)
GLOBAL_EAST_ENTRANCE = $19  ; call_id: the same for a west exit into an east entrance
SCRIPT_SKIP_INTRO_GATE = $92E4AB ; in room $31's enter script: "no save: skip arming Start" (a jump_if_true)
SCRIPT_SKIP_INTRO_DISTANCE = SCRIPT_SKIP_INTRO_GATE+4 ; its jump distance, a word
LOOT_SCRIPTS = $92A44C      ; loot_nature, loot_gourd, loot_other_gourd and (after what draws its find) loot_remains, an enemy's, to LOOT_SCRIPTS_END
LOOT_SCRIPTS_END = $92A584
LOOT_ASKS_BOY_1 = $92A450   ; where each of the four asks "is it the Boy?"
LOOT_ASKS_BOY_2 = $92A486
LOOT_ASKS_BOY_3 = $92A4B7
LOOT_ASKS_BOY_4 = $92A550
LOOT_ANIMATES_BOY = $92A456 ; "animate boy, loot" in loot_nature
LOOT_ANIMATES_BOY_4 = $92A556 ; ... in loot_remains

; Scripts that ask "is it the Boy?" and then hold, turn or pose the Boy record alone (from, to exclusive).
SCRIPT_TALK_BOY_1 = $94AE34     ; act 1 talk
SCRIPT_TALK_BOY_1_END = $94AE51
SCRIPT_TALK_BOY_2 = $94C540     ; act 1 talk
SCRIPT_TALK_BOY_2_END = $94C689
SCRIPT_PYRAMID_FIND = $9587D7   ; room $55, pyramid find
SCRIPT_PYRAMID_FIND_END = $9587F1
SCRIPT_LEVER_07 = $96B934       ; room $07, lever
SCRIPT_LEVER_07_END = $96B970
SCRIPT_LEVERS_05 = $96C09B      ; room $05, two levers
SCRIPT_LEVERS_05_END = $96C113
SCRIPT_FORMULAS_14 = $99878A    ; room $14, two formulas
SCRIPT_FORMULAS_14_END = $998867
SCRIPT_LEVERS_12 = $998D9C      ; room $12, eight levers
SCRIPT_LEVERS_12_END = $998F8C
SCRIPT_LEVER_13 = $9991AE       ; room $13, lever
SCRIPT_LEVER_13_END = $9991F2
SCRIPT_FIND_00 = $9B92AD        ; room $00, find
SCRIPT_FIND_00_END = $9B92E1
SCRIPT_COUNTER_46 = $9BCFD6     ; room $46, counter
SCRIPT_COUNTER_46_END = $9BD050
struct ScriptRange 0
    .from: skip 2
    .to: skip 2
    .bank: skip 2
    .end:
endstruct
macro script_range(from, to)
    dw (<from>)&$FFFF, (<to>)&$FFFF, (<from>)>>16
endmacro

; Values a script reads (expression sub-ops with bit 7 set: the last of an expression)
EXPR_BOY = $D0
EXPR_DOG = $D1

; A command is an opcode byte and its operands. A value operand is an expression: sub-op bytes, the last one with
; bit 7 set ($84 = "a word follows, end", $D0 = "the Boy, end"). %value writes the shortest form of a constant.
; A constant as the last part of an expression: 0-15 and 16-31 in one byte, else a byte or a word.
macro value(v)
    if (<v>) >= 0 && (<v>) < 16
        db $B0+(<v>)
    elseif (<v>) >= 16 && (<v>) < 32
        db $E0+(<v>)-16
    elseif (<v>) >= 0 && (<v>) < 256
        db $82, <v>
    else
        db $84 : dw <v>
    endif
endmacro

; write_word: the word at `address` (SCRIPT_VARS + a word) becomes `value` (opcode $18).
macro write_word(address, value)
    db $18 : dw <address>-SCRIPT_VARS : db $84 : dw <value>
endmacro

; write_byte: the byte at `address` (SCRIPT_VARS + a word) becomes `value` (opcode $14).
macro write_byte(address, value)
    db $14 : dw (<address>)-SCRIPT_VARS
    %value(<value>)
endmacro

; write_bytes: `count` bytes from `address` each become `value` (a write_byte a byte).
macro write_bytes(address, count, value)
    !write_bytes_i #= 0
    while !write_bytes_i < <count>
        %write_byte((<address>)+!write_bytes_i, <value>)
        !write_bytes_i #= !write_bytes_i+1
    endwhile
endmacro

; set_flag: bit `bit` (0-7) of the byte at `address` (SCRIPT_VARS + a byte) becomes `value`, 0 or 1 (opcode $0C;
; its operand counts bits from SCRIPT_VARS).
macro set_flag(address, bit, value)
    db $0C : dw ((<address>)-SCRIPT_VARS)*8+(<bit>)
    %value(<value>)
endmacro

; call_id: runs the game's global script `id` (opcode $A3, the id a byte).
macro call_id(id)
    db $A3, <id>
endmacro

; attribute_bit: `who` (EXPR_BOY, EXPR_DOG) gets the on/off switch `selector` (ATTR_*) (opcode $A9).
macro attribute_bit(who, selector)
    db $A9, <who>
    %value(<selector>)
endmacro

; load_map: the party goes to `room` at (x, y), in 8-pixel units; ends the script (opcode $22).
macro load_map(x, y, room)
    db $22, <x>, <y> : dw <room>
endmacro

; fade_in: the screen fades in (opcode $26). unfreeze_boy_and_dog: both may move again (opcode $C1).
macro fade_in()
    db $26
endmacro
macro unfreeze_boy_and_dog()
    db $C1
endmacro

; select_alchemy: the alchemists' formula selection screen, as an alchemist's talk opens it (opcode $63, no operands;
; Everscript's optional preselect, a formula just learned, is a write to PRESELECT_ALCHEMY before it).
macro select_alchemy()
    db $63
endmacro

; end: the script ends (opcode $00).
macro end()
    db $00
endmacro

; A script pointer: three bytes, `label` as an offset from SCRIPTS.
macro script_pointer(label)
    dl <label>-SCRIPTS
endmacro
