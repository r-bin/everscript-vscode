; The cheat menu demo (docs/open-evermore/cheat-menu.md): a full-screen menu in the style of the alchemy screen.
; Hold L and R in the field to open it. Our own code: every string, icon and table below is read from the ROM at
; runtime, by address or by routine name; no byte of the game is repeated here.
;
;   L / R        previous / next category (the strip of icons under the title)
;   Up / Down    choose a row
;   Left / Right change the amount or level (on / off where there is none)
;   B or A       owned on / off; where nothing is owned: all (max) / none
;   X            every row of the category to its maximum
;   Y or Start   leave
;
; One file: everything stays in one bank, so `jsr` and the handler tables work wherever it is placed.
; Registers: A, X, Y 16 bits and D = 0 everywhere; DB = $80 (low WRAM and the upper half of ROM). WRAM from $2000 up
; is read and written with `.l` (WRAM+name). Game routines clobber A, X, Y and direct page $02-$48, so state lives in
; Menu and Rows. The game's words, routines and tables: include/evermore-ram.asm, evermore.asm, names.asm.

!PAGES = 10                 ; categories
!CM_BANK = cheat_menu_hook>>16 ; this code's bank: its strings and sprite records
!ROWS = 7                   ; rows on screen

; ---- Our WRAM ----------------------------------------------------------------------------------------
; The shop and save prompts' menu variables, free while this screen runs.
struct Menu SHOP_MENU_VARS
    .row: skip 2            ; the selected row of the category
    .top: skip 2            ; the first row on screen
    .page: skip 2           ; the category, 0 to !PAGES-1 (PAGE_*)
    .entry: skip 2          ; the row the category handlers work on
    .screen_row: skip 2     ; where Menu.entry is on screen, 0 to !ROWS-1
    .value: skip 2          ; the row's value, 32 bits
    .value_hi: skip 2
    .min: skip 2
    .max: skip 2            ; 32 bits
    .max_hi: skip 2
    .step: skip 2
    .own: skip 2            ; the row's owned / known / on flag, 0 or 1
    .t0: skip 2             ; scratch
    .t1: skip 2
    .t2: skip 2
    .t3: skip 2
    .flag_word: skip 2      ; the row's flag: a WRAM word and its bit, from the game's tables
    .flag_bit: skip 2
    .keys: skip 2           ; the buttons the loop acts on this frame
    .line: skip 2           ; the screen row a list loop is at
    .icon_type: skip (!ROWS+1)*2 ; a word a screen row: ICON_NONE, ICON_RING or ICON_STILL
    .icon_ptr: skip (!ROWS+1)*2  ; ICON_STILL: the sprite record's address in bank SPRITES
    .i: skip 2
    .column: skip 2
    .t4: skip 2
    .t5: skip 2
    .t6: skip 2
    .pending: skip 2        ; buttons pressed while the list was being drawn
    .target_slot: skip 2    ; the slot (a pair of tile rows of the list window) being printed into
endstruct

; The list window has one slot more than the screen shows. A row is printed into the spare slot, out of sight, and the
; frame layer's map is then pointed at it in the same vertical blank as the sprites: nothing is ever seen half drawn.
; Kept in the debug ring's buffer, which this release never fills, past its count, cursor and first item.
struct Rows RING_DEBUG
    skip 6                  ; left alone: the count stays 0, so no ring menu shows the debug ring
    .slot: skip !ROWS*2     ; the slot each screen row shows; ROW_BLANK: the row is blank
    .spare: skip 2          ; the slot no row shows
    .map_base: skip 2       ; the map word of the list window's first tile
    skip 10                 ; unused
    .saved_page: skip 2     ; kept between openings
    .combo_held: skip 2     ; not 0: L and R are still held from the last opening
    .end:
endstruct
assert Rows.end == RING_DEBUG_END, "Rows run past RING_DEBUG_END"
ROW_BLANK = $8000

; The game's text windows 0-2 (Window records, evermore-ram.asm) and animation records the open screen frees.
TITLE_WINDOW = WINDOW_0
LIST_WINDOW = WINDOW_1
DESC_WINDOW = WINDOW_2
; ANIM_RECORDS: 0-6 the rows' icons, 7-16 the category strip

; ---- The screen ----------------------------------------------------------------------------------------
PAGE_MONEY = 8              ; Menu.page: the categories, in the order of the tables at the end
PAGE_PARTY = 9
BAZOOKA_ROW = WEAPON_COUNT-1            ; the weapons' last row
SHIFT_WORDS = (!ROWS-1)*2   ; a scroll moves every row but one: of a word a row
SHIFT_RECORDS = (!ROWS-1)*ANIM_RECORD_SIZE ; of a record a row

; The windows' letters are drawn into pixel buffers in bank $7F (TILE_2BPP_BYTES a tile), then uploaded to VRAM.
TITLE_PIXELS = WINDOW_PIXELS
TITLE_VRAM = WINDOW_VRAM
TITLE_W = 13                ; in tiles
TITLE_H = 3
TITLE_TOP = 7               ; the first line, pixels below the window's top
TITLE_ROW = 1               ; its first tile on screen
TITLE_COLUMN = 3
TITLE_BYTES = (TITLE_W*TITLE_H)*TILE_2BPP_BYTES
LIST_PIXELS = WINDOW_PIXELS+$0300       ; column by column: LIST_H tiles of a column, SLOT_BYTES a slot
LIST_VRAM = WINDOW_VRAM+$0180
LIST_W = 26
LIST_H = 16
LIST_ROW = 7                ; its first tile on screen
LIST_COLUMN = 3
SLOT_BYTES = 32             ; a slot: two tile rows
SLOT_MASK = $000F           ; Menu.target_slot's slot number (the list window has fewer than 16)
NAME_X = 20                 ; where a row's name and its value start, in pixels
VALUE_X = 150
DESC_PIXELS = WINDOW_PIXELS+$1F00
DESC_VRAM = WINDOW_VRAM+$0F80
DESC_W = 28
DESC_H = 4
DESC_TOP = 2
DESC_ROW = 23
DESC_COLUMN = 2
DESC_BYTES = (DESC_W*DESC_H)*TILE_2BPP_BYTES
SCRATCH_VRAM = VRAM_SPARE   ; text is printed here, then uploaded whole
LETTER_SPACE = 4            ; Window.space: pixels a space (our choice)
; The frames around the list and the description (window_box_frame_render), in tiles: column, row, width, height.
LIST_BOX_X = 1
LIST_BOX_Y = 6
LIST_BOX_W = 30
LIST_BOX_H = 16
DESC_BOX_X = 1
DESC_BOX_Y = 22
DESC_BOX_W = 30
DESC_BOX_H = 6              ; two lines

; The frame layer's map: WINDOW_MAP (WRAM) is uploaded to WINDOW_MAP_VRAM.
LIST_MAP = WINDOW_MAP+(((LIST_ROW*32)+LIST_COLUMN)*2) ; the list window's first tile in it

; Sprites: screen pixels, and the sprite palettes cm_obj_palettes loads into slots 0-6 (slot 7: cm_t_palette7).
CURSOR_SLOT = 0
BUTTON_SLOT = 4
STILL_SLOT = 7
ATTR_CURSOR = OAM_TOP|(CURSOR_SLOT<<1)
ATTR_BUTTONS = OAM_TOP|(BUTTON_SLOT<<1)
ATTR_STILL = OAM_TOP|(STILL_SLOT<<1)
ATTR_RECORD = OAM_TOP       ; an animation record adds its own palette (AnimRecord.attributes)
CURSOR_X = 15               ; the cursor left of the selected row
LIST_Y = 60                 ; ... of the first one; 16 pixels a row
ICON_X = 32                 ; a row's icon
ICON_Y = 62
HINT_Y = 12                 ; the button hints right of the title
HINT_SET_X = 132
HINT_ALL_X = 172
HINT_EXIT_X = 210
PILL_Y = 29                 ; L and R at the ends of the category strip
PILL_L_X = 6
PILL_R_X = 218
TAB_X = 50                  ; the category strip: 17 pixels a category
TAB_Y = 36
HOP = 2                     ; the open category's icon hops this high,
HOP_FRAMES = 16             ; ... every 16 frames
MARKER_X = 46               ; the marker under the open category
MARKER_Y = 45
ARROW_X = 228               ; more rows above, below
ARROW_UP_Y = 50
ARROW_DOWN_Y = 168
ICON_NONE = 0               ; Menu.icon_type
ICON_RING = 1               ; a ring item's animation (an AnimRecord)
ICON_STILL = 2              ; a still sprite record in bank SPRITES

; ---- What a row is --------------------------------------------------------------------------------------
!F_OWN = 1                  ; the row has an owned flag (grey when off, B toggles it)
!F_VALUE = 2                ; the row has a number
!F_LEVEL = 4                ; printed as "Lv n"
!F_REBUILD = 8              ; a change recomputes the Boy's and the Dog's stats
!F_SHOW_MAX = 16            ; printed as "n/max"
PRESSES = PAD_B|PAD_Y|PAD_START|PAD_A|PAD_X|PAD_L|PAD_R ; acted on once a press (the directions repeat)
MONEY_MAX = 999999          ; our limit
MONEY_STEP = 100
HP_STEP = 10
PARTY_ROWS = 4              ; the Boy's level and HP, the Dog's
PARTY_DOG_ROW = 2           ; the Dog's first row
REPEAT_FIRST = 15           ; frames before a held direction repeats
REPEAT_EVERY = 5            ; ... and between repeats

; --- opening: replaces the field loop's `jsl per_frame_field_tick` ---
cheat_menu_hook:
    rep #$30
    lda.l WRAM+PAD_HELD                 ; the pad as read, not yet acknowledged by anyone
    and.w #PAD_L|PAD_R
    cmp.w #PAD_L|PAD_R
    bne cm_hook_released
    lda.l Rows.combo_held
    bne cm_hook_tick
    lda.w #1
    sta.l Rows.combo_held
    lda.l WRAM+SCREEN_BRIGHTNESS        ; open only on a fully lit screen
    and.w #$00FF
    cmp.w #BRIGHTNESS_FULL
    bne cm_hook_tick
    lda.l WRAM+RING_REQUESTS
    and.w #RING_BIT0
    bne cm_hook_tick
    jsl cheat_menu_screen
    bra cm_hook_tick
