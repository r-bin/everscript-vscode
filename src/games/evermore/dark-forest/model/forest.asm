; NOT BUILT. A native variant of the in-game Dark Forest generator, kept for later (the owner chose
; Everscript: evs/dark-forest.evs is what Play builds). It was written against an earlier block layout
; (92 bytes from temp byte 16, with LIMIT/STEPS/CANOPY/OWL words and three scratch words) and a custom
; script opcode $01 (way A of docs/todo/custom-opcodes.md: the free table entry -> a `jml` stub in bank
; $8C's padding at $D880 -> here, returning through `sec : rts` at $8C:D87E). To revive it: give it
; model/shifting.ts's current BLOCK, assemble it with platform/snes/asm65816.ts (every !NAME a define),
; and test it on platform/snes/cpu65816.ts against the model. Never assembled or run so far.
;
;   $01 $00  enter      generate the part on the first call of a visit (temp is cleared by every room
;                       load), then turn the arrival vanilla's enter script wrote into temp[1] (-6,
;                       119, 169, 146) into the part's own exit number
;   $01 $01  lookup     the room change: shift (when on), then temp[5] = the cell's template, and the
;                       canopy choice, owl spot and hosted extra for the scripts that follow
;   $01 $02  translate  arg[0] = temp[1], an exit number turned back into vanilla's, for the room
;                       change's exit tests
;
; Entered with A/X/Y 16 bits and DB = $7E, [$82] at the sub-op byte. Every routine keeps A/X/Y 16 bits;
; ROM tables are read long. Cells are local numbers (row * 10 + column). Directions 0 N, 1 E, 2 S, 3 W.

forest_op:
    rep #$30
    lda.b [$82]
    inc.b $82
    and.w #$00FF
    beq op_enter
    cmp.w #1
    beq op_lookup
    jsr translate
    bra op_done
op_lookup:
    jsr lookup
    bra op_done
op_enter:
    jsr enter
op_done:
    rep #$30
    jml !RETURN

; ---- the ops ---------------------------------------------------------------------------------

enter:
    lda.w !STATE
    bne en_translate
    lda.w !TEMP1                ; the arrival: -6 or 119 -> part 1, 169 or 146 -> part 2
    bmi en_part1
    cmp.w #140
    bcc en_part1
    lda.w #2
    bra en_seed
en_part1:
    lda.w #1
en_seed:
    pha
    lda.l !CFG_SEED
    bne en_seeded
    lda.w $0B19                 ; the frame counter
    bne en_seeded
    lda.w #1
en_seeded:
    sta.w !SEED
    sta.w !RNG
    pla
    jsr generate
en_translate:
    lda.w !STATE
    dec a
    asl a
    asl a
    tax                         ; X = this part's two vanilla exit numbers
    lda.w !TEMP1
    cmp.l !CFG_VEXIT,x
    bne en_t2
    jsr entryno
    sta.w !TEMP1
    rts
en_t2:
    cmp.l !CFG_VEXIT+2,x
    bne en_t3
    jsr exitno
    sta.w !TEMP1
en_t3:
    rts

translate:
    lda.w !TEMP1
    pha
    lda.w !STATE
    beq tr_store
    dec a
    asl a
    asl a
    tax
    jsr entryno
    cmp.b $01,s
    bne tr_2
    lda.l !CFG_VEXIT,x
    sta.b $01,s
    bra tr_store
tr_2:
    jsr exitno
    cmp.b $01,s
    bne tr_store
    lda.l !CFG_VEXIT+2,x
    sta.b $01,s
tr_store:
    pla
    ldx.b $7E                   ; this thread's slot: arg[0] is the word at slot + $0F
    sta.w $000F,x
    rts

lookup:
    lda.w !STATE
    bne lk_go
    rts
