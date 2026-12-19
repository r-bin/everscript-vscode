---
addr: $7E:1278
name: SPRITE_PALETTES
type: array
tags: [sprites, palettes]
confidence: likely
evidence: ["disasm: boy_load_weapon ($8F:8258) and the unarmed path ($8F:9353) store the Boy's palette to $1278+$0C, dog_load_form ($8F:9526) the Dog's to $1278+$0E, each right before jsl load_sprite_palette ($90:CF3A) with that X", "emulator (v0.584.0, Party tab two boys): a palette written to +$0E and loaded so colours the Dog's place"]
---
A word per sprite palette slot: the palette (in bank `$90`) that `load_sprite_palette` loads into it, with X = the slot's offset.
The Boy's slot is `+$0C`, the Dog's `+$0E` (`SPRITE_SLOT_BOY`, `SPRITE_SLOT_DOG` in play-start `evermore-ram.asm`). Other
slots not read yet; slot k is the word at +2k (palette 3 at +6: PALETTE_CYCLE_STEP_2).