cm_hook_released:
    lda.w #$0000
    sta.l Rows.combo_held
cm_hook_tick:
    jml per_frame_field_tick            ; its rtl returns to the field loop

; The screen: the world paused, a full-screen menu entered, the loop, left again.
cheat_menu_screen:
    %push_db(DB_LOW_MIRROR)
    jsl cutscene_pause_activate
    lda.w #BOY
    sta.w RING_CALLER
    jsr.w screen_enter
    jsr.w cm_init
    jsr.w screen_fade_in
    jsr.w cm_loop
    stz.w ALCHEMY_BROWSING
    jsr.w screen_leave
    jsl cutscene_dialogue_activate
    rep #$30
    plb
    rtl

; ---- A full-screen menu, entered and left as the game's own option screens do (ring_option_alchemy;
; docs/disassembly/ui/full-screen-menus.md). Nothing of the field is kept: leaving rebuilds it. These three take no
; part of the cheat menu, so another full-screen patch can take them as they are. DB = DB_LOW_MIRROR, A/X/Y 16 bits.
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

; --- screen setup (forced blank) ---
cm_init:
    inc.w ALCHEMY_BROWSING              ; formula icons keep their colors with too few ingredients (else their
    lda.w #TEXT_COLORS_GREY&$FFFF       ; animation greys a palette slot another icon uses); then the text colors
    sta.b LONG_PTR
    lda.w #TEXT_COLORS_GREY>>16
    sta.b LONG_PTR+2
    stz.b DMA_TARGET                    ; from color 0
    ldx.w #4*2                          ; four colors
    jsl cgram_palette_dma_enqueue_or_immediate
    rep #$30
    stz.w Menu.i
cm_init_palette:
    ldx.w Menu.i
    lda.l cm_obj_palettes,x
    jsl sprite_tile_vram_dma_enqueue    ; A palette in bank $90, X slot·2
    rep #$30
    inc.w Menu.i
    inc.w Menu.i
    lda.w Menu.i
    cmp.w #STILL_SLOT*2
    bcc cm_init_palette
    jsl dialogue_window_arrow_cursor_draw       ; blank the frame layer's map
    rep #$30
    ldx.w #cm_list_layout-cm_title_layout
    ldy.w #LIST_WINDOW
    jsr.w cm_open_window
    lda.l LIST_MAP
    sta.w Rows.map_base
    ldx.w #$0000
    lda.w #WINDOW_MAP_EMPTY                        ; blank the window's rows again; the boxes and cm_write_map fill them
cm_init_map:
    sta.l WINDOW_MAP+(LIST_ROW*WINDOW_MAP_ROW),x
    inx
    inx
    cpx.w #LIST_H*WINDOW_MAP_ROW
    bcc cm_init_map
    ldx.w #$0000
    lda.w #ROW_BLANK
cm_init_slot:
    sta.w Rows.slot,x
    inc a
    inx
    inx
    cpx.w #!ROWS*2
    bcc cm_init_slot
    lda.w #!ROWS
    sta.w Rows.spare
    lda.w #LIST_BOX_X
    sta.b BOX_X
    lda.w #LIST_BOX_Y
    sta.b BOX_Y
    lda.w #LIST_BOX_W
    sta.b BOX_W
    lda.w #LIST_BOX_H
    sta.b BOX_H
    jsl window_box_frame_render
    rep #$30
    lda.w #DESC_BOX_X
    sta.b BOX_X
    lda.w #DESC_BOX_Y
    sta.b BOX_Y
    lda.w #DESC_BOX_W
    sta.b BOX_W
    lda.w #DESC_BOX_H
    sta.b BOX_H
    jsl window_box_frame_render
    jsl dialogue_window_vram_blit_fullscreen
    rep #$30
    ldx.w #$0000
    ldy.w #TITLE_WINDOW
    jsr.w cm_open_window
    ldx.w #cm_desc_layout-cm_title_layout
    ldy.w #DESC_WINDOW
    jsr.w cm_open_window
    stz.w Menu.i
cm_init_tab:
    lda.w Menu.i
    asl a
    tax
    lda.l cm_tab_items,x
    sta.w Menu.t0
    lda.w Menu.i
    clc
    adc.w #!ROWS
    jsr.w cm_record_init
    inc.w Menu.i
    lda.w Menu.i
    cmp.w #!PAGES
    bcc cm_init_tab
    lda.l Rows.saved_page
    cmp.w #!PAGES
    bcc cm_init_page
    lda.w #$0000
cm_init_page:
    sta.w Menu.page
    jsr.w cm_page_enter
    rts

; Y = a Window, X = the offset of its WindowLayout from cm_title_layout
cm_open_window:
    lda.l cm_title_layout+WindowLayout.left,x
    sta.w Window.left,y
    lda.l cm_title_layout+WindowLayout.top,x
    sta.w Window.top,y
    lda.l cm_title_layout+WindowLayout.row,x
    sta.w Window.row,y
    lda.l cm_title_layout+WindowLayout.column,x
    sta.w Window.column,y
    lda.l cm_title_layout+WindowLayout.pixels,x
    sta.w Window.pixels,y
    lda.l cm_title_layout+WindowLayout.vram,x
    sta.w Window.vram,y
    lda.l cm_title_layout+WindowLayout.width,x
    and.w #$00FF
    sta.w Window.width,y
    lda.l cm_title_layout+WindowLayout.height,x
    and.w #$00FF
    sta.w Window.height,y
    asl a
    asl a
    asl a
    sta.w Window.pixel_height,y
    lda.w #LETTER_SPACE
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

; --- the frame loop ---
cm_loop:
    stz.w Menu.pending
    lda.w #REPEAT_FIRST
    sta.w REPEAT_DELAY
    lda.w #REPEAT_EVERY
    sta.w REPEAT_RATE
    lda.w #$FFFF                        ; forget the buttons that opened the screen
    jsl joypad_acknowledge_or_clear_buttons
    rep #$30
cm_loop_frame:
    jsr.w cm_draw
    jsl oam_finalize_and_blank_unused
    jsl wait_for_vblank_with_engine_tick
    rep #$30
    lda.w PAD_UNUSED
    and.w #PRESSES
    ora.w Menu.pending
    stz.w Menu.pending
    ora.w #$0000                        ; flags of A
    sta.w Menu.keys
    beq cm_loop_directions
    jsl joypad_acknowledge_or_clear_buttons
    rep #$30
    lda.w Menu.keys
    bit.w #PAD_Y|PAD_START
    beq cm_loop_not_leave
    rts
cm_loop_not_leave:
    bit.w #PAD_L
    beq cm_loop_not_l
    lda.w Menu.page
    dec a
    bpl cm_loop_set_page
    lda.w #!PAGES-1
    bra cm_loop_set_page
cm_loop_not_l:
    bit.w #PAD_R
    beq cm_loop_not_r
    lda.w Menu.page
    inc a
    cmp.w #!PAGES
    bcc cm_loop_set_page
    lda.w #$0000
cm_loop_set_page:
    sta.w Menu.page
    jsr.w cm_sound_move
    jsr.w cm_page_enter
    jmp.w cm_loop_frame
cm_loop_not_r:
    bit.w #PAD_B|PAD_A
    beq cm_loop_not_b
    jsr.w cm_toggle
    jmp.w cm_loop_frame
cm_loop_not_b:
    bit.w #PAD_X
    beq cm_loop_directions
    jsr.w cm_all
    jmp.w cm_loop_frame
cm_loop_directions:
    lda.w PAD_UNUSED
    and.w #PAD_DPAD
    jsl joypad_button_typematic_repeat  ; every frame, also with nothing held
    rep #$30
    bit.w #PAD_UP
    beq cm_loop_not_up
    jsr.w cm_up
    jmp.w cm_loop_frame
cm_loop_not_up:
    bit.w #PAD_DOWN
    beq cm_loop_not_down
    jsr.w cm_down
    jmp.w cm_loop_frame
cm_loop_not_down:
    bit.w #PAD_LEFT
    beq cm_loop_not_left
    jsr.w cm_less
    jmp.w cm_loop_frame
cm_loop_not_left:
    bit.w #PAD_RIGHT
    beq cm_loop_not_right
    jsr.w cm_more
cm_loop_not_right:
    jmp.w cm_loop_frame

; Remember a press made while the screen is busy drawing, for the loop.
cm_poll:
    lda.w PAD_UNUSED
    and.w #PRESSES
    beq cm_poll_done
    tsb.w Menu.pending
    jsl joypad_acknowledge_or_clear_buttons
    rep #$30
cm_poll_done:
    rts

cm_sound_move:
    lda.w #SOUND_CURSOR
    jsl play_sound
    rep #$30
    rts
cm_sound_set:
    lda.w #SOUND_CONFIRM
    jsl play_sound
    rep #$30
    rts

; --- moving ---
cm_count:
    lda.w Menu.page
    asl a
    tax
    lda.l cm_t_count,x
    rts
cm_up:
    lda.w Menu.row
    dec a
    bpl cm_move
    jsr.w cm_count
    dec a
    bra cm_move
cm_down:
    jsr.w cm_count
    sta.w Menu.t0
    lda.w Menu.row
    inc a
    cmp.w Menu.t0
    bcc cm_move
    lda.w #$0000
cm_move:
    sta.w Menu.row
    jsr.w cm_sound_move
    lda.w Menu.row
    cmp.w Menu.top
    bcs cm_move_not_above
    inc a
    cmp.w Menu.top
    bne cm_move_jump_above
    dec.w Menu.top
    jsr.w cm_scroll_back
    bra cm_move_desc
cm_move_jump_above:
    lda.w Menu.row
    sta.w Menu.top
    jsr.w cm_list_rebuild
    bra cm_move_desc
cm_move_not_above:
    sec
    sbc.w #!ROWS-1
    bmi cm_move_desc
    cmp.w Menu.top
    beq cm_move_desc
    bcc cm_move_desc
    sta.w Menu.t0
    dec a
    cmp.w Menu.top
    bne cm_move_jump_below
    inc.w Menu.top
    jsr.w cm_scroll_on
    bra cm_move_desc
cm_move_jump_below:
    lda.w Menu.t0
    sta.w Menu.top
    jsr.w cm_list_rebuild
cm_move_desc:
    jsr.w cm_desc_redraw
    rts

; The list one row further (the rows move up): rotate the slots and the icons, then draw the last row.
cm_scroll_on:
    lda.w Rows.slot
    sta.w Menu.target_slot
    phb
    ldx.w #Rows.slot+2
    ldy.w #Rows.slot
    lda.w #SHIFT_WORDS-1                 ; every row but one moves
    mvn WRAM_BANK,WRAM_BANK
    ldx.w #ANIM_RECORDS+ANIM_RECORD_SIZE
    ldy.w #ANIM_RECORDS
    lda.w #SHIFT_RECORDS-1
    mvn WRAM_BANK,WRAM_BANK
    ldx.w #Menu.icon_type+2
    ldy.w #Menu.icon_type
    lda.w #SHIFT_WORDS-1
    mvn WRAM_BANK,WRAM_BANK
    ldx.w #Menu.icon_ptr+2
    ldy.w #Menu.icon_ptr
    lda.w #SHIFT_WORDS-1
    mvn WRAM_BANK,WRAM_BANK
    plb
    lda.w Menu.target_slot
    sta.w Rows.slot+SHIFT_WORDS          ; the last screen row's
    lda.w #!ROWS-1
    jsr.w cm_row_enter
    rts

; The list one row back (the rows move down): the same from the other end, then draw the first row.
cm_scroll_back:
    lda.w Rows.slot+SHIFT_WORDS
    sta.w Menu.target_slot
    phb
    ldx.w #Rows.slot+SHIFT_WORDS-1
    ldy.w #Rows.slot+SHIFT_WORDS+1
    lda.w #SHIFT_WORDS-1
    mvp WRAM_BANK,WRAM_BANK
    ldx.w #ANIM_RECORDS+SHIFT_RECORDS-1
    ldy.w #ANIM_RECORDS+SHIFT_RECORDS+ANIM_RECORD_SIZE-1
    lda.w #SHIFT_RECORDS-1
    mvp WRAM_BANK,WRAM_BANK
    ldx.w #Menu.icon_type+SHIFT_WORDS-1
    ldy.w #Menu.icon_type+SHIFT_WORDS+1
    lda.w #SHIFT_WORDS-1
    mvp WRAM_BANK,WRAM_BANK
    ldx.w #Menu.icon_ptr+SHIFT_WORDS-1
    ldy.w #Menu.icon_ptr+SHIFT_WORDS+1
    lda.w #SHIFT_WORDS-1
    mvp WRAM_BANK,WRAM_BANK
    plb
    lda.w Menu.target_slot
    sta.w Rows.slot
    lda.w #$0000
    jsr.w cm_row_enter
    rts

; A = a screen row that holds a new entry: start its icon, then print and show it.
cm_row_enter:
    pha
    jsr.w cm_row_icon
    pla
    jsr.w cm_put_row
    rts
; A = a screen row: start the icon of the entry it holds.
cm_row_icon:
    sta.w Menu.screen_row
    clc
    adc.w Menu.top
    sta.w Menu.entry
    lda.w Menu.screen_row
    asl a
    tax
    stz.w Menu.icon_type,x
    lda.w Menu.page
    asl a
    tax
    jsr.w (cm_t_icon,x)
    rep #$30
    rts

; --- changing ---
cm_load_selected:
    lda.w Menu.row
    sta.w Menu.entry
; falls through
cm_load:
    stz.w Menu.value
    stz.w Menu.value_hi
    stz.w Menu.min
    stz.w Menu.max
    stz.w Menu.max_hi
    stz.w Menu.own
    lda.w #1
    sta.w Menu.step
    lda.w Menu.page
    asl a
    tax
    jsr.w (cm_t_load,x)
    rep #$30
    rts
cm_store:
    lda.w Menu.page
    asl a
    tax
    jsr.w (cm_t_store,x)
    rep #$30
    jsr.w cm_flags
    and.w #!F_REBUILD
    beq cm_store_done
    jsr.w cm_rebuild
cm_store_done:
    rts
; The flags of row Menu.entry: the category's, but the bazooka (the weapons' last row) has no level.
cm_flags:
    lda.w Menu.page
    bne cm_flags_category
    lda.w Menu.entry
    cmp.w #BAZOOKA_ROW
    bne cm_flags_category_zero
    lda.w #!F_OWN|!F_REBUILD
    rts