lk_go:
    lda.w !TEMP1
    sec
    sbc.w !BASE
    pha                         ; [local]
    lda.l !CFG_EVERY
    beq lk_template
    lda.w !STEPS
    inc a
    sta.w !STEPS
    cmp.l !CFG_EVERY
    bcc lk_template
    stz.w !STEPS
    jsr partofs
    lda.l !CFG_PART+6,x         ; moves per shift
lk_move:
    cmp.w #0
    beq lk_reroot
    pha                         ; [count local]
    lda.b $03,s
    tay                         ; the cell you walk into stays as it is
    jsr move
    pla
    dec a
    bra lk_move
lk_reroot:
    ldx.w !EXIT
    jsr reroot
lk_template:
    lda.b $01,s
    tax
    jsr template
    sta.w !TEMP5
    pha                         ; [t local]
    tax
    lda.l !CFG_AREA,x
    and.w #$00FF
    ldy.w #0
    cmp.w #3
    bcc lk_kind
    ldy.w #14                   ; areas 3-5: the narrow canopy choices
lk_kind:
    phy                         ; [pool t local]
    lda.w !TEMP1                ; cell * 7 + (seed & $FF), modulo the pool's size
    asl a
    asl a
    asl a
    sec
    sbc.w !TEMP1
    sta.w !S0
    lda.w !SEED
    and.w #$00FF
    clc
    adc.w !S0
    pha                         ; [v pool t local]
    lda.b $03,s
    tax
    lda.l !CFG_POOL,x
    sta.w !S0
    pla
lk_mod:
    cmp.w !S0
    bcc lk_moded
    sec
    sbc.w !S0
    bra lk_mod
lk_moded:
    clc
    adc.b $01,s
    tax
    lda.l !CFG_POOL+2,x
    and.w #$00FF
    inc a
    sta.w !CANOPY
    ply                         ; [t local]
    stz.w !OWL
    lda.l !CFG_OWLS
    beq lk_extra
    lda.b $03,s
    tax
    jsr onroute
    bcc lk_extra
    lda.w !CANOPY
    dec a
    tax
    lda.l !CFG_OWLSPOT,x
    and.w #$00FF
    sta.w !OWL
lk_extra:
    lda.w #$FFFE
    sta.w !EXTRA
    ldy.w #0
lk_e:
    tya
    cmp.l !CFG_NEXTRA
    bcs lk_end
    lda.w !HOSTS,y
    and.w #$00FF
    cmp.b $03,s
    bne lk_enext
    tya
    asl a
    asl a
    tax
    lda.l !CFG_EXTRAS+2,x
    and.w #$00FF
    cmp.b $01,s
    bne lk_enext
    lda.l !CFG_EXTRAS,x
    sta.w !EXTRA
    bra lk_end
lk_enext:
    iny
    bra lk_e
lk_end:
    pla
    pla
    rts

; ---- generating a part (A = 1 or 2; SEED and RNG set) ------------------------------------------

generate:
    sta.w !STATE
    jsr partofs
    sep #$20
    lda.l !CFG_PART,x
    sta.w !W
    lda.l !CFG_PART+1,x
    sta.w !H
    rep #$20
    lda.w !H
    and.w #$00FF
    jsr times10
    sta.w !LIMIT
    lda.w #0
    cpx.w #0
    beq g_base
    lda.w #150
g_base:
    sta.w !BASE
    stz.w !STEPS
    sep #$20
    ldx.w #0
g_clear_tree:
    lda.b #0
    sta.w !TREE,x
    inx
    cpx.w #35
    bne g_clear_tree
    ldx.w #0
    lda.b #$FF
g_clear_hosts:
    sta.w !HOSTS,x
    inx
    cpx.w #!MAX_HOSTS
    bne g_clear_hosts
    ldx.w #0
g_clear_loops:
    sta.w !LOOPS,x
    inx
    cpx.w #8
    bne g_clear_loops
    rep #$20
    ; exits
    lda.w !STATE
    cmp.w #1
    bne g_part2
    lda.w !W
    and.w #$00FF
    dec a
    dec a
    jsr below
    inc a
    sta.w !ENTRY                ; the entrance: row 0, columns 1 .. W-2
    lda.w !H
    and.w #$00FF
    jsr below
    jsr times10
    pha
    lda.w !W
    and.w #$00FF
    dec a
    clc
    adc.b $01,s
    sta.w !EXIT                 ; the Doubles exit: column W-1, any row
    pla
    bra g_tree
