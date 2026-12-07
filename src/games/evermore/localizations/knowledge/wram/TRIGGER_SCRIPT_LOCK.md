---
addr: 7E2429
size: 2
kind: var
name: TRIGGER_SCRIPT_LOCK
title: Active step-on trigger script ID
lifetime: room
confidence: verified
tags: [ram.triggers, ram.collision, script-vm]
evidence: ["disasm: $8FACB1 records trigger script ID into $7E2429 via STX $2429 when entering step-on trigger bounding box", "disasm: $8FAD15 CPX $2429 suppresses re-triggering while player stands on the trigger line", "disasm: $8FB083 resets $7E2429 to $FFFF when exiting bit-14 cells"]
see: [docs/map-format/map_collision_mechanics.md, docs/cheats.md]
---
Holds the 16-bit script ID of the currently active step-on trigger. Set by `$8FACB1`
when the player walks into a step-on trigger bounding box on a collision bit-14 (`0x4000`)
metatile. Holds `$FFFF` when the player is not standing on any step-on trigger.
Re-triggering is suppressed while `$7E2429` matches the trigger script ID until the player
leaves bit-14 cells and `$8FB083` resets it to `$FFFF`.


Measured 2026-12-07 (headless snes9x, US; `tools/door-randomizer/walk-emu.mts` `stepForcingStepOn`):
- Writing `$2429 = $FFFF` and putting the character inside a box fires it only if the gate sees bit 14.
  A write to the collision word `+0x3C` before a frame is lost: the frame recomputes it before the gate
  at `$8F:B078` reads it. Patching the gate's `BNE` (`$8F:B07E`) to `BRA` for the frame works.
- For up to 7 frames after the character is moved by a write, the gate does not run for it (room `0x17`).
- During a scene (no control) the gate does not run at all, so no box fires.