cm_flags_category_zero:
    lda.w Menu.page
cm_flags_category:
    asl a
    tax
    lda.l cm_t_flags,x
    rts
cm_rebuild:
    phb
    jsl character_defense_and_buff_rebuild
    rep #$30
    jsl companion_stats_scaling_and_form_rebuild
    rep #$30
    plb
    rts

cm_toggle:
    jsr.w cm_load_selected
    jsr.w cm_flags
    and.w #!F_OWN
    beq cm_toggle_amount
    lda.w Menu.own
    eor.w #1
    sta.w Menu.own
    bra cm_changed
cm_toggle_amount:
    lda.w Menu.page
    cmp.w #PAGE_PARTY                   ; to the maximum only: a level does not fall back to 1
    beq cm_toggle_to_max
    lda.w Menu.value
    cmp.w Menu.max
    bne cm_toggle_to_max
    lda.w Menu.value_hi
    cmp.w Menu.max_hi
    bne cm_toggle_to_max
    lda.w Menu.min
    sta.w Menu.value
    stz.w Menu.value_hi
    bra cm_changed
cm_toggle_to_max:
    jsr.w cm_to_max
cm_changed:
    jsr.w cm_store
    jsr.w cm_sound_set
    jsr.w cm_after_change
    rts
cm_to_max:
    lda.w Menu.max
    sta.w Menu.value
    lda.w Menu.max_hi
    sta.w Menu.value_hi
    rts
; One row redrawn (the description stays: it does not depend on the value); the party page redraws all, as a level
; changes the HP rows too.
cm_after_change:
    lda.w Menu.page
    cmp.w #PAGE_PARTY
    bne cm_after_one
    jsr.w cm_list_refresh
    rts
cm_after_one:
    lda.w Menu.row
    sec
    sbc.w Menu.top
    jsr.w cm_put_row
    rts

cm_less:
    jsr.w cm_load_selected
    jsr.w cm_flags
    and.w #!F_VALUE
    bne cm_less_value
    lda.w Menu.own
    beq cm_nothing
    stz.w Menu.own
    bra cm_changed
cm_less_value:
    lda.w Menu.value
    sec
    sbc.w Menu.step
    sta.w Menu.t0
    lda.w Menu.value_hi
    sbc.w #$0000
    bcc cm_less_floor
    sta.w Menu.t1
    bne cm_less_take
    lda.w Menu.t0
    cmp.w Menu.min
    bcc cm_less_floor
cm_less_take:
    lda.w Menu.t0
    sta.w Menu.t2
    lda.w Menu.t1
    bra cm_less_set
cm_less_floor:
    lda.w Menu.min
    sta.w Menu.t2
    lda.w #$0000
cm_less_set:
    cmp.w Menu.value_hi
    bne cm_less_write
    ldx.w Menu.t2
    cpx.w Menu.value
    beq cm_nothing
cm_less_write:
    sta.w Menu.value_hi
    lda.w Menu.t2
    sta.w Menu.value
    jmp.w cm_changed
cm_nothing:
    rts

cm_more:
    jsr.w cm_load_selected
    jsr.w cm_flags
    and.w #!F_VALUE
    bne cm_more_value
    lda.w Menu.own
    bne cm_nothing
    inc.w Menu.own
    jmp.w cm_changed
cm_more_value:
    lda.w Menu.value
    cmp.w Menu.max
    bne cm_more_add
    lda.w Menu.value_hi
    cmp.w Menu.max_hi
    beq cm_nothing
cm_more_add:
    lda.w Menu.value
    clc
    adc.w Menu.step
    sta.w Menu.value
    lda.w Menu.value_hi
    adc.w #$0000
    sta.w Menu.value_hi
    cmp.w Menu.max_hi
    bcc cm_more_done
    bne cm_more_ceiling
    lda.w Menu.value
    cmp.w Menu.max
    bcc cm_more_done
cm_more_ceiling:
    jsr.w cm_to_max
cm_more_done:
    jmp.w cm_changed

cm_all:
    jsr.w cm_sound_set
    stz.w Menu.entry
cm_all_row:
    jsr.w cm_load
    lda.w #1
    sta.w Menu.own
    jsr.w cm_to_max
    jsr.w cm_store
    inc.w Menu.entry
    jsr.w cm_count
    sta.w Menu.t0
    lda.w Menu.entry
    cmp.w Menu.t0
    bcc cm_all_row
    jsr.w cm_list_refresh
    rts

; --- drawing the text ---
; A new category: first the title with an empty list and description, all in one vertical blank, then row by row.
cm_page_enter:
    lda.w Menu.page
    sta.l Rows.saved_page
    stz.w Menu.row
    stz.w Menu.top
    jsl wait_for_nmi
    rep #$30
    jsr.w cm_list_hide
    ldx.w #TITLE_PIXELS&$FFFF
    ldy.w #TITLE_BYTES/2
    jsr.w cm_zero
    lda.w #$0000
    sta.w TITLE_WINDOW+Window.x
    lda.w #TITLE_TOP
    sta.w TITLE_WINDOW+Window.y
    lda.w #SCRATCH_VRAM
    sta.w TITLE_WINDOW+Window.vram
    lda.w Menu.page
    asl a
    clc
    adc.w Menu.page
    tax
    lda.l cm_t_title,x
    sta.b TEXT_PTR
    lda.l cm_t_title+2,x
    and.w #$00FF
    sta.b TEXT_PTR+2
    ldy.w #TITLE_WINDOW
    jsl dialogue_format_and_append_line
    rep #$30
    ldx.w #DESC_PIXELS&$FFFF
    ldy.w #DESC_BYTES/2
    jsr.w cm_zero
    jsl wait_for_nmi
    rep #$30
    lda.w #TITLE_VRAM
    sta.w TITLE_WINDOW+Window.vram
    jsr.w cm_compose
    lda.w #TITLE_PIXELS&$FFFF
    sta.b LONG_PTR
    lda.w #TITLE_PIXELS>>16
    sta.b LONG_PTR+2
    lda.w #TITLE_VRAM
    sta.b DMA_TARGET
    ldx.w #TITLE_BYTES
    jsl vram_dma_upload_tile_block
    rep #$30
    jsr.w cm_desc_upload
    lda.w Menu.page
    asl a
    tax
    lda.l cm_t_palette7,x               ; the sprite palette this category's still icons need
    beq cm_page_shown
    ldx.w #STILL_SLOT*2
    jsl sprite_tile_vram_dma_enqueue
    rep #$30