g_part2:
    lda.w !H
    and.w #$00FF
    jsr below
    pha                         ; [row]
    jsr times10
    sta.w !ENTRY                ; the bridge: column 0, any row
    lda.w !W
    and.w #$00FF
    dec a
    dec a
    jsr below
    inc a
    sta.w !EXIT                 ; Timberdrake's exit: row 0, columns 1 .. W-2
    pla
    cmp.w #1
    bne g_tree
    lda.w !EXIT
    cmp.w #1
    bne g_tree
    lda.w !W                    ; bridge in row 1 and exit in column 1: one of them would get four sides
    and.w #$00FF
    dec a
    dec a
    sta.w !EXIT
g_tree:
    ldx.w #1                    ; a binary tree: north or west; row 0 west, column 0 north
g_cell:
    cpx.w !LIMIT
    bcs g_moves
    sep #$20
    lda.l !CFG_COL,x
    cmp.w !W
    rep #$20
    bcs g_next
    cpx.w #10
    bcs g_row1
    lda.w #3
    bra g_set
g_row1:
    lda.l !CFG_COL,x
    and.w #$00FF
    bne g_col1
    lda.w #0
    bra g_set
g_col1:
    jsr northexit
    clc
    adc.w #10
    sta.w !S0
    cpx.w !S0
    bne g_bridge
    lda.w #3                    ; below the north exit: west, so the exit keeps a side
    bra g_set
g_bridge:
    lda.w !STATE
    cmp.w #2
    bne g_pick
    lda.w !ENTRY
    inc a
    sta.w !S0
    cpx.w !S0
    bne g_pick
    lda.w #0                    ; east of the bridge: north
    bra g_set
g_pick:
    lda.w #2
    jsr below
    cmp.w #0
    beq g_set
    lda.w #3
g_set:
    jsr setptr
g_next:
    inx
    bra g_cell
g_moves:
    stz.w !ORIGIN
    jsr partofs
    lda.l !CFG_PART+2,x         ; initial moves
g_move:
    cmp.w #0
    beq g_loops
    pha
    ldy.w #$FFFF
    jsr move
    pla
    dec a
    bra g_move
g_loops:
    jsr partofs
    lda.l !CFG_PART+4,x         ; loops wanted
    bne g_loops_go
    jmp g_reroot
g_loops_go:
    pha                         ; [L]
    asl a
    asl a
    asl a
    pha                         ; [tries L]
    lda.w #0
    pha                         ; [added tries L]
g_lt:
    lda.b $03,s
    bne g_lt_go
    jmp g_ldone
g_lt_go:
    dec a
    sta.b $03,s
    lda.b $01,s
    cmp.b $05,s
    bcc g_lt_more
    jmp g_ldone
g_lt_more:
    lda.w !H
    and.w #$00FF
    jsr below
    jsr times10
    pha                         ; [r10 added tries L]
    lda.w !W
    and.w #$00FF
    jsr below
    pha                         ; [k r10 added tries L]
    lda.w #2
    jsr below
    tay
    iny                         ; Y = 1 (east) or 2 (south)
    cpy.w #1
    bne g_ls
    lda.w !W
    and.w #$00FF
    dec a
    cmp.b $01,s
    beq g_lskip
    bra g_lok
g_ls:
    lda.w !LIMIT
    sec
    sbc.w #10
    cmp.b $03,s
    beq g_lskip
