---
addr: 8F810E
size: 24
end: 8F8125
kind: code
name: hud_portraits_init
title: HUD setup — the Boy's and the Dog's portrait sprites ($4EF7, $4EFA)
confidence: likely
tags: [hud, sprites, boy, dog]
evidence: ["disasm: `lda #$37AC : sta $4EF7 : lda #$CC37 : sta $4EF8` then `lda #$3C8E : sta $4EFA : lda #$CC3C : sta $4EFB`: two 24-bit sprite addresses, $CC37AC and $CC3C8E", "rom: $CC37AC is a one-chunk sprite (count 1, a 16x16 block at 0,0): block $7AB", "test: on the attract demo (frame 2900, Thraxx's chamber) OBJ tiles $80/$81/$90/$91 hold block $7AB's pixels and the HUD draws them bottom-left in the colours at $D0AD6B (v0.377.0)"]
see: [routines/dog_load_form.md, knowledge/wram/OBJ_TILE_LRU_NEXT.md, docs/item-icons.md]
---
Part of the setup that runs before play: it names the sprite the HUD draws beside each character's
HP. The Boy's face is `$CC37AC` (block `$7AB`); the Dog's starts as `$CC3C8E` (block `$7D3`, a
ball frame) until the form loader (`$8F:9471`) copies the act's portrait from its form entry to
`$4FA5`. The Scripts tab draws `boy()` with this sprite (maps/hud-icons.ts).

Not found yet: which code loads `$D0AD6B` into the portrait's OBJ palette.


`$4EF7` is field `+$6E` of the Boy's entity, the portrait the HUD box draws; the Dog's same field is `$4FA5`, written
again at each form change by the form loader.
