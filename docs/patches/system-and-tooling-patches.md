# System, Input & Tooling Patches

A technical breakdown of system-level enhancements, multiplayer engines, developer utilities, and save architecture for *Secret of Evermore*.

---

## 1. System Patches Overview

Unlike content or stat patches, system patches alter the execution core of the SNES engine:
- **Input Dispatchers & Multiplayer:** Rerouting hardware joypad registers and bypassing AI control.
- **Menu System Modifications:** Swapping control bitmasks and restoring disabled developer rings.
- **Developer Hotkeys & Hooks:** Runtime debug routines injected into extended ROM space.
- **SRAM Save Architecture:** Memory serialization, sanity checking, and comparison tools.

---

## 2. FuSoYa 2-Player Co-Op Architecture

*Why it crashes, proven: [docs/2p/why-soe102-crashes.md](../2p/why-soe102-crashes.md). Full disassembly: [docs/soe-2player-patch-analysis.md](../soe-2player-patch-analysis.md).*

### Architectural Summary
FuSoYa's patch transforms *Secret of Evermore* into a 2-player cooperative action RPG by expanding the ROM to 4.0 MB and installing a custom kernel in Bank `$F0`:

```mermaid
sequenceDiagram
    participant VBlank as SNES VBlank ($C0:847A)
    participant Kernel as FuSoYa 2P Kernel ($F0:0000)
    participant HW as Hardware Joypads ($4218 / $421A)
    participant State as Direct Page State ($F2)
    participant AI as Entity Engine ($CF:D05E / $CF:D0A8)

    VBlank->>Kernel: JSL $F00000
    Kernel->>HW: Read Joypad 1 ($4218) & Joypad 2 ($421A)
    Kernel->>State: Update bitfield $F2 (Player 1/2 control & camera focus)
    Kernel->>VBlank: RTL
    Note over AI: Entity Update Loop
    AI->>State: Check entity ownership ($4FCF / $4F21)
    alt Human Controlled
        AI->>AI: Route to Human Input Handler ($8FCD88 / $8FCECC)
    else Companion AI
        AI->>AI: Route to Vanilla AI ($8FD066 / $8FD0B0)
    end
```

### Key Subsystem Hooks
1. **Joypad Long Jump (`$C0:847A`):**
   Replaces vanilla Joypad 1 reading with `JSL $F00000`. Reads both `$4218` and `$421A` simultaneously, storing pressed and held registers for both controllers.
2. **Master Control Bitfield (`$F2`):**
   Maintains player-character assignment:
   - Bits 0–1: Controller 1 controls Boy / Dog.
   - Bits 2–3: Controller 2 controls Boy / Dog.
   - Bits 4–5: Camera focus belongs to Boy (`$4E89`) / Dog (`$4F37`).
3. **Dynamic Drop-In / Drop-Out:**
   Pressing **START** on either controller claims an available companion or relinquishes control back to AI (`$7E4FCF` or `$7E4F21` set to `$FFFF`).
4. **Ring Menu Isolation:**
   Hooks ring menu loops in Banks `$CC` and `$CD`. Queries `$05A7` to find which entity opened the ring, reads that player's specific trigger register, and clears the consumed input with `TRB` so the second player is not interrupted.

---

## 3. mziab's A and B Button Swap (v1.00)

*Directory: `SoE_ABswap_v100/`*

### Motivation
In standard SNES convention (*Final Fantasy VI*, *Chrono Trigger*, *Super Mario RPG*), **A** confirms and **B** cancels / runs. Evermore inherited *Secret of Mana*'s inverted layout (**B** confirms, **A** runs). While exploration controls could be swapped via the in-game options menu, menu confirm actions remained hardcoded to B.

### Technical Implementation
The patch applies 27 surgical records across the ROM:
1. **Bitmask Swapping in Menu Handlers:**
   Replaces `AND #$8000` (B Button) checks with `AND #$0080` (A Button) across ring menu confirmation and shop selection routines.
2. **Save Game Config Forcing:**
   Patches save file initialization to force Control Config 2 as the default upon loading any save game.
3. **UI Sprite Swapping:**
   Modifies the VRAM tilemap pointers for prompt graphics, replacing the "B" button icon with the "A" button icon on:
   - Save confirmation prompt.
   - Action ring menu options.
   - Alchemy configuration rings.