g_lok:
    pla
    clc
    adc.b $01,s
    sta.b $01,s                 ; [c added tries L]
    tax
    tya
    jsr nb
    pha                         ; [n c added tries L]
    phy                         ; [d n c added tries L]
    lda.b $03,s
    tay
    lda.b $05,s
    tax
    jsr pointsat                ; c points at n
    bcs g_lrej
    phx
    phy
    plx
    ply
    jsr pointsat                ; n points at c
    bcs g_lrej
    lda.b $05,s
    tax
    lda.b $03,s
    jsr isloop
    bcs g_lrej
    lda.b $05,s
    tax
    jsr degree
    cmp.w #3
    bcs g_lrej
    lda.b $03,s
    tax
    jsr degree
    cmp.w #3
    bcs g_lrej
    lda.b $01,s                 ; loops[added] = c | d << 8
    xba
    and.w #$FF00
    ora.b $05,s
    pha                         ; [v d n c added tries L]
    lda.b $09,s
    asl a
    tax
    pla
    sta.w !LOOPS,x
    lda.b $07,s
    inc a
    sta.b $07,s
g_lrej:
    pla
    pla
    pla
    jmp g_lt
g_lskip:
    pla
    pla
    jmp g_lt
g_ldone:
    pla
    pla
    pla
g_reroot:
    ldx.w !EXIT
    jsr reroot
    ldy.w #0                    ; extras: each on a cell of its part with its template
g_h:
    tya
    cmp.l !CFG_NEXTRA
    bcc g_h_go
    rts
g_h_go:
    tya
    asl a
    asl a
    tax
    lda.l !CFG_EXTRAS+3,x
    and.w #$00FF
    cmp.w !STATE
    beq g_h_mine
    jmp g_hnext
g_h_mine:
    lda.l !CFG_EXTRAS+2,x
    and.w #$00FF
    phy                         ; [i]
    pha                         ; [T i]
    jsr cells
    pha                         ; [cells T i]
    lda.w !H
    and.w #$00FF
    jsr below
    jsr times10
    pha                         ; [r10 cells T i]
    lda.w !W
    and.w #$00FF
    jsr below
    pha                         ; [k r10 cells T i]
    lda.w #0
    pha                         ; [n k r10 cells T i]
g_hs:
    lda.b $03,s
    clc
    adc.b $05,s
    tax
    cpx.w !ENTRY
    beq g_hadv
    cpx.w !EXIT
    beq g_hadv
    jsr template
    cmp.b $09,s
    bne g_hadv
    jsr hosted
    bcs g_hadv
    lda.b $0B,s
    tay
    txa
    sep #$20
    sta.w !HOSTS,y
    rep #$20
    bra g_hend
g_hadv:
    lda.b $03,s
    inc a
    sta.b $03,s
    lda.w !W
    and.w #$00FF
    cmp.b $03,s
    bne g_hcount
    lda.w #0
    sta.b $03,s
    lda.b $05,s
    clc
    adc.w #10
    sta.b $05,s
    cmp.w !LIMIT
    bne g_hcount
    lda.w #0
    sta.b $05,s
g_hcount:
    lda.b $01,s
    inc a
    sta.b $01,s
    cmp.b $07,s
    bcc g_hs
g_hend:
    pla
    pla
    pla
    pla
    pla
    ply
g_hnext:
    iny
    jmp g_h

; ---- the maze ---------------------------------------------------------------------------------

; One Origin Shift move; Y = the frozen cell ($FFFF: none). Keeps nothing.
move:
    phy                         ; [frozen]
    ldx.w !ORIGIN
    lda.w #0
    pha                         ; [count frozen]
    ldy.w #0
mv_count:
    tya
    jsr ingrid
    bcc mv_count_next
    lda.b $01,s
    inc a
    sta.b $01,s
mv_count_next:
    iny
    cpy.w #4
    bne mv_count
    pla
    jsr below
    pha                         ; [i frozen]: the i-th direction that stays on the grid
    ldy.w #0
mv_find:
    tya
    jsr ingrid
    bcc mv_find_next
    lda.b $01,s
    beq mv_found
    dec a
    sta.b $01,s
mv_find_next:
    iny
    bra mv_find
