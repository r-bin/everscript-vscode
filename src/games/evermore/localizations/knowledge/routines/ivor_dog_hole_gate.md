---
addr: 98819B
end: 988214
size: 122
kind: script
category: 📜
name: ivor_dog_hole_gate
title: Ivor Tower Dog hole — may the active character go in?
confidence: confirmed
tags: ["script","vm","door","dog"]
evidence: ["read: listing of $98:819B..$98:8214 (v0.500.0); called first by the hole helper $98:86FD from every Ivor hole step-on trigger in rooms 0x71/0x72 (e.g. step-on #3 $98:87B6)"]
see: [docs/door-randomizer/world-tab-audit.md, src/games/evermore/localizations/knowledge/wram/SCRIPT_SCRATCH_24B3.md, src/games/evermore/localizations/knowledge/routines/ivor_dog_hole_drop.md]
---
Decides whether the active character may drop into an Ivor Tower hole, and returns the verdict
in `$7E:24B3` (named `TRAJECTORY_INITIAL_VY`, here reused as scratch): 1 = refused, 0 = may go.

- Boy active and available: a text box, then he walks back off the hole (`$7E:24B5` = the walk
  direction, ±1); refused.
- Boy unavailable (Dog alone): allowed.
- Dog active while it carries the Queen's key (`QUEEN_S_KEY_ON_DOG`): a text box; refused.
- Otherwise (Dog active): allowed.

The trigger then runs `if (TRAJECTORY_INITIAL_VY) return;`. Because the gate sits in a call and
returns through a cell, no guard on the trigger itself names the Dog — so these holes are
Dog-only, which a door randomizer must not mix with ordinary doors.
