# Sprite palettes: how many enemies fit in a room

> Status: **solved** for the allocator. `src/games/evermore/maps/character-record.ts` reads
> the field; the Rooms tab shows the budget per room. From the
> `add_enemy__mosquito` trace, where Mesen even labels the table
> (`palette_slot_1`).

## Do map and enemy palettes share slots?

**No.** They are different halves of CGRAM. A character's palette is DMA'd to
`CGADD = $A1` and friends — 128 and up is the sprite half, 0..127 is the
backgrounds'. The two never collide, and adding enemies cannot corrupt the
map's colours.

Within the sprite half there are eight palettes of 16 colours, and *that* is
what runs out.

## The slot table

The whole path (ROM → slot → WRAM shadow `$7E6187` → CGRAM), and how the table hack adds new
palettes, is in [enemies-and-palettes.md](../enemies-and-palettes.md).

`$7E1278` holds one 16-bit value per slot: the palette address a slot
currently carries, which is exactly the number in character record `+0x09`.
Slot byte offsets step by 2, and `offset / 2` is the sprite palette number,
CGRAM `128 + (offset/2) * 16`.

Allocation is `$90CD80`, and it does two passes.

**First, reuse.** It compares the wanted palette against five slots, in this
order:

```
90CD83  CMP $1280,X    ; offset 8   -> sprite palette 4
90CD8B  CMP $1282,X    ; offset 10  -> palette 5
90CD93  CMP $1278,X    ; offset 0   -> palette 0
90CD9B  CMP $127A,X    ; offset 2   -> palette 1
90CDA3  CMP $127C,X    ; offset 4   -> palette 2
```

A match ends it. **Two characters with the same `+0x09` therefore cost one
slot between them, however many of them are on screen.**

**Then, a free slot.** `$90CDAF` looks for an empty one — and only checks
four: offsets 8, 10, 0 and 2. Offset 4 is not in that list.

**Then, theft.** With nothing free, `$90CE92` overwrites offset 4 — sprite
palette 2 — unconditionally, and re-points the entities that were using it.
That is the glitch: the fifth distinct palette lives in a slot that the next
thing needing one (an alchemy effect, a heal) will take, and whatever was
wearing it keeps the new colours.

The other three slots (offsets 6, 12, 14) are not in either list.

## Who has which palette

All 16 palettes of the SNES, 16 colours each (colour 0 of a sprite palette is transparent):

| Palette | Who |
|---|---|
| Background 0 | Text, menus and the HUD, as four palettes of 4 colours |
| Background 1-7 | The room's tile families |
| Sprite 0, 1, 4, 5 | Enemies and people, one slot per distinct palette. A boss with two palettes takes 0 and 1 for itself (`$90:CCF6`) |
| Sprite 2 | The fifth enemy palette, taken back by any spell that brings its own colours (`$90:CE92`) |
| Sprite 3 | One at a time: animations that bring their own colours (`$90:882D` -> `$90:CE78`) and the target cursor (`$8C:88CC`, which empties the slot's word) |
| Sprite 6 | The Boy |
| Sprite 7 | The Dog |

Slots 6 and 7 are also where a spell recolours the Boy or the Dog (`$91:C5EE`).

## So, how many enemies can you add?

Count **distinct palettes**, not enemies:

| | |
|---|---|
| Slots a room can fill safely | **4** |
| The fifth | lands in the slot effects steal |
| Characters sharing a palette | free — they cost one slot together |
| Palette `0` | no palette at all; costs nothing |

The Rooms tab shows this per room as a row of slots: one chip per palette
the enter script can place, with a swatch and the characters wearing it,
then a dashed empty chip for each slot still free. Four pips beside the
heading say the same thing at a glance, and a palette past the fourth is
drawn red — that is the one sharing the stolen slot. It counts **every
branch** the enter script can take, so a room that branches shows more than
will ever be on screen at once.

In the vanilla ROM, 7 of the 128 rooms already list more than four, up to six
(room `0x09`) — which is consistent with the effect being a real, occasional
glitch rather than something the game rules out.

## Which characters share

90 distinct palettes cover the 134 named characters that have one — seven
have none at all — and **27 of those palettes are shared**. The largest groups:

| Palette | Characters |
|---|---|
| `$90B06B` | Boy, Girl, Man, Woman, Old man, Old woman, Advisor, Alchemy (8 villagers) |
| `$90B6AB` | Aquagoth, Tentacle, Tiny Tentacle ×2 more |
| `$90AFEB` | Child's Pet ×2, Girl, Boy |
| `$90B00B` | Worman, Man, Old woman, Old man |
| `$90BC0B` | Death Spider, Skullclaw, Mosquito, Magmar |
| `$90B76B` | Mechaduster ×2, Gore Grub |
| `$90B5EB` | Mad Monk ×3 |
| `$0000` | the invisible helpers — no palette, no cost |

So a room already holding a Mosquito can take a Magmar, a Skullclaw or a
Death Spider for free, and any number of villagers cost one slot between
them.

## How to check a candidate

`characterPaletteAddress(rom, character)` is the whole test: two characters
with the same value share a slot, and a character whose value already appears
in the room's list is free to add.

## What is not covered

- **When a slot is released:** only when the next new palette needs one. `$90:CE20` then empties 0, 1, 4 and 5 where no
  living character uses them, so dead enemies do not count. `$7E1432` protects 0 and 1 while a two-palette boss has them.
- **Is sprite palette 3 ever idle for a whole room?** An own colour for a second boy could live there only if no
  effect or cursor needs it at that time.
- **The effect palettes.** Which effects take the shared slot, and when, would
  need a trace of casting alchemy in a busy room.
