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
FOURTH_MB = $F00000         ; a patch that grows the ROM to 4 MB adds banks $F0-$FF here
FOURTH_MB_END = $FFFFFF     ; its last byte
BOY_PICTURES = $CA0003      ; the Boy's own pictures, $CA:0003-$CB:17DC; nobody else's lie there
BOY_PICTURES_END = $CB17DD
WEAPON_RECORDS = $C40000    ; the bank of the weapons' records (boy_load_weapon has one in X)
struct WeaponRecord 0
    .attack: skip 2         ; added to the Boy's attack (character_defense_and_buff_rebuild)
    .name: skip 2           ; in bank TEXTS
    .palette: skip 2        ; the Boy's palette with this weapon, in bank $90
    .range: skip 2
    .anims: skip 14         ; stand, walk, run, attacks 0-3: the stats record's first seven anims words (boy_load_weapon)
    .dodge: skip 2          ; the stats record's dodge
    .knockback: skip 2      ; the stats record's word after its .anims
endstruct
ARMOR_RECORDS = $C43896     ; by 2·armour: its record's address
struct ArmorRecord $C40000
    .added: skip 2          ; what it adds to its wearer's defence ($8F:84B4, $8F:8643)
    .defence: skip 2        ; the defence the status screen shows
endstruct
SAVE_SLOT_BASES = $C4599A   ; by slot·2 (ACTIVE_SAVE_SLOT): the slot's address in SRAM, $331 bytes from its checksum word (sram_compute_checksum)
BOY_UNARMED_COLORS = $8F9342 ; stamina_prime_and_weapon_slice_dispatch+$53: the Boy without a weapon takes his palette and loads it (to its rtl)
CAMERA_SCROLL_RTL = $909FC8 ; rtl ending camera_viewport_overworld_scroll_and_clamp (right before camera_deadzone_window_filter)
ANIM_ATTACK_0 = 6           ; byte offset of first attack animation inside Stats/WeaponRecord .anims
BOY_AI_REACH = $0020        ; melee reach of the Boy's body when used in a Dog form

; ---- Sprite palettes -------------------------------------------------------------------------------
; The characters' palettes lie in bank $90: 16 colors of a word each, color 0 see-through (knowledge
; dog_load_form, BOY_WEAPON_TABLE and the character records give each by its address in the bank).

; %palette(address) goes to color 1 of the palette at $90:address; the words after it are colors 1, 2, ...
;   %palette(PALETTE_BOY)
;       dw rgb(31, 0, 0)    ; color 1 becomes red (rgb: include/colors.asm)
PALETTES = $900000

PALETTE_BOY = $AD0B         ; the Boy without a weapon
PALETTE_BOY_END = $AE0B     ; behind his eight: the unarmed one and one per weapon kind (WeaponRecord.palette), $20 each
PALETTE_BOY_WEAPONS = $A7CB ; what a script's palette for the Boy (SCRIPT_PALETTE, a dark room) counts from
PALETTE_ICONS_FORMULAS = $C30B ; the ring items' icons (RingItem.palette): the cursor's and the formulas'
PALETTE_ICONS_FORMULAS2 = $C32B
PALETTE_ICONS_WEAPONS = $AA8B
PALETTE_ICONS_CONSUMABLES = $AA0B
PALETTE_ICONS_INGREDIENTS = $AA4B
PALETTE_ICONS_ARMOR = $C3AB
PALETTE_BUTTONS = $A98B     ; the button pictures of the menus
PALETTE_PAUSE = $AB0B       ; the pause screen's pictures (charms, trade goods)
PALETTE_MONEY = $AACB       ; the money window's (the currencies)
TEXT_COLORS_GREY = $C41EE4  ; four text colors, the last a grey (not a sprite palette: bank $C4)
; Calls a routine (DB=7E, A and X free) from code in any widths and DB; keeps A, X, Y, DB and the flags.
macro call_keeping_regs(routine)
    php
    rep #$30
    pha
    phx
    %push_db(DB_WRAM)
    jsr <routine>
    plb
    plx
    pla
    plp
endmacro

; Z clear when weapon <weapon> (a constant, 2·weapon) has been found (WEAPONS_OWNED, by its flag word and bit). Any DB; X is free.
macro weapon_owned(weapon)
    lda.l WEAPON_FLAG_WORDS+<weapon>
    tax
    lda.l WEAPON_FLAG_BITS+<weapon>
    and.l WRAM,x