cm_page_shown:
    jsr.w cm_present
    jsr.w cm_list_reveal
    jsr.w cm_desc_redraw
    rts

; Blank every row and take the icons away (shown by the next cm_present).
cm_list_hide:
    ldx.w #$0000
cm_list_hide_row:
    stz.w Menu.icon_type,x
    lda.w Rows.slot,x
    ora.w #ROW_BLANK
    sta.w Rows.slot,x
    inx
    inx
    cpx.w #!ROWS*2
    bcc cm_list_hide_row
    rts
; The list from another place: empty it, then row by row.
cm_list_rebuild:
    jsl wait_for_nmi
    rep #$30
    jsr.w cm_list_hide
    jsr.w cm_compose
    jsr.w cm_present
; falls through
; Print every row out of sight, then show them all in one frame.
cm_list_reveal:
    stz.w Menu.line
cm_list_reveal_row:
    lda.w Menu.line
    clc
    adc.w Menu.top
    sta.w Menu.t0
    jsr.w cm_count
    cmp.w Menu.t0
    beq cm_list_reveal_done
    bcc cm_list_reveal_done
    lda.w Menu.line
    jsr.w cm_row_icon
    lda.w Menu.line
    jsr.w cm_print_row
    inc.w Menu.line
    lda.w Menu.line
    cmp.w #!ROWS
    bcc cm_list_reveal_row
cm_list_reveal_done:
    jsl wait_for_nmi
    rep #$30
    jsr.w cm_compose
    jsr.w cm_present
    rts
; The same rows with new values: each is replaced as a whole.
cm_list_refresh:
    stz.w Menu.line
cm_list_refresh_row:
    lda.w Menu.line
    clc
    adc.w Menu.top
    sta.w Menu.t0
    jsr.w cm_count
    cmp.w Menu.t0
    beq cm_list_refresh_done
    bcc cm_list_refresh_done
    lda.w Menu.line
    jsr.w cm_put_row
    inc.w Menu.line
    lda.w Menu.line
    cmp.w #!ROWS
    bcc cm_list_refresh_row
cm_list_refresh_done:
    rts

; A = a screen row: replace it on screen by its entry, as a whole.
cm_put_row:
    jsr.w cm_print_row
    jsr.w cm_compose
    jsr.w cm_present
    rts
; A = a screen row: print its entry into the spare slot, which the next cm_present shows there.
cm_print_row:
    sta.w Menu.screen_row
    clc
    adc.w Menu.top
    sta.w Menu.entry
    lda.w Rows.spare
    sta.w Menu.target_slot
    stz.w Menu.column
cm_put_row_clear:
    jsr.w cm_tile_offset
    clc
    adc.w #LIST_PIXELS&$FFFF
    tax
    ldy.w #SLOT_BYTES/2
    jsr.w cm_zero
    inc.w Menu.column
    lda.w Menu.column
    cmp.w #LIST_W
    bcc cm_put_row_clear
    jsr.w cm_row_print
    jsl wait_for_nmi                    ; the printer's own uploads reach the hidden slot
    rep #$30
    stz.w Menu.column
cm_put_row_upload:
    jsr.w cm_tile_offset
    pha
    clc
    adc.w #LIST_PIXELS&$FFFF
    sta.b LONG_PTR
    lda.w #LIST_PIXELS>>16
    sta.b LONG_PTR+2
    pla
    lsr a                               ; VRAM words
    clc
    adc.w #LIST_VRAM
    sta.b DMA_TARGET
    ldx.w #SLOT_BYTES
    jsl vram_dma_upload_tile_block
    rep #$30
    inc.w Menu.column
    lda.w Menu.column
    cmp.w #LIST_W
    bcc cm_put_row_upload
    lda.w Menu.screen_row
    asl a
    tax
    lda.w Rows.slot,x
    and.w #ROW_BLANK-1
    sta.w Rows.spare
    lda.w Menu.target_slot
    and.w #ROW_BLANK-1
    sta.w Rows.slot,x
    jsr.w cm_poll
    rts
; A = the offset of slot Menu.target_slot in column Menu.column of the list window's buffer: 256 bytes a column, 32 a slot
cm_tile_offset:
    lda.w Menu.target_slot
    and.w #SLOT_MASK
    asl a
    asl a
    asl a
    asl a
    asl a
    sta.w Menu.t1
    lda.w Menu.column
    xba
    ora.w Menu.t1
    rts
; X = address in bank $7F, Y = words: zero them
cm_zero:
    lda.w #$0000
cm_zero_word:
    sta.l WRAM_7F,x
    inx
    inx
    dey
    bne cm_zero_word
    rts

; One frame's picture: build the sprites, then (after the caller queued its uploads) the map, and wait for the blank.
cm_compose:
    jsr.w cm_draw
    jsl oam_finalize_and_blank_unused
    rep #$30
    rts
cm_present:
    jsr.w cm_write_map
    lda.w #(WINDOW_MAP+(LIST_ROW*WINDOW_MAP_ROW))&$FFFF ; the list's map rows
    sta.b LONG_PTR
    lda.w #WINDOW_MAP>>16
    sta.b LONG_PTR+2
    lda.w #WINDOW_MAP_VRAM+(LIST_ROW*32)
    sta.b DMA_TARGET
    ldx.w #(!ROWS*2)*WINDOW_MAP_ROW
    jsl vram_dma_upload_tile_block
    rep #$30
    jsl wait_for_vblank_with_engine_tick
    rep #$30
    jsr.w cm_poll
    rts
; The shadow map's list rows from Rows.slot: tiles run down each column, 16 a column, two a slot.
cm_write_map:
    stz.w Menu.t5                        ; screen row
cm_map_row:
    lda.w Menu.t5
    asl a
    tax
    lda.w Rows.slot,x
    bmi cm_map_blank
    asl a
    clc
    adc.w Rows.map_base
    sta.w Menu.t4
    bra cm_map_place
cm_map_blank:
    stz.w Menu.t4
cm_map_place:
    lda.w Menu.t5
    xba
    lsr a                               ; two map rows a screen row: 128 bytes
    tax
    ldy.w #LIST_W
cm_map_column:
    lda.w Menu.t4
    beq cm_map_empty
    sta.l LIST_MAP,x
    inc a
    sta.l LIST_MAP+WINDOW_MAP_ROW,x
    clc
    adc.w #LIST_H-1                     ; the next column's tile
    sta.w Menu.t4
    bra cm_map_next
cm_map_empty:
    lda.w #WINDOW_MAP_EMPTY
    sta.l LIST_MAP,x
    sta.l LIST_MAP+WINDOW_MAP_ROW,x
cm_map_next:
    inx
    inx
    dey
    bne cm_map_column
    inc.w Menu.t5
    lda.w Menu.t5
    cmp.w #!ROWS
    bcc cm_map_row
    rts

; Row Menu.entry into slot Menu.target_slot: name, then its value; grey when it is off or none.
cm_row_print:
    jsr.w cm_load
    lda.w #WINDOW_GREY
    trb.w LIST_WINDOW+Window.flags
    jsr.w cm_flags
    sta.w Menu.t4
    and.w #!F_OWN
    beq cm_row_grey_by_value
    lda.w Menu.own
    beq cm_row_grey
    bra cm_row_name
cm_row_grey_by_value:
    lda.w Menu.value
    ora.w Menu.value_hi
    bne cm_row_name
cm_row_grey:
    lda.w #WINDOW_GREY
    tsb.w LIST_WINDOW+Window.flags
cm_row_name:
    lda.w Menu.target_slot
    and.w #SLOT_MASK
    asl a
    asl a
    asl a
    asl a
    sta.w LIST_WINDOW+Window.y
    lda.w #NAME_X
    sta.w LIST_WINDOW+Window.x
    lda.w Menu.page
    asl a
    tax
    jsr.w (cm_t_name,x)
    rep #$30
    jsr.w cm_list_string
    lda.w #VALUE_X
    sta.w LIST_WINDOW+Window.x
    lda.w Menu.t4
    and.w #!F_VALUE
    bne cm_row_number
    lda.w #cm_s_on
    ldx.w Menu.own
    bne cm_row_switch
    lda.w #cm_s_off
cm_row_switch:
    jsr.w cm_list_own_string
    bra cm_row_done
cm_row_number:
    lda.w Menu.t4
    and.w #!F_LEVEL
    beq cm_row_plain
    lda.w #cm_s_lv
    jsr.w cm_list_own_string
cm_row_plain:
    lda.w Menu.value
    sta.b NUMBER
    lda.w Menu.value_hi
    sta.b NUMBER+2
    ldy.w #LIST_WINDOW
    jsr.w cm_print_number
    lda.w Menu.t4
    and.w #!F_SHOW_MAX
    beq cm_row_done
    lda.w #cm_s_slash
    jsr.w cm_list_own_string
    lda.w Menu.max
    sta.b NUMBER
    lda.w Menu.max_hi
    sta.b NUMBER+2
    ldy.w #LIST_WINDOW
    jsr.w cm_print_number
cm_row_done:
    lda.w #WINDOW_GREY
    trb.w LIST_WINDOW+Window.flags
    rts

; TEXT_PTR = a string
cm_list_string:
    ldy.w #LIST_WINDOW
    jsl dialogue_format_and_append_line
    rep #$30
    rts
; A = a string of this file
cm_list_own_string:
    sta.b TEXT_PTR
    lda.w #!CM_BANK
    sta.b TEXT_PTR+2
    bra cm_list_string
cm_desc_own_string:
    sta.b TEXT_PTR
    lda.w #!CM_BANK
    sta.b TEXT_PTR+2
cm_desc_string:
    ldy.w #DESC_WINDOW
    jsl dialogue_format_and_append_line
    rep #$30
    rts