mv_found:
    pla                         ; [frozen]; Y = d, X = origin
    tya
    jsr nb
    pha                         ; [n frozen]
    tax
    jsr getptr
    jsr nb                      ; p: where n points
    cmp.w !ORIGIN
    bne mv_rewire
mv_apply:                       ; [n frozen]
    ldx.w !ORIGIN
    tya
    jsr setptr
    pla
    sta.w !ORIGIN
    ply
    rts
mv_rewire:
    pha                         ; [p n frozen]
    ldx.w !ORIGIN
    lda.b $03,s
    jsr isloop
    bcs mv_refuse
    jsr degree
    cmp.w #3
    bcs mv_refuse
    lda.b $05,s
    cmp.w #$FFFF
    beq mv_ok
    cmp.w !ORIGIN
    beq mv_refuse
    cmp.b $03,s
    beq mv_refuse
    cmp.b $01,s
    beq mv_refuse
mv_ok:
    pla
    bra mv_apply
mv_refuse:
    pla
    pla
    ply
    rts

; X = the new origin: turn the pointers on its way to the origin round. Keeps nothing.
reroot:
    cpx.w !ORIGIN
    beq rr_end
    phx                         ; [x]
    jsr getptr
    pha                         ; [d x]
    jsr nb
    tax                         ; X = cur
    pla
    eor.w #2
    tay                         ; Y = back
rr_loop:
    cpx.w !ORIGIN
    beq rr_last
    jsr getptr
    pha                         ; [d2 x]
    tya
    jsr setptr
    lda.b $01,s
    eor.w #2
    tay
    pla
    jsr nb
    tax
    bra rr_loop
rr_last:
    tya
    jsr setptr
    pla
    sta.w !ORIGIN
rr_end:
    rts

; X = cell -> carry set when it is on the way from the entrance to the origin. Keeps X.
onroute:
    phx                         ; [c]
    ldx.w !ENTRY
    ldy.w #140
or_loop:
    txa
    cmp.b $01,s
    beq or_yes
    cpx.w !ORIGIN
    beq or_no
    jsr getptr
    jsr nb
    tax
    dey
    bne or_loop
or_no:
    plx
    clc
    rts
or_yes:
    plx
    sec
    rts

; X = cell -> A = its open sides (N 1, E 2, S 4, W 8). Keeps X, Y; uses S2.
sides:
    phy
    lda.w #0
    pha                         ; [mask]
    cpx.w !ORIGIN
    beq sd_neighbours
    jsr getptr
    jsr bit
    ora.b $01,s
    sta.b $01,s
sd_neighbours:
    ldy.w #0
sd_loop:
    tya
    jsr ingrid
    bcc sd_next
    tya
    jsr nb
    phx                         ; [c mask]
    phy                         ; [d c mask]
    tax
    lda.b $03,s
    tay
    jsr pointsat
    ply
    plx
    bcc sd_next
    tya
    jsr bit
    ora.b $01,s
    sta.b $01,s
sd_next:
    iny
    cpy.w #4
    bne sd_loop
    ldy.w #0
sd_lp:
    lda.w !LOOPS,y
    cmp.w #$FFFF
    beq sd_lnext
    phx                         ; [c mask]
    phy                         ; [j c mask]
    and.w #$00FF
    sta.w !S2                   ; a
    lda.w !LOOPS,y
    xba
    and.w #$00FF
    tay                         ; Y = its direction
    txa
    cmp.w !S2
    bne sd_l2
    tya
    jsr bit
    ora.b $05,s
    sta.b $05,s
sd_l2:
    ldx.w !S2
    tya
    jsr nb
    cmp.b $03,s
    bne sd_l3
    tya
    eor.w #2
    jsr bit
    ora.b $05,s
    sta.b $05,s
sd_l3:
    ply
    plx
sd_lnext:
    iny
    iny
    cpy.w #8
    bne sd_lp
    cpx.w !ENTRY
    bne sd_x2
    jsr entryside
    ora.b $01,s
    sta.b $01,s
