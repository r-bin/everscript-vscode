# Dynamic Sprite Palette Allocator, Free Slot Search & Slot 4 Stealing

- **ROM Locations**:
  - `sprite_palette_allocator`: `$90:CD80` – `$90:CDAE`
  - `palette_free_slot_search`: `$90:CDAF` – `$90:CE91`
  - `palette_steal_slot_4`: `$90:CE92` – `$90:CEB0`
- **CPU State**: 16-bit A/X (`REP #$30`), Data Bank `$7E` / `$90`
- **WRAM Core Addresses**:
  - `$7E:1278` – `$7E:1287`: the palette address each slot carries, a word per slot 0..7 (CGRAM palettes 8..15).
  - Entity slot offset `+0x24`: Palette assignment index (bits 9..11 in OAM attribute word).

---

## 1. Architectural Role & Palette Virtualization

The Super Nintendo hardware permits only **8 palette groups (palettes 8..15, 16 colors each)** for all on-screen sprites. Secret of Evermore dynamically manages this constrained resource across dozens of active enemies, projectiles, NPCs, and items:

```mermaid
flowchart TD
    Spawn["Entity Spawn Request (Enemy, NPC, Projectile)"] --> Allocator["sprite_palette_allocator ($90:CD80)"]
    Allocator --> MatchCheck["Search Loaded Palettes: palette_free_slot_search ($90:CDAF)"]
    
    MatchCheck --> IsLoaded{"Identical Palette Already in Slot?"}
    IsLoaded -->|Yes| ReuseSlot["Reuse it (slots 4, 5, 0, 1, 2)"]
    IsLoaded -->|No| FindEmpty{"Slot 4, 5, 0 or 1 without a living user?"}
    
    FindEmpty -->|Yes| LoadSlot["Allocate Free Slot -> Queue DMA Upload"]
    FindEmpty -->|No (Exhausted)| StealSlot["palette_steal_slot_4 ($90:CE92)"]

    StealSlot --> EvictLRU["Take slot 2 (byte offset 4), always"]
    EvictLRU --> Overwrite["Overwrite Palette -> Queue DMA Upload"]
    
    ReuseSlot --> Assign["Assign Palette Index (0..7) to Entity Offset +0x24"]
    LoadSlot --> Assign
    Overwrite --> Assign
```

### 1. Dedicated vs Dynamic Palette Slots
The slot table is `$7E:1278`, a word per slot (corrected v0.556.1; this page named other slots and `$7E:0DE0` before).
- **Slots 6 and 7** belong to the Boy and the Dog.
- **Slots 4, 5, 0, 1** are handed out to enemies and people, in this order; **slot 2** is the one that gets stolen.
- **Slot 3** is never handed out here: effects and the target cursor load it ([palettes.md](../../entities/palettes.md)).

### 2. Free Slot Search & Deduplication (`$90:CDAF`)
- Compares the entity's 16-bit palette asset ID against the active entries in `$7E:1278`.
- If an exact match is already loaded, reuses that slot.
- If not loaded, empties the slots no living character uses (`$90:CE20`) and takes the first empty one of 4, 5, 0, 1.

### 3. Slot 4 Stealing & LRU Eviction (`$90:CE92`)
- When a new enemy spawns and these are all in use, the allocator executes `palette_steal_slot_4`.
- Takes byte offset 4, which is slot 2, overwriting its 16 color values in CGRAM shadow RAM and queueing a VBLANK DMA transfer via `$80:8616`.

---

## 2. Disassembly & Annotations

> **Interactive 65816 Assembly**:
> Centralized comments infused at runtime.
> [View in VFS: soe://rom/code/90CD80](soe://rom/code/90CD80?asm=1&c=0)


---

## 3. Reconstructed Clean C Implementation

> **Reconstructed C Decompilation**:
> Source moved to [`reconstructed-c/90/90CD80_palette_allocator.c`](../../../reconstructed-c/90/90CD80_palette_allocator.c).
> [View in VFS: soe://rom/code/90CD80](soe://rom/code/90CD80?c=1&asm=0)