endmacro

; X = a weapon's record (in WEAPON_RECORDS' bank): its look into the stats record <stats> (DB=7E), as boy_load_weapon writes
; the Boy's: the seven animations, the knockback and the dodge. The game has no routine for another record than the Boy's.
macro weapon_look(stats)
    lda.l WEAPON_RECORDS+WeaponRecord.anims+0,x  ; stand
    sta.w <stats>.anims+0
    lda.l WEAPON_RECORDS+WeaponRecord.anims+2,x  ; walk
    sta.w <stats>.anims+2
    lda.l WEAPON_RECORDS+WeaponRecord.anims+4,x  ; run
    sta.w <stats>.anims+4
    lda.l WEAPON_RECORDS+WeaponRecord.anims+6,x  ; attacks 0-3
    sta.w <stats>.anims+6
    lda.l WEAPON_RECORDS+WeaponRecord.anims+8,x
    sta.w <stats>.anims+8
    lda.l WEAPON_RECORDS+WeaponRecord.anims+10,x
    sta.w <stats>.anims+10
    lda.l WEAPON_RECORDS+WeaponRecord.anims+12,x
    sta.w <stats>.anims+12
    lda.l WEAPON_RECORDS+WeaponRecord.knockback,x
    sta.w <stats>.knockback
    lda.l WEAPON_RECORDS+WeaponRecord.dodge,x
    sta.w <stats>.dodge
    lda.l WEAPON_RECORDS+WeaponRecord.range,x
    sta.w <stats>.range
endmacro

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

; ---- PARTY_UNAVAILABLE's bits (evermore-ram.asm): a scene left the character out, and the HUD drops its box -----------
; Ivor's kitchen holes into the Dog maze set the Boy's, the pyramid's split room $56 either (the compiler's FLAG.*_UNAVAILABLE).
DOG_UNAVAILABLE = $0001
BOY_UNAVAILABLE = $0002     ; the word's other bits are charms (knowledge CHARM_FLAGS), not ours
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
NO_WAYPOINT = $FFFF         ; Character.waypoint: none (what waypoint_node_release returns)
FREEZE_BOY = $0001          ; freeze_characters, unfreeze_characters: whom (bit 3 would be a child entity)
FREEZE_DOG = $0002