; A = text offset in bank $C4
cm_desc_text:
    sta.b TEXT_PTR
    lda.w #TEXTS>>16
    sta.b TEXT_PTR+2
    bra cm_desc_string

; NUMBER = a 32-bit number, Y = a Window
cm_print_number:
    phy
    phb
    lda.w #NUMBER_TEXT
    sta.b TEXT_PTR
    lda.w #WRAM>>16
    sta.b TEXT_PTR+2
    jsl format_32bit_integer_to_decimal_ascii
    rep #$30
    plb
    ply
    jsl dialogue_format_and_append_line
    rep #$30
    rts

; The selected row's description, printed out of sight and shown whole.
cm_desc_redraw:
    ldx.w #DESC_PIXELS&$FFFF
    ldy.w #DESC_BYTES/2
    jsr.w cm_zero
    stz.w DESC_WINDOW+Window.x
    lda.w #DESC_TOP
    sta.w DESC_WINDOW+Window.y
    lda.w #SCRATCH_VRAM
    sta.w DESC_WINDOW+Window.vram
    lda.w Menu.row
    sta.w Menu.entry
    lda.w Menu.page
    asl a
    tax
    jsr.w (cm_t_desc,x)
    rep #$30
    jsl wait_for_nmi
    rep #$30
    lda.w #DESC_VRAM
    sta.w DESC_WINDOW+Window.vram
    jsr.w cm_desc_upload
    rts
cm_desc_upload:
    lda.w #DESC_PIXELS&$FFFF
    sta.b LONG_PTR
    lda.w #DESC_PIXELS>>16
    sta.b LONG_PTR+2
    lda.w #DESC_VRAM
    sta.b DMA_TARGET
    ldx.w #DESC_BYTES
    jsl vram_dma_upload_tile_block
    rep #$30
    rts

; --- sprites, every frame ---
; LONG_PTR = a sprite record's address, A = its bank, X = x, Y = y, SPRITE_ATTR set by the caller
cm_sprite:
    sta.b LONG_PTR+2
    stx.b SPRITE_X
    sty.b SPRITE_Y
    jsl direct_sprite_draw_oam
    rep #$30
    rts

cm_draw:
    lda.w #ATTR_CURSOR
    sta.b SPRITE_ATTR
    lda.w #SPRITE_CURSOR&$FFFF
    sta.b LONG_PTR
    lda.w Menu.row
    sec
    sbc.w Menu.top
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w #LIST_Y
    tay
    ldx.w #CURSOR_X
    lda.w #SPRITE_CURSOR>>16
    jsr.w cm_sprite
    lda.w #ATTR_BUTTONS                ; the button hints
    sta.b SPRITE_ATTR
    lda.w #cm_hint_set
    sta.b LONG_PTR
    ldx.w #HINT_SET_X
    ldy.w #HINT_Y
    lda.w #!CM_BANK
    jsr.w cm_sprite
    lda.w #ATTR_BUTTONS
    sta.b SPRITE_ATTR
    lda.w #cm_hint_all
    sta.b LONG_PTR
    ldx.w #HINT_ALL_X
    ldy.w #HINT_Y
    lda.w #!CM_BANK
    jsr.w cm_sprite
    lda.w #ATTR_BUTTONS
    sta.b SPRITE_ATTR
    lda.w #SPRITE_Y_EXIT&$FFFF
    sta.b LONG_PTR
    ldx.w #HINT_EXIT_X
    ldy.w #HINT_Y
    lda.w #SPRITE_Y_EXIT>>16
    jsr.w cm_sprite
    lda.w #ATTR_BUTTONS
    sta.b SPRITE_ATTR
    lda.w #cm_pill_l
    sta.b LONG_PTR
    ldx.w #PILL_L_X
    ldy.w #PILL_Y
    lda.w #!CM_BANK
    jsr.w cm_sprite
    lda.w #ATTR_BUTTONS
    sta.b SPRITE_ATTR
    lda.w #cm_pill_r
    sta.b LONG_PTR
    ldx.w #PILL_R_X
    ldy.w #PILL_Y
    lda.w #!CM_BANK
    jsr.w cm_sprite
    lda.w #ATTR_CURSOR                 ; the marker under the open category
    sta.b SPRITE_ATTR
    lda.w #SPRITE_ARROW_UP&$FFFF
    sta.b LONG_PTR
    lda.w Menu.page
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w Menu.page                      ; 17 pixels a category
    clc
    adc.w #MARKER_X
    tax
    ldy.w #MARKER_Y
    lda.w #SPRITE_ARROW_UP>>16
    jsr.w cm_sprite
    lda.w Menu.top
    beq cm_draw_no_up
    lda.w #ATTR_CURSOR
    sta.b SPRITE_ATTR
    lda.w #SPRITE_ARROW_UP&$FFFF
    sta.b LONG_PTR
    ldx.w #ARROW_X
    ldy.w #ARROW_UP_Y
    lda.w #SPRITE_ARROW_UP>>16
    jsr.w cm_sprite
cm_draw_no_up:
    jsr.w cm_count
    sec
    sbc.w Menu.top
    cmp.w #!ROWS+1
    bcc cm_draw_no_down
    lda.w #ATTR_CURSOR
    sta.b SPRITE_ATTR
    lda.w #SPRITE_ARROW_DOWN&$FFFF
    sta.b LONG_PTR
    ldx.w #ARROW_X
    ldy.w #ARROW_DOWN_Y
    lda.w #SPRITE_ARROW_DOWN>>16
    jsr.w cm_sprite
cm_draw_no_down:
    stz.w Menu.i
cm_draw_tab:
    lda.w Menu.i
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w Menu.i
    clc
    adc.w #TAB_X
    sta.w Menu.t1
    lda.w #TAB_Y
    sta.w Menu.t2
    lda.w Menu.i
    cmp.w Menu.page
    bne cm_draw_tab_still
    lda.l WRAM+FRAME_COUNTER            ; the open category's icon hops
    and.w #HOP_FRAMES
    beq cm_draw_tab_still
    lda.w #TAB_Y-HOP
    sta.w Menu.t2
cm_draw_tab_still:
    lda.w Menu.i
    asl a
    tax
    lda.w Menu.t1
    clc
    adc.l cm_tab_dx,x
    sta.w Menu.t1
    lda.w Menu.t2
    clc
    adc.l cm_tab_dy,x
    sta.w Menu.t2
    lda.w Menu.i
    clc
    adc.w #!ROWS
    jsr.w cm_record_draw
    inc.w Menu.i
    lda.w Menu.i
    cmp.w #!PAGES
    bcc cm_draw_tab
    stz.w Menu.i
cm_draw_icon:
    lda.w Menu.i
    asl a
    tax
    lda.w Menu.icon_type,x
    beq cm_draw_icon_next
    cmp.w #ICON_RING
    bne cm_draw_still
    lda.w #ICON_X
    sta.w Menu.t1
    lda.w Menu.i
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w #ICON_Y
    sta.w Menu.t2
    lda.w Menu.page
    asl a
    tax
    lda.w Menu.t1
    clc
    adc.l cm_t_icon_dx,x
    sta.w Menu.t1
    lda.w Menu.t2
    clc
    adc.l cm_t_icon_dy,x
    sta.w Menu.t2
    lda.w Menu.i
    jsr.w cm_record_draw
    bra cm_draw_icon_next
cm_draw_still:
    lda.w Menu.icon_ptr,x
    sta.b LONG_PTR
    lda.w #ATTR_STILL
    sta.b SPRITE_ATTR
    lda.w Menu.i
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w #ICON_Y
    sta.w Menu.t2
    lda.w Menu.page
    cmp.w #PAGE_MONEY                   ; the currency pictures sit differently in their boxes
    bne cm_draw_still_placed
    lda.w Menu.i
    asl a
    tax
    lda.w Menu.t2
    clc
    adc.l cm_money_dy,x
    sta.w Menu.t2
    lda.w Menu.icon_ptr,x
    sta.b LONG_PTR
cm_draw_still_placed:
    ldy.w Menu.t2
    ldx.w #ICON_X
    lda.w #SPRITES>>16
    jsr.w cm_sprite
cm_draw_icon_next:
    inc.w Menu.i
    lda.w Menu.i
    cmp.w #!ROWS
    bcs cm_draw_icons_done
    jmp.w cm_draw_icon
cm_draw_icons_done:
    rts

; A = record number, Menu.t0 = ring item id: start its icon animation and give it its palette's attributes.
cm_record_init:
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w #ANIM_RECORDS
    sta.w Menu.t3
    ldx.w Menu.t0
    lda.l RING_ITEM_POINTERS,x
    tax
    lda.l RingItem.palette,x
    sta.w Menu.t5
    lda.l RingItem.icon,x
    sta.w Menu.t6
    ldx.w #(STILL_SLOT-1)*2
cm_record_palette:
    lda.l cm_obj_palettes,x
    cmp.w Menu.t5
    beq cm_record_found
    dex
    dex
    bpl cm_record_palette
    ldx.w #STILL_SLOT*2
cm_record_found:
    txa
    sta.w Menu.t5                        ; slot·2: the record's palette bits (an OAM attribute)
    ldx.w Menu.t6
    ldy.w Menu.t3
    jsl anim_vm_tick
    rep #$30
    ldy.w Menu.t3
    lda.w Menu.t5
    sta.w AnimRecord.attributes,y
    rts

; A = record number, Menu.t1 = x, Menu.t2 = y
cm_record_draw:
    asl a
    asl a
    asl a
    asl a
    clc
    adc.w #ANIM_RECORDS
    sta.w Menu.t3
    tay
    lda.w Menu.t1
    sta.b SPRITE_X
    lda.w Menu.t2
    sta.b SPRITE_Y
    lda.w #ATTR_RECORD
    sta.b SPRITE_ATTR
    jsl entity_anim_frame_advance_step
    rep #$30
    jsl anim_record_draw_sprite_to_oam
    rep #$30
    rts

; --- helpers of the category handlers ---
; A = ring item id: row Menu.screen_row shows it.
cm_icon_ring:
    sta.w Menu.t0
    lda.w Menu.screen_row
    asl a
    tax
    lda.w #ICON_RING
    sta.w Menu.icon_type,x
    lda.w Menu.screen_row
    jsr.w cm_record_init
    rts