sd_x2:
    cpx.w !EXIT
    bne sd_end
    jsr exitside
    ora.b $01,s
    sta.b $01,s
sd_end:
    pla
    ply
    rts

; X = cell -> A = the number of its open sides. Keeps X, Y.
degree:
    phy
    jsr sides
    ldy.w #0
dg_loop:
    cmp.w #0
    beq dg_done
    lsr a
    bcc dg_loop
    iny
    bra dg_loop
dg_done:
    tya
    ply
    rts

; X = cell -> A = its template (0 for none). Keeps X, Y.
template:
    jsr sides
    phx
    tax
    lda.l !CFG_SIDES_OF,x
    and.w #$00FF
    plx
    rts

; X = x, Y = c -> carry set when x points at c (the origin points nowhere). Keeps X, Y.
pointsat:
    cpx.w !ORIGIN
    beq pa_no
    jsr getptr
    jsr nb
    phy
    cmp.b $01,s
    bne pa_no_y
    ply
    sec
    rts
pa_no_y:
    ply
pa_no:
    clc
    rts

; X = a, A = b -> carry set when a-b is one of the loops. Keeps X, Y; uses S0, S1.
isloop:
    phy
    phx                         ; [a]
    cmp.b $01,s
    bcs il_ordered
    sta.w !S0
    lda.b $01,s
    sta.w !S1
    bra il_go
il_ordered:
    sta.w !S1
    lda.b $01,s
    sta.w !S0
il_go:
    ldy.w #0
il_loop:
    lda.w !LOOPS,y
    cmp.w #$FFFF
    beq il_next
    and.w #$00FF
    cmp.w !S0                   ; a loop runs east or south from its lower cell
    bne il_next
    tax
    lda.w !LOOPS,y
    xba
    and.w #$00FF
    jsr nb
    cmp.w !S1
    beq il_yes
il_next:
    iny
    iny
    cpy.w #8
    bne il_loop
    plx
    ply
    clc
    rts
il_yes:
    plx
    ply
    sec
    rts

; X = cell -> carry set when an extra is already on it. Keeps X, Y.
hosted:
    phy
    ldy.w #0
hd_loop:
    lda.w !HOSTS,y
    and.w #$00FF
    phx
    cmp.b $01,s
    beq hd_yes
    plx
    iny
    cpy.w #!MAX_HOSTS
    bne hd_loop
    ply
    clc
    rts
hd_yes:
    plx
    ply
    sec
    rts

; X = cell, A = direction -> carry set when the neighbour is on the grid. Keeps X, Y.
ingrid:
    cmp.w #0
    beq ig_north
    cmp.w #2
    beq ig_south
    cmp.w #1
    beq ig_east
    lda.l !CFG_COL,x            ; west: column > 0
    and.w #$00FF
    beq ig_no
    bra ig_yes
ig_east:
    sep #$20
    lda.l !CFG_COL,x
    inc a
    cmp.w !W                    ; east: column + 1 < W
    rep #$20
    bcs ig_no
    bra ig_yes
ig_north:
    cpx.w #10
    bcc ig_no
    bra ig_yes
ig_south:
    txa
    clc
    adc.w #10
    cmp.w !LIMIT
    bcs ig_no
ig_yes:
    sec
    rts
ig_no:
    clc
    rts

; X = cell -> A = its two pointer bits. Keeps X, Y.
getptr:
    phy
    phx
    txa
    and.w #3
    asl a
    tay
    txa
    lsr a
    lsr a
    tax
    lda.w !TREE,x
    and.w #$00FF
gp_loop:
    cpy.w #0
    beq gp_done
    lsr a
    dey
    bra gp_loop
gp_done:
    and.w #3
    plx
    ply
    rts

; X = cell, A = direction: store it. Keeps X, Y; uses S0, S1.
setptr:
    phy
    phx
    and.w #3
    sta.w !S1
    lda.w #3
    sta.w !S0
    txa
    and.w #3
    asl a
    tay