; ---- Rings, scripts --------------------------------------------------------------------------------
RING_BOY = $0002            ; RING_REQUESTS: the Boy's ring menus
RING_DOG = $0004            ; the Dog's
BOTH_RINGS = RING_BOY|RING_DOG ; eor a ring with it: the other character's
RING_NO_PARTNER = $0001     ; RING_FLAGS: this ring has no partner's to change to (X does nothing in it)
SLOT_RUNS = $0002           ; ScriptSlot.state: a new or running script
SLOT_WAITS_FOR_BOX = $0008  ; waits until its box is left (in the game only the desert's wind)
SCRIPT_SLOT_SIZE = $4F
SCRIPT_SLOT_COUNT = 20
assert SCRIPT_RUN_LIST == SCRIPT_SLOTS+(SCRIPT_SLOT_COUNT*SCRIPT_SLOT_SIZE), "the run list follows the last slot"
; script_slot_next: steps the slot address in <i> (x or y) to the next script slot, and on to <loop> while one is left.
macro script_slot_next(i, loop)
    t<i>a
    clc
    adc.w #SCRIPT_SLOT_SIZE
    ta<i>
    cp<i>.w #SCRIPT_RUN_LIST
    bcc <loop>
endmacro
SOUND_CHARGED = $0018       ; the chime of a full charge
ATTR_INVINCIBLE = $14       ; attribute_bit selector: invincible, and no contact damage from the character either
FORM_WOLF = 2               ; DOG_FORM_REQUEST: the Dog's forms
FORM_WOLF_STICK = 4
FORM_GREYHOUND = 6
FORM_POODLE = 8
FORM_PODUNK = 10
FORM_TOASTER = 12
FORMULA_CURE = 6            ; formulas: the bit in ALCHEMY_KNOWN (knowledge ALCHEMY_KNOWN_FLAGS); 2·id in ALCHEMY_RING
FORMULA_FLASH = 15
FORMULA_HEAL = 18
RING_SLOT_EMPTY = $FF       ; ALCHEMY_RING: an empty slot
WEAPON_LASER_LANCE = 8      ; WEAPON_REQUEST: the Laser Lance
ALL_WEAPONS = $3FFE         ; WEAPONS_OWNED: every weapon

; ---- Text and pictures ---------------------------------------------------------------------------
TEXTS = $C40000             ; the bank of the names and descriptions (plain ASCII, 0 at the end)
TEXT_BOY_NAME = $81         ; in a string: the Boy's name, the Dog's
TEXT_DOG_NAME = $82
STRING_BAZOOKA = $C4618E    ; the game's own words
STRING_ALCHEMY = $C467E1
STRING_INGREDIENTS = $8DC21F
STRING_ITEMS = $8CC162      ; the end of "Charms/Rare Items"
STRING_TRADE_GOODS = $8CBE1C
STRING_PLAYER_STATUS = $C46783
WINDOW_GREY = $0008         ; Window.flags: grey letters
WINDOW_NO_WRAP = $0400      ; never wrap (a wrap past the last line waits for a button)
WINDOW_CLEAR = $1924        ; Window.fill: see-through
FADE_TO = $8000             ; FADE: a fade runs, to the brightness in the low byte
MENU_FADE_ARG = $0010       ; ARG and ARG2 for menu_open_delay_frames_and_input_flush: the fade out every full-screen
MENU_FADE_ARG2 = $00E0      ; menu asks for (knowledge: ring_option_alchemy)
DB_LOW_MIRROR = $8080       ; pea it : plb : plb: a code bank that mirrors low WRAM, the menus' data bank
WINDOW_PIXELS = $7FA000     ; $7F:A000-$C7FF: the windows' pixel buffers (Window.pixels, bank $7F)
WINDOW_PIXELS_END = $7FC800
WINDOW_VRAM = $0C00         ; VRAM $0C00-$1F3F is free for the windows' letters (Window.vram)
WINDOW_VRAM_END = $1F40
; A window's layout: what a menu fills a Window record from (window_open, below), %window_layout each.
struct WindowLayout 0
    .left: skip 2           ; Window.left
    .top: skip 2
    .row: skip 2
    .column: skip 2
    .pixels: skip 2
    .vram: skip 2
    .width: skip 1          ; a byte each
    .height: skip 1
endstruct
macro window_layout(left, top, row, column, pixels, vram, width, height)
    dw <left>, <top>, <row>, <column>, <pixels>&$FFFF, <vram> : db <width>, <height>
endmacro
; window_open: fills the Window record Y from the WindowLayout at <layouts>+X and opens it, as the game's option
; screens open theirs; <space> is the pixels a space. Put it once in a menu's code: %window_open_routine(my_layouts, 4).
macro window_open_routine(layouts, space)
window_open:
    lda.l <layouts>+WindowLayout.left,x
    sta.w Window.left,y
    lda.l <layouts>+WindowLayout.top,x
    sta.w Window.top,y
    lda.l <layouts>+WindowLayout.row,x
    sta.w Window.row,y
    lda.l <layouts>+WindowLayout.column,x
    sta.w Window.column,y
    lda.l <layouts>+WindowLayout.pixels,x
    sta.w Window.pixels,y
    lda.l <layouts>+WindowLayout.vram,x
    sta.w Window.vram,y
    lda.l <layouts>+WindowLayout.width,x
    and.w #$00FF
    sta.w Window.width,y
    lda.l <layouts>+WindowLayout.height,x
    and.w #$00FF
    sta.w Window.height,y
    asl a
    asl a
    asl a
    sta.w Window.pixel_height,y
    lda.w #<space>
    sta.w Window.space,y
    lda.w #1                            ; as the game's option screens
    sta.w Window.mode_06,y
    sta.w Window.mode_08,y
    sta.w Window.opening,y                ; opens at once
    lda.w #WINDOW_NO_WRAP
    sta.w Window.flags,y
    lda.w #$0000
    sta.w Window.field_24,y
    sta.w Window.field_28,y
    lda.w #WINDOW_CLEAR
    sta.w Window.fill,y
    jsl window_open_setup
    rep #$30
    rts
endmacro
; A full-screen menu, entered and left as the game's own option screens do (ring_option_alchemy,
; whose knowledge entry tells the steps). Nothing of the field is kept: leaving rebuilds it. Put it once in a
; menu's code: %full_screen_routines() gives screen_enter, screen_leave and screen_fade_in (jsr each).
; DB = DB_LOW_MIRROR, A/X/Y 16 bits.
macro full_screen_routines()
screen_enter:                           ; fade out, then forced blank with the menus' layers (BG1 stone, BG2 text)
    lda.w #MENU_FADE_ARG
    sta.b ARG
    lda.w #MENU_FADE_ARG2
    sta.b ARG2
    jsl menu_open_delay_frames_and_input_flush
    jsl oam_finalize_and_blank_unused
    jsl wait_for_nmi
    jsl dialogue_window_flush_to_vram
    jsl video_subsystem_hardware_registers_and_ppu_reset
    rep #$30
    rts