; A = a still sprite record's address in bank SPRITES
cm_icon_still:
    sta.w Menu.t0
    lda.w Menu.screen_row
    asl a
    tax
    lda.w #ICON_STILL
    sta.w Menu.icon_type,x
    lda.w Menu.t0
    sta.w Menu.icon_ptr,x
    rts
; A = ring item id → TEXT_PTR = its name
cm_ring_name:
    tax
    lda.l RING_ITEM_POINTERS,x
    tax
    lda.l RingItem.name,x
    sta.b TEXT_PTR
    lda.w #TEXTS>>16
    sta.b TEXT_PTR+2
    rts
; The owned flag at Menu.flag_word / Menu.flag_bit → Menu.own
cm_flag_load:
    ldx.w Menu.flag_word
    lda.l WRAM,x
    and.w Menu.flag_bit
    beq cm_flag_off
    lda.w #1
    sta.w Menu.own
cm_flag_off:
    rts
cm_flag_store:
    ldx.w Menu.flag_word
    lda.w Menu.own
    beq cm_flag_clear
    lda.l WRAM,x
    ora.w Menu.flag_bit
    sta.l WRAM,x
    rts
cm_flag_clear:
    lda.w Menu.flag_bit
    eor.w #$FFFF
    and.l WRAM,x
    sta.l WRAM,x
    rts
; ===================== weapons: row k is weapon k + 1, counted by 2 in X (WEAPON_BAZOOKA the last) =====
cm_weapon_x:
    lda.w Menu.entry
    inc a
    asl a
    tax
    rts
cm_weapon_load:
    jsr.w cm_weapon_x
    lda.l WEAPON_FLAG_WORDS,x
    sta.w Menu.flag_word
    lda.l WEAPON_FLAG_BITS,x
    sta.w Menu.flag_bit
    lda.l WRAM+WEAPON_LEVELS,x          ; level in the high byte, progress in the low one
    xba
    and.w #$00FF
    sta.w Menu.value
    cpx.w #WEAPON_BAZOOKA               ; the bazooka gains no level
    bne cm_weapon_levels
    sta.w Menu.min
    sta.w Menu.max
    bra cm_weapon_flag
cm_weapon_levels:
    lda.w #1
    sta.w Menu.min
    lda.w #WEAPON_TOP_LEVEL
    sta.w Menu.max
cm_weapon_flag:
    jsr.w cm_flag_load
    rts
cm_weapon_store:
    jsr.w cm_flag_store
    jsr.w cm_weapon_x
    lda.w Menu.own
    bne cm_weapon_level
    txa
    cmp.l WRAM+WEAPON
    bne cm_weapon_level
    ; the held one goes: hold another (weapon 0, the fist, is no record: loading it crashes the game)
    ldx.w #WEAPON_BAZOOKA
cm_weapon_other:
    phx
    lda.l WEAPON_FLAG_BITS,x
    sta.w Menu.t0
    lda.l WEAPON_FLAG_WORDS,x
    tax
    lda.l WRAM,x
    plx
    and.w Menu.t0
    bne cm_weapon_equip
    dex
    dex
    bne cm_weapon_other
    lda.w #1                            ; the last weapon stays
    sta.w Menu.own
    jsr.w cm_flag_store
    bra cm_weapon_level
cm_weapon_equip:
    txa
    sta.l WRAM+WEAPON
    sep #$20
    sta.l WRAM+WEAPON_HELD
    lda.l WEAPON_KINDS,x
    sta.l WRAM+WEAPON_HELD_KIND
    rep #$20
    jsr.w cm_weapon_reload
cm_weapon_level:
    jsr.w cm_weapon_x
    cpx.w #WEAPON_BAZOOKA
    beq cm_weapon_stored
    lda.l WRAM+WEAPON_LEVELS,x
    xba
    and.w #$00FF
    cmp.w Menu.value
    beq cm_weapon_stored
    lda.w Menu.value
    xba
    sta.l WRAM+WEAPON_LEVELS,x
    txa
    cmp.l WRAM+WEAPON
    bne cm_weapon_stored
    jsr.w cm_weapon_reload
cm_weapon_stored:
    rts
; The field reloads the Boy's weapon when the one it has loaded does not match.
cm_weapon_reload:
    lda.w #NO_WEAPON
    sta.l WRAM+WEAPON_LOADED
    rts
cm_weapon_item:
    lda.w Menu.entry
    cmp.w #BAZOOKA_ROW
    bcs cm_weapon_item_bazooka
    asl a
    clc
    adc.w #RING_ITEM_WEAPONS
    rts
cm_weapon_item_bazooka:
    lda.w #RING_ITEM_BAZOOKA
    rts
cm_weapon_name:
    jsr.w cm_weapon_item
    jsr.w cm_ring_name
    rts
cm_weapon_icon:
    jsr.w cm_weapon_item
    jsr.w cm_icon_ring
    rts
cm_weapon_text:
    lda.w Menu.entry
    cmp.w #BAZOOKA_ROW
    bcs cm_weapon_text_help
    jsr.w cm_weapon_x
    lda.l WEAPON_TEXTS,x
    jsr.w cm_desc_text
    rts
cm_weapon_text_help:
    jmp.w cm_help_owned

; ===================== bazooka ammunition =====================
cm_ammo_load:
    ldx.w Menu.entry
    lda.l WRAM+AMMO,x
    and.w #$00FF
    sta.w Menu.value
    lda.w #MOST_STOCKED
    sta.w Menu.max
    rts
cm_ammo_store:
    ldx.w Menu.entry
    sep #$20
    lda.w Menu.value
    sta.l WRAM+AMMO,x
    rep #$20
    lda.l WRAM+WEAPON
    cmp.w #WEAPON_BAZOOKA
    bne cm_ammo_stored
    jsr.w cm_weapon_reload
cm_ammo_stored:
    rts
cm_ammo_item:
    lda.w Menu.entry
    asl a
    clc
    adc.w #RING_ITEM_AMMO
    rts
cm_ammo_name:
    jsr.w cm_ammo_item
    jsr.w cm_ring_name
    rts
cm_ammo_icon:
    jsr.w cm_ammo_item
    jsr.w cm_icon_ring
    rts

; ===================== alchemy: known flag and level =====================
cm_formula_x:
    lda.w Menu.entry
    asl a
    tax
    rts
cm_formula_load:
    jsr.w cm_formula_x
    lda.l FORMULA_FLAG_WORDS,x
    sta.w Menu.flag_word
    lda.l FORMULA_FLAG_BITS,x
    sta.w Menu.flag_bit
    lda.l WRAM+FORMULA_LEVELS,x
    sta.w Menu.value
    lda.w #FORMULA_TOP_LEVEL
    sta.w Menu.max
    jsr.w cm_flag_load
    rts
cm_formula_store:
    jsr.w cm_flag_store
    lda.w Menu.own
    bne cm_formula_level
    jsr.w cm_formula_x                  ; forgotten: take it out of the selected nine
    phb
    jsl alchemy_inventory_find_ingredient_slot
    bcs cm_formula_not_selected
    jsl alchemy_inventory_shift_slots_down
cm_formula_not_selected:
    rep #$30
    plb
cm_formula_level:
    jsr.w cm_formula_x
    lda.l WRAM+FORMULA_LEVELS,x
    cmp.w Menu.value
    beq cm_formula_stored
    lda.w Menu.value
    sta.l WRAM+FORMULA_LEVELS,x
    lda.w #$0000
    sta.l WRAM+FORMULA_PROGRESS,x
cm_formula_stored:
    rts
cm_formula_item:
    jsr.w cm_formula_x
    lda.l FORMULA_RING_ITEMS,x
    rts
cm_formula_name:
    jsr.w cm_formula_item
    jsr.w cm_ring_name
    rts
cm_formula_icon:
    jsr.w cm_formula_item
    jsr.w cm_icon_ring
    rts
cm_formula_text:
    jsr.w cm_formula_x
    lda.l FORMULA_TEXTS,x
    jsr.w cm_desc_text
    rts

; ===================== ingredients =====================
; Row k is ingredient 21 - k: the game numbers them backwards through the alphabet, Wax first.
cm_ingredient_x:
    lda.w #INGREDIENT_COUNT-1
    sec
    sbc.w Menu.entry
    tax
    rts
cm_ingredient_load:
    jsr.w cm_ingredient_x
    lda.l WRAM+INGREDIENTS,x
    and.w #$00FF
    sta.w Menu.value
    lda.w #MOST_STOCKED
    sta.w Menu.max
    rts
cm_ingredient_store:
    jsr.w cm_ingredient_x
    sep #$20
    lda.w Menu.value
    sta.l WRAM+INGREDIENTS,x
    rep #$20
    rts
; The ring items of the ingredients are not in id order: find the one whose index is the ingredient.
cm_ingredient_item:
    jsr.w cm_ingredient_x
    stx.w Menu.t0
    ldy.w #RING_ITEM_INGREDIENTS
cm_ingredient_search:
    tyx
    lda.l RING_ITEM_POINTERS,x
    tax
    lda.l RingItem.index,x
    cmp.w Menu.t0
    beq cm_ingredient_found
    iny
    iny
    cpy.w #RING_ITEM_INGREDIENTS_LAST    ; not found before it: the last
    bcc cm_ingredient_search
cm_ingredient_found:
    tya
    rts
cm_ingredient_name:
    jsr.w cm_ingredient_item
    jsr.w cm_ring_name
    rts
cm_ingredient_icon:
    jsr.w cm_ingredient_item
    jsr.w cm_icon_ring
    rts

; ===================== consumables =====================
cm_consumable_load:
    ldx.w Menu.entry
    lda.l WRAM+CONSUMABLES,x
    and.w #$00FF
    sta.w Menu.value
    lda.w #MOST_CARRIED
    sta.w Menu.max
    cpx.w #CALL_BEADS                   ; Call Beads have a capacity of their own
    bne cm_consumable_loaded
    lda.l WRAM+CALL_BEADS_CAPACITY
    and.w #$00FF
    bne cm_consumable_capacity
    lda.w #MOST_STOCKED
cm_consumable_capacity:
    sta.w Menu.max
cm_consumable_loaded:
    rts