---

## 4. XaserLE's Debug Menu Rebuild (v1.0–v1.3)

*Directory: `SoE_DebugMenu/`*

### Unlocking the Developer Debug Ring
Square USA left a complete debug ring menu inside the retail ROM but blocked player access by inserting an `RTS` at `$CEA3EA`. XaserLE's patch unblocks this and builds an extended debug suite:

> **Interactive 65816 Assembly**:
> Centralized comments infused at runtime.
> [View in VFS: soe://rom/code/C0847A](soe://rom/code/C0847A?asm=1&c=0)


### High-Level Debug Commands Implemented
1. **Walk Through Walls (No-Clip at `$FE:0330`):**
   Bypasses collision detection routines, allowing free traversal through walls until the ring menu is opened again. Displays an on-screen dialog: *"Clipping off until ring menu opened!"*.
2. **Full Equipment Cheat at `$FE:0400`):**
   - Sets Boy and Dog HP to 999 (`$7E0A35`, `$7E0A7F`) and current HP to 999.
   - Maxes Attack, Defense, Magic Defense, Evade, and Hit to 999.
   - Sets Level to 99 (`$7E0A50`, `$7E0A9A`).
   - Sets 99 of all 35 ingredients (`$7E22FF..$7E2322`).
   - Sets 99 bazooka shells (`$7E2345..$7E2346`).
   - Maxes all currencies to `$FFFFFF` (`$7E0AC6..$7E0AD0`).
   - Maxes all weapon levels to Level 3:99 (`$7E0ADF..$7E0AF9`).
   - Unlocks all alchemy formulas and sets levels to Level 9:99 (`$7E2F52..$7E2FD7`).
   - Grants all charms (`$7E2261`) and 99 of all trade goods (`$7E2517`).

### Combining it with an Everscript build (Patcher, 2026-12-21)
Measured with the Patcher (`src/core/patcher/`) on the US ROM, Debug Menu v1.3 against an Everscript
`everscript.combined.ips`:
- v1.3 grows the ROM to 4 MB with `$00` RLE records over all of `$F0:0000-$FF:FFFF` (1,047,888 bytes of fill that the
  Patcher and `patch:collisions` take out when reading it); its own code is 688 bytes,
  at `$FE:xxxx`, reached by 3 `JSL` hooks in bank `$CE` (the debug ring code).
- The Everscript build also puts code at `$FE:0000`; Autocorrect moves it a bank up (`$FF`), cleanly.
- Left in the game's own bytes, so not autocorrectable: both rewrite text at `$C4:6695-$C4:669F`, and both hook
  `$CE:A439` with a `JSL` to different targets. The build also writes the same hook bytes as v1.3 at
  `$CE:9A86-$CE:9A8B` and `$CE:A3EA` (it carries part of the debug menu): after its code moves to `$FF`, its
  copy of the `$CE:9A89` hook points there and becomes a conflict. Combining them needs a hand merge.
- `$C4:60AB-$C4:7737` (5.7 KB) is plain ASCII text with `$00` separators that the string key table (banks
  `$C0-$C3`) does not point into: menu/debug text read by code. The Patcher's Evermore annotator calls it
  "Text outside the string table" (found by scanning for long printable runs no catalogued region covers).

---

## 5. Everscript Internal ASM Patches & Hooks

The sibling `everscript` engine maintains a suite of modular Asar assembly patches in `patches/*.asm`:

| Patch File | Hook Location | Purpose |
|---|---|---|
| `patches/hotkeys.asm` | `$FE:5000` (`_hook_input`) | In-game controller shortcut engine: detects Start+L, Start+R, or B combos to trigger instant memory dumps (`$28CA..$28E2`) and practice toggles. Starts scripts inside the NMI (hook `$80:84A3`), which corrupts DP `$26-$28` and the run list when the NMI lands mid-update: the cause of its crashes. |
| `hacks/hotkeys/hotkey_hack.asm` | `$F8:0000` (hook `$8C:F134`) | Its replacement: Start / L+Start / R+Start start an everscript function once per press, only while the boy is not halted, from the game's own joypad matcher (`$8C:F121`). Cycle-exact, so vanilla replays stay in sync; `main.evs` shows the name as a subtitle without taking a vanilla string key. |
| `patches/scale_enemies.asm` | Entity spawn handlers | Dynamic monster scaling engine: dynamically adjusts monster HP, attack, defense, and EXP yield to match player level. |
| `patches/scale_boy.asm` | Character init | Player attribute scaling modifier. |
| `patches/auto_save.asm` | Room transition scripts | Hooks room exits to automatically serialize active game state to SRAM without visiting an inn. |
| `patches/room_timer.asm` | Frame loop | Real-time in-game room timer for speedrunning and movement analysis. |
| `patches/five_status_effects_fix.asm` | `$91:B7FA` | Clean 65816 replacement fixing the 5-status slot eviction bug. |