sp_loop:
    cpy.w #0
    beq sp_store
    asl.w !S0
    asl.w !S1
    dey
    bra sp_loop
sp_store:
    txa
    lsr a
    lsr a
    tax
    sep #$20
    lda.w !S0
    eor.b #$FF
    and.w !TREE,x
    ora.w !S1
    sta.w !TREE,x
    rep #$20
    plx
    ply
    rts

; X = cell, A = direction -> A = the neighbour's number (not checked). Keeps X, Y.
nb:
    phx
    asl a
    tax
    lda.l !CFG_STEP,x
    clc
    adc.b $01,s
    plx
    rts

; A = direction -> A = its side bit. Keeps X, Y.
bit:
    phx
    asl a
    tax
    lda.l !CFG_BIT,x
    plx
    rts

; A = n (1-255) -> A = a random number below n (xorshift16; high byte * n / 256). Keeps X, Y; uses S0.
below:
    phx
    phy
    pha                         ; [n]
    lda.w !RNG
    asl a
    asl a
    asl a
    asl a
    asl a
    asl a
    asl a
    eor.w !RNG
    sta.w !RNG
    lsr a
    lsr a
    lsr a
    lsr a
    lsr a
    lsr a
    lsr a
    lsr a
    lsr a
    eor.w !RNG
    sta.w !RNG
    xba
    and.w #$FF00
    eor.w !RNG
    sta.w !RNG
    xba
    and.w #$00FF
    tax                         ; X = high byte
    stz.w !S0
    pla
    tay                         ; Y = n
bl_loop:
    cpy.w #0
    beq bl_done
    tya
    lsr a
    tay
    bcc bl_skip
    txa
    clc
    adc.w !S0
    sta.w !S0
bl_skip:
    txa
    asl a
    tax
    bra bl_loop
bl_done:
    lda.w !S0
    xba
    and.w #$00FF
    ply
    plx
    rts

; A -> A * 10. Keeps X, Y.
times10:
    asl a
    pha
    asl a
    asl a
    clc
    adc.b $01,s
    sta.b $01,s
    pla
    rts

; -> A = W * H. Keeps X, Y.
cells:
    phy
    lda.w !H
    and.w #$00FF
    tay
    lda.w #0
    sep #$20
cl_loop:
    clc
    adc.w !W
    dey
    bne cl_loop
    rep #$20
    and.w #$00FF
    ply
    rts

; -> X = this part's offset in CFG_PART (8 bytes a part). Keeps Y.
partofs:
    lda.w !STATE
    dec a
    asl a
    asl a
    asl a
    tax
    rts

; -> A = the north exit's cell (part 1: the entrance; part 2: Timberdrake's). Keeps X, Y.
northexit:
    lda.w !STATE
    cmp.w #1
    bne ne_2
    lda.w !ENTRY
    rts
ne_2:
    lda.w !EXIT
    rts

; -> A = the side bit of the part's entrance (part 1 north, the bridge west) and of its exit (east, north).
entryside:
    lda.w !STATE
    cmp.w #1
    bne es_2
    lda.w #1
    rts
es_2:
    lda.w #8
    rts
exitside:
    lda.w !STATE
    cmp.w #1
    bne xs_2
    lda.w #2
    rts
xs_2:
    lda.w #1
    rts

; -> A = the game's number of the part's entrance / exit (temp[1] one step outside). Keeps X, Y.
entryno:
    lda.w !ENTRY
    clc
    adc.w !BASE
    pha
    lda.w !STATE
    cmp.w #1
    bne eno_2
    pla
    sec
    sbc.w #10
    rts
eno_2:
    pla
    dec a
    rts
exitno:
    lda.w !EXIT
    clc
    adc.w !BASE
    pha
    lda.w !STATE
    cmp.w #1
    bne xno_2
    pla
    inc a
    rts
xno_2:
    pla
    sec
    sbc.w #10
    rts