; A Call Bead capacity of 0 (the scripts set 99) becomes 99: a count above the capacity would not do.
cm_consumable_store:
    ldx.w Menu.entry
    sep #$20
    lda.w Menu.value
    sta.l WRAM+CONSUMABLES,x
    cpx.w #CALL_BEADS
    bne cm_consumable_stored
    lda.w Menu.max
    sta.l WRAM+CALL_BEADS_CAPACITY
cm_consumable_stored:
    rep #$20
    rts
cm_consumable_item:
    lda.w Menu.entry
    asl a
    clc
    adc.w #RING_ITEM_CONSUMABLES
    rts
cm_consumable_name:
    jsr.w cm_consumable_item
    jsr.w cm_ring_name
    rts
cm_consumable_icon:
    jsr.w cm_consumable_item
    jsr.w cm_icon_ring
    rts

; ===================== armour =====================
cm_armor_load:
    ldx.w Menu.entry
    lda.l WRAM+ARMOR,x
    and.w #$00FF
    sta.w Menu.value
    lda.w #MOST_CARRIED
    sta.w Menu.max
    rts
cm_armor_store:
    ldx.w Menu.entry
    sep #$20
    lda.w Menu.value
    sta.l WRAM+ARMOR,x
    rep #$20
    lda.w Menu.value
    bne cm_armor_stored
    lda.w Menu.entry                         ; none left: take it off
    asl a
    tax
    lda.l ARMOR_RECORDS,x
    cmp.l WRAM+WORN_COLLAR
    bne cm_armor_not_collar
    lda.w #$0000
    sta.l WRAM+WORN_COLLAR
    rts
cm_armor_not_collar:
    cmp.l WRAM+WORN_CHEST
    bne cm_armor_not_chest
    lda.w #$0000
    sta.l WRAM+WORN_CHEST
    rts
cm_armor_not_chest:
    cmp.l WRAM+WORN_HELM
    bne cm_armor_not_helm
    lda.w #$0000
    sta.l WRAM+WORN_HELM
    rts
cm_armor_not_helm:
    cmp.l WRAM+WORN_GLOVE
    bne cm_armor_stored
    lda.w #$0000
    sta.l WRAM+WORN_GLOVE
cm_armor_stored:
    rts
cm_armor_item:
    lda.w Menu.entry
    asl a
    clc
    adc.w #RING_ITEM_ARMOR
    rts
cm_armor_name:
    jsr.w cm_armor_item
    jsr.w cm_ring_name
    rts
cm_armor_icon:
    jsr.w cm_armor_item
    jsr.w cm_icon_ring
    rts
cm_armor_text:
    lda.w #cm_s_defence
    jsr.w cm_desc_own_string
    lda.w Menu.entry
    asl a
    tax
    lda.l ARMOR_RECORDS,x
    tax
    lda.l ArmorRecord.defence,x
    sta.b NUMBER
    stz.b NUMBER+2
    ldy.w #DESC_WINDOW
    jsr.w cm_print_number
    rts

; ===================== charms and key items =====================
cm_charm_load:
    lda.w Menu.entry
    asl a
    tax
    lda.l CHARM_FLAG_WORDS,x
    sta.w Menu.flag_word
    lda.l CHARM_FLAG_BITS,x
    sta.w Menu.flag_bit
    jsr.w cm_flag_load
    rts
cm_charm_store:
    jsr.w cm_flag_store
    rts
cm_charm_name:
    lda.w Menu.entry
    asl a
    tax
    lda.l CHARM_NAMES,x
    sta.b TEXT_PTR
    lda.w #TEXTS>>16
    sta.b TEXT_PTR+2
    rts
cm_charm_picture:
    lda.w Menu.entry
    asl a
    clc
    adc.w Menu.entry
    tax
    lda.l CHARM_PICTURES,x
    jsr.w cm_icon_still
    rts
cm_charm_text:
    lda.w Menu.entry
    asl a
    tax
    lda.l CHARM_TEXTS,x
    jsr.w cm_desc_text
    rts

; ===================== trade goods =====================
cm_trade_load:
    lda.w Menu.entry
    asl a
    tax
    lda.l WRAM+TRADE_GOODS,x
    sta.w Menu.value
    lda.w #MOST_STOCKED
    sta.w Menu.max
    rts
cm_trade_store:
    lda.w Menu.entry
    asl a
    tax
    lda.w Menu.value
    sta.l WRAM+TRADE_GOODS,x
    rts
cm_trade_name:
    lda.w Menu.entry
    asl a
    tax
    lda.l TRADE_NAMES,x
    sta.b TEXT_PTR
    lda.w #TEXTS>>16
    sta.b TEXT_PTR+2
    rts
cm_trade_icon:
    lda.w Menu.entry
    asl a
    clc
    adc.w Menu.entry
    tax
    lda.l TRADE_PICTURES,x
    jsr.w cm_icon_still
    rts

; ===================== money: 24 bits a purse =====================
cm_money_x:
    lda.w Menu.entry
    asl a
    clc
    adc.w Menu.entry
    tax
    rts
cm_money_load:
    jsr.w cm_money_x
    lda.l WRAM+MONEY,x
    sta.w Menu.value
    lda.l WRAM+MONEY+2,x
    and.w #$00FF
    sta.w Menu.value_hi
    lda.w #MONEY_MAX&$FFFF
    sta.w Menu.max
    lda.w #MONEY_MAX>>16
    sta.w Menu.max_hi
    lda.w #MONEY_STEP
    sta.w Menu.step
    rts
cm_money_store:
    jsr.w cm_money_x
    lda.w Menu.value
    sta.l WRAM+MONEY,x
    sep #$20
    lda.w Menu.value_hi
    sta.l WRAM+MONEY+2,x
    rep #$20
    rts
cm_money_name:
    jsr.w cm_money_x
    lda.l CURRENCY_NAMES,x
    sta.b TEXT_PTR
    lda.l CURRENCY_NAMES+2,x
    and.w #$00FF
    sta.b TEXT_PTR+2
    rts
cm_money_icon:
    lda.w Menu.entry
    asl a
    asl a
    asl a
    sec
    sbc.w Menu.entry                         ; 7 bytes a record
    clc
    adc.w #CURRENCY_PICTURES&$FFFF
    jsr.w cm_icon_still
    rts

; ===================== the party: level and HP =====================
cm_party_load:
    lda.w #1
    sta.w Menu.min
    lda.w Menu.entry
    asl a
    tax
    jmp.w (cm_party_loads,x)
cm_boy_level_load:
    lda.l WRAM+BOY_LEVEL
    bra cm_level_loaded
cm_dog_level_load:
    lda.l WRAM+DOG_LEVEL
cm_level_loaded:
    sta.w Menu.value
    lda.w #TOP_LEVEL
    sta.w Menu.max
    rts
cm_boy_hp_load:
    lda.l WRAM+BOY_MAX_HP
    sta.w Menu.max
    lda.l WRAM+Boy.hp
    bra cm_hp_loaded
cm_dog_hp_load:
    lda.l WRAM+DOG_MAX_HP
    sta.w Menu.max
    lda.l WRAM+Dog.hp
cm_hp_loaded:
    sta.w Menu.value
    lda.w #HP_STEP
    sta.w Menu.step
    rts
cm_party_store:
    lda.w Menu.entry
    asl a
    tax
    jmp.w (cm_party_stores,x)
cm_boy_hp_store:
    lda.w Menu.value
    sta.l WRAM+Boy.hp
    rts
cm_dog_hp_store:
    lda.w Menu.value
    sta.l WRAM+Dog.hp
    rts
; A level: its experience, the experience for the next one, the stats it gives, and full HP.
cm_boy_level_store:
    lda.w Menu.value
    cmp.l WRAM+BOY_LEVEL
    beq cm_party_stored
    sta.l WRAM+BOY_LEVEL
    dec a
    jsr.w cm_triple
    lda.l BOY_XP_TABLE,x
    sta.l WRAM+BOY_XP
    lda.l BOY_XP_TABLE+Xp.high,x
    and.w #$00FF
    sta.l WRAM+BOY_XP+2
    lda.l BOY_XP_TABLE+XP_SIZE,x
    sta.l WRAM+Boy.xp_required
    sep #$20
    lda.l BOY_XP_TABLE+XP_SIZE+Xp.high,x
    sta.l WRAM+Boy.xp_required+2
    rep #$20
    jsr.w cm_rebuild
    lda.l WRAM+BOY_MAX_HP
    sta.l WRAM+Boy.hp
cm_party_stored:
    rts
cm_dog_level_store:
    lda.w Menu.value
    cmp.l WRAM+DOG_LEVEL
    beq cm_party_stored
    sta.l WRAM+DOG_LEVEL
    dec a
    jsr.w cm_triple
    lda.l DOG_XP_TABLE,x
    sta.l WRAM+DOG_XP
    lda.l DOG_XP_TABLE+Xp.high,x
    and.w #$00FF
    sta.l WRAM+DOG_XP+2
    lda.l DOG_XP_TABLE+XP_SIZE,x
    sta.l WRAM+Dog.xp_required
    sep #$20
    lda.l DOG_XP_TABLE+XP_SIZE+Xp.high,x
    sta.l WRAM+Dog.xp_required+2
    lda.w Menu.value
    cmp.b #TOP_LEVEL                    ; the Dog's table has no entry past it
    bne cm_dog_level_next
    lda.b #$FF                          ; no next level
    sta.l WRAM+Dog.xp_required
    sta.l WRAM+Dog.xp_required+1
    sta.l WRAM+Dog.xp_required+2
cm_dog_level_next:
    rep #$20
    jsr.w cm_rebuild
    lda.l WRAM+DOG_MAX_HP
    sta.l WRAM+Dog.hp
    rts
cm_triple:
    sta.w Menu.t0
    asl a
    clc
    adc.w Menu.t0
    tax
    rts
cm_party_name:
    lda.w Menu.entry
    asl a
    tax
    lda.l cm_party_names,x
    sta.b TEXT_PTR
    lda.w #!CM_BANK
    sta.b TEXT_PTR+2
    rts
cm_party_icon:
    lda.w #RING_ITEM_ARMOR              ; a vest for the Boy, a collar for the Dog
    ldx.w Menu.entry
    cpx.w #PARTY_DOG_ROW                ; the rows before: the Boy's
    bcc cm_party_icon_set
    lda.w #RING_ITEM_COLLAR
cm_party_icon_set:
    jsr.w cm_icon_ring
    rts