screen_leave:                           ; fade out, rebuild the field and its HUD, fade in
    jsl menu_open_delay_frames_and_input_flush
    jsl oam_finalize_and_blank_unused
    jsl wait_for_nmi
    jsl dialogue_window_flush_to_vram
    jsl field_screen_ppu_layers_and_hud_vram_init
    jsl ui_dialog_decompression_bootstrap
    jsl wait_for_nmi
    jsl window_system_reset_and_buffers_clear
    rep #$30
    stz.w CAMERA_SECOND
    ldx.w BOY_PTR
    jsl field_hud_meters_refresh_and_reactivate
    rep #$30
    ldx.w #BOY
    jsl hud_render_entity_hp_string
    rep #$30
    ldx.w #DOG
    jsl hud_render_entity_hp_string
    rep #$30
screen_fade_in:                         ; from black to full brightness, as the engine steps FADE
    stz.w SCREEN_BRIGHTNESS
    lda.w #FADE_TO|BRIGHTNESS_FULL
    sta.w FADE
    rts
endmacro

; ---- Routines patches share (pads, the AI partner, step-on boxes) ------------------------------------
; pad_unused_update: the game's own pad rule ($80:847A), for a pad the game does not read itself (two players: pad 2):
; a button is "not used up" while it is held and was newly pressed or not used up before. <held> and <unused> get the new <read>. A/X/Y 16 bits, any DB that reaches them.
macro pad_unused_update(held, unused, read)
    lda.w <held>
    eor.w <unused>
    eor.w #ALL_BITS
    and.w <read>
    sta.w <unused>
    lda.w <read>
    sta.w <held>
endmacro
; ai_anchor: the companion AI takes over the character Y, following the leader's trail from where Y is now
; (companion_waypoint_anchor_init); nothing when Y has no place on the trail. ai_release: the AI lets go of Y: its
; waypoint goes back to the pool and it has none. Each keeps Y and the game's ENTITY / ENTITY_ARG; DB=7E, A/X/Y 16 bits.
macro ai_anchor_routine()
ai_anchor:
    ldx.w Character.trail_anchor,y
    bmi ai_anchored     ; negative: no place on the trail
    lda.b ENTITY_ARG
    pha
    lda.b ENTITY
    pha
    stx.b ENTITY_ARG
    sty.b ENTITY
    phy
    jsl companion_waypoint_anchor_init
    ply
    pla
    sta.b ENTITY
    pla
    sta.b ENTITY_ARG
ai_anchored:
    rts
endmacro
macro ai_release_routine()
ai_release:
    ldx.w Character.waypoint,y
    bmi ai_released     ; negative: no waypoint
    phy
    jsl waypoint_node_release
    ply
    sta.w Character.waypoint,y    ; A = NO_WAYPOINT, which waypoint_node_release returns
ai_released:
    rts
endmacro
; step_box_find: which step-on box the character Y stands in, by the game's own search (step_on_trigger_search),
; without starting the box's script: carry set and <box> = its script, else carry clear and <box> = NO_BOX. Keeps X, Y
; and ENTITY. step_found is the target of a jsl hook at $8F:AD10, where the search has found a box (X = its script)
; and the hook took `ldy.b ENTITY : lda.b SEARCH_ANY_BOX`: while <finding> is not 0 it notes X and leaves the search.
; Nothing is pushed between the search's entry and $8F:AD10 and step_box_find reaches it by jsl, so pulling the hook's
; own 3-byte return makes the rtl return to step_box_find. <finding>, <box>: words the patch owns. DB=7E, 16 bits.
macro step_box_find_routines(finding, box)
step_box_find:
    lda.w #NO_BOX
    sta.w <box>
    inc.w <finding>
    lda.b ENTITY
    pha
    sty.b ENTITY
    phx
    phy
    jsl step_on_trigger_search
    ply
    plx
    pla
    sta.b ENTITY
    stz.w <finding>
    lda.w <box>
    cmp.w #NO_BOX
    beq step_box_none
    sec
    rts