---

## 6. SaveRAM & Memory Tooling

*Directory: `Comparer-SoE-x64/`, `RAMsetta Stone SoE.html`, `sram-doc.txt`*

### SRAM Structure (`sram-doc.txt`)
Secret of Evermore uses 2 KB of battery-backed SRAM (`$70:0000..$70:07FF`), divided into a 2-byte header and four 512-byte save slots:
- `0x0000`: Mono / Stereo audio mode.
- `0x0001`: Last saved slot index (`0x00`, `0x02`, `0x04`, `0x06`).
- `0x0002..0x0201`: Slot 1 (512 bytes).
- `0x0202..0x0401`: Slot 2 (512 bytes).
- `0x0402..0x0601`: Slot 3 (512 bytes).
- `0x0602..0x0801`: Slot 4 (512 bytes).

### The Sanity Check Algorithm
The game prevents loading corrupted save data using a 16-bit additive checksum:
$$\text{Checksum} = \sum_{i=\text{slot} + 0x26}^{\text{slot} + 0x1FF} \text{byte}[i]$$
The calculated 16-bit sum is verified against the stored word at slot offset `+0x0024`. If mismatched, the save slot is flagged invalid and discarded.

### RAMsetta Stone (`RAMsetta Stone SoE.html`)
Created by phonymike, this reference bridges live 24-bit SNES WRAM (`$7E:0000..$7F:FFFF`) with battery save offsets:
- Boy Name: SRAM `+0x26` $\rightarrow$ WRAM `$7E:0000..$7E:0023`
- Boy Level: SRAM `+0x50` $\rightarrow$ WRAM `$7E:0A50`
- Boy Current HP: SRAM `+0x35` $\rightarrow$ WRAM `$7E:0A35`
- Active Alchemy Bitfield: SRAM `+0x158` $\rightarrow$ WRAM `$7E:2258`
- Story Flags Array: SRAM `+0x180` $\rightarrow$ WRAM `$7E:2280..$7E:237F`
This mapping forms the foundation for save editors, runtime radar displays, and SRAM comparison utilities.

---

## 7. MSU-1 CD Audio Streaming Architecture

*Full technical specification, register mapping, and track tables: [docs/msu1/README.md](../msu1/README.md).*

### Architectural Summary
The MSU-1 enhancement patch upgrades *Secret of Evermore* to support streaming CD-quality PCM audio (44.1 kHz 16-bit stereo) via the standard pseudo-coprocessor specification (`$00:2000`–`$00:2007`), eliminating room transition music upload freezes while preserving original SPC700 sound effects.

### Mechanics & Hooks
1. **ROM Footprint:** Expands the clean 3.0 MB FastROM HiROM image to 4.0 MB (`out/soe-msu1.sfc`), claiming Bank `$FE:6000` for the streaming kernel and `$FE:6100` for the 70-track looping table.
2. **Audio Hook (`$8C:828F`):** Intercepts the top-level music loader `play_music_track` via `JML $FE6000` + `NOP`.
3. **Hardware Detection:** Queries `$00:2002`..`$00:2007` for `"S-MSU1"`. If hardware is absent, it immediately falls back via `JML $8C8294` to the vanilla SPC700 music loader.
4. **Missing Track Detection:** Polls `$00:2000` bit 3. If a specific `track-<N>.pcm` file is missing on disk, it gracefully falls back to vanilla music.
5. **ARAM Optimization:** Frees ~24 KB of SPC700 ARAM previously consumed by music samples, enabling all 71 sound effects to fit simultaneously in ARAM without dynamic soundbank swaps.