; --- help lines ---
cm_help_owned:
    lda.w #cm_s_help_owned
    jsr.w cm_desc_own_string
    rts
cm_help_amount:
    lda.w #cm_s_help_amount
    jsr.w cm_desc_own_string
    rts
cm_help_money:
    lda.w #cm_s_help_money
    jsr.w cm_desc_own_string
    rts
cm_help_party:
    lda.w #cm_s_help_party
    jsr.w cm_desc_own_string
    rts

; ===================== tables: one entry a category =====================
; weapons, bazooka, alchemy, ingredients, items, armour, charms, trade goods, money, party
cm_t_count:                             ; rows
    dw WEAPON_COUNT                     ; weapons
    dw AMMO_COUNT                       ; bazooka
    dw FORMULA_COUNT                    ; alchemy
    dw INGREDIENT_COUNT                 ; ingredients
    dw CONSUMABLE_COUNT                 ; items
    dw ARMOR_COUNT                      ; armour
    dw CHARM_COUNT                      ; charms
    dw TRADE_GOOD_COUNT                 ; trade goods
    dw CURRENCY_COUNT                   ; money
    dw PARTY_ROWS                       ; party
cm_t_flags:
    dw !F_OWN|!F_VALUE|!F_LEVEL|!F_REBUILD ; weapons
    dw !F_VALUE|!F_REBUILD|!F_SHOW_MAX  ; bazooka
    dw !F_OWN|!F_VALUE|!F_LEVEL         ; alchemy
    dw !F_VALUE|!F_SHOW_MAX             ; ingredients
    dw !F_VALUE|!F_SHOW_MAX             ; items
    dw !F_VALUE|!F_REBUILD|!F_SHOW_MAX  ; armour
    dw !F_OWN|!F_REBUILD                ; charms
    dw !F_VALUE|!F_SHOW_MAX             ; trade goods
    dw !F_VALUE                         ; money
    dw !F_VALUE|!F_SHOW_MAX             ; party
cm_t_load:
    dw cm_weapon_load, cm_ammo_load, cm_formula_load, cm_ingredient_load, cm_consumable_load
    dw cm_armor_load, cm_charm_load, cm_trade_load, cm_money_load, cm_party_load
cm_t_store:
    dw cm_weapon_store, cm_ammo_store, cm_formula_store, cm_ingredient_store, cm_consumable_store
    dw cm_armor_store, cm_charm_store, cm_trade_store, cm_money_store, cm_party_store
cm_t_name:
    dw cm_weapon_name, cm_ammo_name, cm_formula_name, cm_ingredient_name, cm_consumable_name
    dw cm_armor_name, cm_charm_name, cm_trade_name, cm_money_name, cm_party_name
cm_t_icon:
    dw cm_weapon_icon, cm_ammo_icon, cm_formula_icon, cm_ingredient_icon, cm_consumable_icon
    dw cm_armor_icon, cm_charm_picture, cm_trade_icon, cm_money_icon, cm_party_icon
cm_t_desc:
    dw cm_weapon_text, cm_help_amount, cm_formula_text, cm_help_amount, cm_help_amount
    dw cm_armor_text, cm_charm_text, cm_help_amount, cm_help_money, cm_help_party
cm_party_loads:
    dw cm_boy_level_load, cm_boy_hp_load, cm_dog_level_load, cm_dog_hp_load
cm_party_stores:
    dw cm_boy_level_store, cm_boy_hp_store, cm_dog_level_store, cm_dog_hp_store
; Every icon is centred on one point: added to an icon's anchor, by category (a row's icon) and by tab. Ingredient
; animations (the ingredients, and the Atlas Amulet that stands for money on its tab) are anchored apart.
;        weapons, bazooka, alchemy, ingredients,          items, armour, charms, trade, money,                party
cm_t_icon_dx:
    dw 0,       0,       0,       ANCHOR_INGREDIENT_DX, 0,     0,      0,      0,     0,                    0
cm_t_icon_dy:
    dw 0,       0,       0,       ANCHOR_INGREDIENT_DY, 0,     0,      0,      0,     0,                    0
cm_tab_dx:
    dw 0,       0,       0,       ANCHOR_INGREDIENT_DX, 0,     0,      0,      0,     ANCHOR_INGREDIENT_DX, 0
cm_tab_dy:
    dw 0,       0,       0,       ANCHOR_INGREDIENT_DY, 0,     0,      0,      0,     ANCHOR_INGREDIENT_DY, 0
; added to a currency picture's y, to centre it: talons, jewels, gold pieces, credits
cm_money_dy:
    dw -3, -4, -1, -1
; the palette each category loads into sprite slot 7 (0: none): the pause screen's for charms and trade goods, the
; money window's for the currencies
cm_t_palette7:
    dw 0, 0, 0, 0, 0, 0, PALETTE_PAUSE, PALETTE_PAUSE, PALETTE_MONEY, 0
; sprite palettes (bank $90) of slots 0-6: cursor and formulas, weapons, consumables, ingredients, buttons, armour,
; formulas (second)
cm_obj_palettes:
    dw PALETTE_ICONS_FORMULAS, PALETTE_ICONS_WEAPONS, PALETTE_ICONS_CONSUMABLES, PALETTE_ICONS_INGREDIENTS
    dw PALETTE_BUTTONS, PALETTE_ICONS_ARMOR, PALETTE_ICONS_FORMULAS2
; the ring item whose icon stands for each category
cm_tab_items:
    dw RING_ITEM_WEAPONS                ; weapons: the first weapon
    dw RING_ITEM_AMMO                   ; bazooka: the first ammunition
    dw RING_ITEM_FORMULAS+(7*2)         ; alchemy: formula 7
    dw RING_ITEM_INGREDIENTS+(20*2)     ; ingredients: their ring item 20
    dw RING_ITEM_CONSUMABLES            ; items: the first
    dw RING_ITEM_ARMOR                  ; armour: the first
    dw RING_ITEM_CONSUMABLES+(8*2)      ; charms: the ring item after the eight consumables
    dw RING_ITEM_CONSUMABLES+(7*2)      ; trade goods: the last consumable
    dw RING_ITEM_INGREDIENTS+(10*2)     ; money: the Atlas Amulet
    dw RING_ITEM_COLLAR                 ; party: a collar
; windows: left margin, top margin, tile row, tile column, pixels (bank $7F), VRAM, width | height·256
cm_title_layout:                        ; left, top margin; row, column; pixels, VRAM; width, height
    %window_layout(0, TITLE_TOP, TITLE_ROW, TITLE_COLUMN, TITLE_PIXELS, TITLE_VRAM, TITLE_W, TITLE_H)
cm_list_layout:
    %window_layout(0, 0, LIST_ROW, LIST_COLUMN, LIST_PIXELS, LIST_VRAM, LIST_W, LIST_H)
cm_desc_layout:
    %window_layout(0, DESC_TOP, DESC_ROW, DESC_COLUMN, DESC_PIXELS, DESC_VRAM, DESC_W, DESC_H)
; the titles: the game's own strings where it has one
cm_t_title:
    dl cm_s_weapons
    dl STRING_BAZOOKA
    dl STRING_ALCHEMY
    dl STRING_INGREDIENTS
    dl STRING_ITEMS
    dl cm_s_armor
    dl cm_s_charms              ; the game's "Charms/Rare Items" is wider than the title
    dl STRING_TRADE_GOODS
    dl cm_s_money
    dl STRING_PLAYER_STATUS

; --- sprite records (%sprite_record, %sprite_chunk: evermore.asm): the game's button and small letter blocks ---
cm_hint_set:                            ; "B SET"
    %sprite_record_boxed(4, 0, 0, 32, 16)
    %sprite_chunk(CHUNK_16, 0, 0, BLOCK_BUTTON_B)
    %sprite_chunk(CHUNK_8, 15, 3, BLOCK_SMALL_S)
    %sprite_chunk(CHUNK_8, 20, 3, BLOCK_SMALL_E)
    %sprite_chunk(CHUNK_8, 25, 3, BLOCK_SMALL_T)
cm_hint_all:                            ; "X ALL"
    %sprite_record_boxed(4, 0, 0, 32, 16)
    %sprite_chunk(CHUNK_16, 0, 0, BLOCK_BUTTON_X)
    %sprite_chunk(CHUNK_8, 15, 3, BLOCK_SMALL_A)
    %sprite_chunk(CHUNK_8, 21, 3, BLOCK_SMALL_L)
    %sprite_chunk(CHUNK_8, 26, 3, BLOCK_SMALL_L)
cm_pill_l:                              ; the L pill
    %sprite_record(2)
    %sprite_chunk(CHUNK_16, 0, 0, BLOCK_PILL_L_LEFT)
    %sprite_chunk(CHUNK_16, 16, 0, BLOCK_PILL_L_RIGHT)
cm_pill_r:                              ; the R pill
    %sprite_record(2)
    %sprite_chunk(CHUNK_16, 0, 0, BLOCK_PILL_R_LEFT)
    %sprite_chunk(CHUNK_16, 16, 0, BLOCK_PILL_R_RIGHT)

; --- our words ---
cm_party_names:
    dw cm_s_boy_level, cm_s_boy_hp, cm_s_dog_level, cm_s_dog_hp
cm_s_boy_level:
    db TEXT_BOY_NAME, " level", 0
cm_s_boy_hp:
    db TEXT_BOY_NAME, " HP", 0
cm_s_dog_level:
    db TEXT_DOG_NAME, " level", 0
cm_s_dog_hp:
    db TEXT_DOG_NAME, " HP", 0
cm_s_weapons:
    db "Weapons", 0
cm_s_money:
    db "Money", 0
cm_s_armor:
    db "Armor", 0
cm_s_charms:
    db "Charms", 0
cm_s_on:
    db "ON", 0
cm_s_off:
    db "OFF", 0
cm_s_lv:
    db "Lv ", 0
cm_s_slash:
    db "/", 0
cm_s_defence:
    db "Defense: ", 0
cm_s_help_owned:
    db "B: own   Left, Right: level", 0
cm_s_help_amount:
    db "Left, Right: amount   B: max or none", 0
cm_s_help_money:
    db "Left, Right: 100   B: max or none", 0
cm_s_help_party:
    db "Left, Right: change   B: max", 0