step_box_none:
    clc
    rts
step_found:
    lda.w <finding>
    bne step_found_only
    ldy.b ENTITY        ; what the hook took
    lda.b SEARCH_ANY_BOX
    rtl
step_found_only:
    stx.w <box>
    pla                 ; the hook's own return (3 bytes): the rtl then leaves the search for step_box_find
    sep #$20
    pla
    rep #$20
    rtl
endmacro
; box_waited_for: carry set when a script waits until the step-on box <box> is left (SLOT_WAITS_FOR_BOX). Keeps X, Y.
macro box_waited_for_routine(box)
box_waited_for:
    phx
    ldx.w #SCRIPT_SLOTS
box_slot:
    lda.w ScriptSlot.state,x
    cmp.w #SLOT_WAITS_FOR_BOX
    bne box_slot_next
    lda.w ScriptSlot.box,x
    cmp.w <box>
    beq box_held
box_slot_next:
    %script_slot_next(x, box_slot)
    plx
    clc
    rts
box_held:
    plx
    sec
    rts
endmacro
; flag_load / flag_store: an owned or known bit of the game's flag tables (WEAPON_FLAG_WORDS and _BITS, ...), at
; the word offset <word> and the mask <bit> (from WRAM), to and from <own> (0 or 1). DB=7E, A/X/Y 16 bits.
macro flag_routines(word, bit, own)
flag_load:
    ldx.w <word>
    lda.l WRAM,x
    and.w <bit>
    beq flag_off
    lda.w #1
    sta.w <own>
flag_off:
    rts
flag_store:
    ldx.w <word>
    lda.w <own>
    beq flag_clear
    lda.l WRAM,x
    ora.w <bit>
    sta.l WRAM,x
    rts
flag_clear:
    lda.w <bit>
    eor.w #$FFFF
    and.l WRAM,x
    sta.l WRAM,x
    rts
endmacro
; Routines a menu's code takes once each (jsr them by the name each gives). A/X/Y 16 bits.
; sprite_draw: a sprite record; LONG_PTR = its word, A = its bank, X = x, Y = y, SPRITE_ATTR set (%sprite_draw).
macro sprite_draw_routine()
sprite_draw:
    sta.b LONG_PTR+2
    stx.b SPRITE_X
    sty.b SPRITE_Y
    jsl direct_sprite_draw_oam
    rep #$30
    rts
endmacro
; stats_rebuild: the Boy's and the Dog's stats computed again, after their equipment, levels or form changed.
macro stats_rebuild_routine()
stats_rebuild:
    phb
    jsl character_defense_and_buff_rebuild
    rep #$30
    jsl companion_stats_scaling_and_form_rebuild
    rep #$30
    plb
    rts
endmacro
; print_number: NUMBER (a 32-bit number) printed into the Window Y, through the game's NUMBER_TEXT.
macro print_number_routine()
print_number:
    phy
    phb
    %long_ptr(TEXT_PTR, WRAM+NUMBER_TEXT)
    jsl format_32bit_integer_to_decimal_ascii
    rep #$30
    plb
    ply
    jsl dialogue_format_and_append_line
    rep #$30
    rts
endmacro
; ring_item_name: A = a ring item id; TEXT_PTR = its name.
macro ring_item_name_routine()
ring_item_name:
    tax
    lda.l RING_ITEM_POINTERS,x
    tax
    lda.l RingItem.name,x
    sta.b TEXT_PTR
    lda.w #TEXTS>>16
    sta.b TEXT_PTR+2
    rts
endmacro
ANCHOR_INGREDIENT_DX = -6   ; an ingredient's animation is drawn 6 pixels right of and 5 below a ring icon's anchor:
ANCHOR_INGREDIENT_DY = -5   ; add these to centre it like the others
WINDOW_MAP_VRAM = $0800     ; where WINDOW_MAP is uploaded (a VRAM word address)
WINDOW_MAP_WIDTH = 32       ; tiles a row (a VRAM word each)
WINDOW_MAP_ROW = WINDOW_MAP_WIDTH*2 ; bytes a row
WINDOW_MAP_EMPTY = $0FFF    ; its word of an empty tile
VRAM_SPARE = $0400          ; VRAM no menu screen uses (the stone layer's map is 32 × 32)
; A sprite record (direct_sprite_draw_oam): a count of chunks, the offset of the first, a box when there are 3 or
; more (x, y, width, height), then the chunks: a size, x, y and a word, the picture block.
SPRITES = $CC0000           ; the bank of the menus' sprite records
SPRITE_CURSOR = $CC36B9     ; the menus' pointing cursor
SPRITE_ARROW_UP = $CC36C5
SPRITE_ARROW_DOWN = $CC36CC
SPRITE_Y_EXIT = $CC3995     ; "Y EXIT"
SPRITE_SEARCH = $CC3A8F     ; the Action screen's words: "SEARCH" and "FIGHT" (the Dog's row), "DEFENSIVE" and "AGGRESSIVE" (the Boy's)
SPRITE_FIGHT = $CC3AB3
SPRITE_DEFENSIVE = $CC3A24
SPRITE_AGGRESSIVE = $CC3A57
FIGHT_X = $A7               ; where the game puts "FIGHT" on that screen
AGGRESSIVE_X = $8F          ; "AGGRESSIVE" on the Action screen, left of where the shorter "FIGHT" starts
BOY_MARKER = $CA0165        ; the Boy's marker on the Action screen (boy_load_weapon)
MARKER_BOTTOM_Y = 144       ; the Boy's marker on the Action screen's lower row: 55 pixels under his place on the upper one
BOY_FACE = $CC37AC          ; his face beside the HP (hud_portraits_init)
DOG_PAGE_PICTURE = $AAAB    ; the Dog's stats page's loop starts with a picture: its block, and where it goes
DOG_PAGE_PICTURE_AT = $000A
SPRITE_PLAIN = 2            ; the first chunk's offset: no box
SPRITE_BOXED = 6            ; ... after a box
CHUNK_8 = $10               ; a chunk 8 × 8
CHUNK_16 = $11              ; 16 × 16
; A sprite record of `chunks` chunks (1 or 2: no box), then %sprite_chunk each.
macro sprite_record(chunks)
    db <chunks>, SPRITE_PLAIN
endmacro
; ... of 3 or more, after their box: its corner and size in pixels.
macro sprite_record_boxed(chunks, x, y, width, height)
    db <chunks>, SPRITE_BOXED, <x>, <y>, <width>, <height>
endmacro
; A chunk: CHUNK_8 or CHUNK_16, at x, y from the record's point, showing picture block `block` (BLOCK_*).
macro sprite_chunk(size, x, y, block)
    db <size>, <x>, <y> : dw <block>
endmacro
BLOCK_BUTTON_B = $079A      ; picture blocks: a button
BLOCK_BUTTON_X = $079D
BLOCK_PILL_L_LEFT = $07A1   ; the L and R pills, two halves each
BLOCK_PILL_L_RIGHT = $07A0
BLOCK_PILL_R_LEFT = $079F
BLOCK_PILL_R_RIGHT = $079E
BLOCK_SMALL_A = $0B40       ; small letters
BLOCK_SMALL_E = $0B39
BLOCK_SMALL_L = $0B6C
BLOCK_SMALL_S = $0B44
BLOCK_SMALL_T = $0B41

; ---- Items: the ring items and the game's tables of them -------------------------------------------
; A ring item id is 2·n: RING_ITEM_POINTERS by id gives its RingItem in bank $8E.
RING_ITEM_POINTERS = $8E8000
struct RingItem $8E0000
    .name: skip 2           ; in bank TEXTS
    .icon: skip 2           ; its animation (bank $C4)
    .palette: skip 2        ; in bank $90 (PALETTE_ICONS_*)
    .index: skip 2          ; the weapon, formula, consumable, armour or ingredient it stands for
endstruct
RING_ITEM_WEAPONS = $28     ; the weapons from the first, by 2
RING_ITEM_BAZOOKA = $40
RING_ITEM_AMMO = $42
RING_ITEM_FORMULAS = $48
RING_ITEM_CONSUMABLES = $8E
RING_ITEM_ARMOR = $A0       ; a vest first
RING_ITEM_COLLAR = $E8      ; a collar of the Dog's
RING_ITEM_INGREDIENTS = $118 ; not in ingredient order (RingItem.index)
RING_ITEM_INGREDIENTS_LAST = $142
RING_ITEM_ATLAS_AMULET = RING_ITEM_INGREDIENTS+(10*2) ; among the ingredients' ring items
WEAPON_BAZOOKA = $1A        ; WEAPON: the bazooka, the last (weapons count by 2; 0, the fist, has no record)
STATUS_REGROWTH = $40       ; a character's status (status_effect_apply): Regrowth's
STATUS_SLOW_BURN = $70      ; ... Slow Burn's
BAZOOKA_STRIKE = $12        ; what a strike with the Bazooka itself adds to the attack ($8F:8469)
WEAPON_BONE = 2             ; WEAPON: the Bone Crusher, the first weapon
WEAPON_LEVEL_1 = $0100      ; WEAPON_LEVELS: a new game's, level 1 with no progress
KILLS_FULL = $0300          ; DOG_ATTACK_LEVEL: kills raise it no further ($8F:97C0)

; The Boy's animations with a sword, as a character's or a Dog form's record names them (bank $C4).
BOY_ANIM_STAND = $3FBE
BOY_ANIM_WALK = $3FCE
BOY_ANIM_RUN = $3FDE
BOY_ANIM_ATTACK_1 = $3FFE
BOY_ANIM_ATTACK_2 = $400E
BOY_ANIM_ATTACK_3 = $401E
BOY_ANIM_ATTACK_4 = $402E
BOY_ANIM_KNOCKBACK = $3F2E
BOY_ANIM_LYING = $41BA      ; on the ground, no HP left
; Animation numbers of the script command animate (animate_id_records): the Boy's poses, and the Dog's the scenes name
BOY_ASLEEP = $28
BOY_FALLS = $26
BOY_LANDS = $24
BOY_WHIRLS = $20
BOY_TELEPORTS = $2E
BOY_BENDS = $18
BOY_RISES = $1C
DOG_ASLEEP = $3A
DOG_ASLEEP_2 = $48
DOG_ASLEEP_3 = $5A
DOG_FALLS = $3C
DOG_FALLS_2 = $40
DOG_FALLS_3 = $50
DOG_FALLS_4 = $52
DOG_FALLS_5 = $54
DOG_FALLS_6 = $64
DOG_FALLS_7 = $66
DOG_LANDS = $44
DOG_WHIRLS = $38
DOG_TELEPORTS = $58
DOG_STICK = $32
DOG_STICK_2 = $34
DOG_BARKS = $170
DOG_BARKS_2 = $172
DOG_SITS = $3E
DOG_SITS_2 = $4A
DOG_SITS_3 = $5C
DOG_DUCKS = $4C
DOG_STANDS = $5E
DOG_STANDS_2 = $60
DOG_STANDS_3 = $16E
DOG_TOASTER = $D4
DOG_TOASTER_2 = $D6
DOG_TOASTER_3 = $D8
DOG_TOASTER_4 = $DA
DOG_HURT = $19E
DOG_EATS = $1A0

INGREDIENT_COUNT = 22
FORMULA_BOOK = INGREDIENTS_SPENT+INGREDIENT_COUNT-FORMULA_PROGRESS ; the size of progress, levels and ingredients spent together
WEAPON_COUNT = WEAPON_BAZOOKA/2 ; the bazooka included
AMMO_COUNT = 3
FORMULA_COUNT = 35
CONSUMABLE_COUNT = 8
assert CONSUMABLES == INGREDIENTS+INGREDIENT_COUNT, "the consumables follow the ingredients (one bag of INGREDIENT_COUNT+CONSUMABLE_COUNT bytes)"
ARMOR_COUNT = 40
CHARM_COUNT = 20            ; 14 charms, then 6 key items
KEY_ITEMS_FIRST = 14        ; the charm row of the first key item (they are story flags)
TRADE_GOOD_COUNT = 13
CURRENCY_COUNT = 4
CALL_BEADS = 7              ; CONSUMABLES: the Call Beads (their capacity: CALL_BEADS_CAPACITY)
WEAPON_FLAG_WORDS = $C459A4 ; by 2·weapon: the WRAM word of its owned bit, and the bit
WEAPON_FLAG_BITS = $C459C0
WEAPON_KINDS = $C459DC      ; by 2·weapon: its kind (WEAPON_HELD_KIND)
WEAPON_TEXTS = $C459F8      ; by 2·weapon: its description, in bank TEXTS
FORMULA_FLAG_WORDS = $C45C3B ; by 2·formula: the WRAM word of its known bit, and the bit
FORMULA_FLAG_BITS = $C45C81
FORMULA_RING_ITEMS = $C45BAF
FORMULA_TEXTS = $C45D51
CHARM_FLAG_WORDS = $8CBBB0  ; by 2·charm (14 charms, then 6 key items): the owned bit's word, and the bit
CHARM_FLAG_BITS = $8CBBD8
CHARM_NAMES = $8CBC1A
CHARM_TEXTS = $8CC3D0
CHARM_PICTURES = $C45A12    ; by 3·charm: a sprite record
TRADE_NAMES = $8CBC00       ; by 2·good
TRADE_PICTURES = $C45A4E    ; by 3·good: a sprite record
CURRENCY_NAMES = $8F8704    ; by 3·currency: a long pointer
CURRENCY_PICTURES = $CC3C56 ; 7-byte sprite records
BOY_XP_TABLE = $8C8BD0      ; by 3·(level-1): the experience at that level, then for the next one (24 bits each)
DOG_XP_TABLE = $8C8CFC
struct Xp 0                 ; an entry: the experience a level starts at, 24 bits
    .low: skip 2
    .high: skip 1
endstruct
XP_SIZE = 3                 ; the next level's entry follows
SOUND_CURSOR = $0003        ; play_sound: a menu cursor moves
SOUND_CONFIRM = $0012       ; ... a choice is made
RING_BIT0 = $0001           ; RING_REQUESTS bit 0: its meaning is not known yet (the cheat menu does not open then)

MOST_STOCKED = 99           ; the most of an ingredient, an ammunition, a trade good (the game's own limits)
MOST_CARRIED = 6            ; ... of a consumable, an armour piece
TOP_LEVEL = 99              ; the Boy's and the Dog's
WEAPON_TOP_LEVEL = 3        ; levels 1-3
FORMULA_TOP_LEVEL = 9       ; levels 0-9

; ---- Rooms ------------------------------------------------------------------------------------------
ROOM_BRIAN = $15            ; Brian's room (a start: the room has no enter script in the game)
ROOM_JUNGLE = $5B           ; the jungle, Act 1's start
ROOM_CRUSTACIA_WEST = $07   ; west of Crustacia, the broken bridge (a start: its east entrance)
ROOM_BLIMP_SHORE = $4F      ; Crustacia's east shore, outside Blimp's cave (a start: its west entrance)

; ---- WRAM the game never touches, which our patches use --------------------------------------------
; Two players: OUR_RAM..OUR_RAM_END (struct Two), and two words per script slot from OUR_SLOT_RAM;
; with two boys SECOND_BOY_RAM..SECOND_BOY_RAM_END (struct Second), then SECOND_PAGE_RAM, and STATUS_RAM.
; The Boy's body: BODY_RAM..BODY_RAM_END (struct Body), past OUR_SLOT_RAM_END.
OUR_RAM = $AE00
OUR_RAM_END = $AE50
BODY_RAM = $B630
BODY_RAM_END = $B63A
SECOND_BOY_RAM = $AE50      ; two boys: the second boy's own copies of what the game keeps once (struct Second)
SECOND_BOY_RAM_END = $AFC0
SECOND_PAGE_RAM = $AFC0     ; ... and what his stats page keeps while it is open (struct SecondPage)
SECOND_PAGE_RAM_END = $AFF0
NO_CLIP_BY_L = $AFF0        ; the build menu's "Hold L: no clip": who has it from L (holds.asm L_GAVE_BOY, L_GAVE_DOG)
OUR_SLOT_RAM = $B000
OUR_SLOT_RAM_END = $B62C     ; past the two words of the last slot (SCRIPT_RUN_LIST-SCRIPT_SLOTS on from OUR_SLOT_RAM)
STATUS_RAM = $B800          ; ... and who cast the status a character has (STATUS_CASTER)
STATUS_RAM_END = $BA00
; Battery RAM the game never touches (past SAVE_SLOTS_END, evermore-ram.asm), which our patches use.
SECOND_SAVE_SRAM = $7800    ; two boys: a block per save slot with the second boy's things (struct SecondSave)
SECOND_SAVE_SRAM_END = $8000
