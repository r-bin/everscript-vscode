---
addr: 8EAE59
size: 44
end: 8EAE84
kind: code
category: 🧠
name: ring_menu_check_companion_toggle
title: Check controller button input to switch ring menu between Boy and Dog
confidence: confirmed
tags: [ui, ring-menu, companion, input]
evidence: ["disasm: $8E:AE59 checks ring active flag $05AB, checks alternate character status (XOR 0x01BE) for dead/frozen bits (BIT #$1021), checks the X button in $0104 ($0040; Select is $2000), triggers audio switch $80:8597 and returns action code $0020", "docs/disassembly/ui/ring-menu-icons.md"]
see: [routines/ring_menu_load_category_icons.md, routines/ring_menu_close_and_restore_screen.md, docs/disassembly/ui/ring-menu-icons.md]
---
Checks controller input while the ring menu is open to determine if the player requested switching between the Boy and the Dog:
1. Verifies that the ring menu modal state is quiescent (`$05AB & 1 == 0`).
2. Calculates the companion character's entity status address by XORing current character index `$05A7` with `0x01BE`.
3. Verifies the companion is alive and mobile (`!(status & 0x1021)`).
4. Tests controller press register `$0104` for the X button (`$0040`; Select is `$2000` and does nothing here).
5. Triggers audio effect `$80:8597` and returns switch code `0x0020`.

## Addresses
- Ring Modal Flag: `$7E:05AB`
- Current Character Index: `$7E:05A7`
- Controller Button Press: `$7E:0104`
- UI Sound Trigger: `$80:8597`

The field has the same button at `$8F:CDFA` / `$8F:CF2D` (`RING_FLOWS`). Whoever locks the partner's menu has to close both ways in
(the two-player ROM does, `docs/2p/two-player-mode.md`, v0.556.0).

The change itself is at `$8E:A329` (action code `$0020`): it unwinds to the stack in `$0B1F`, notes the ring in the caller's `+$90`, and at
`$8E:A341` picks the other flow and caller by `$05A7`, then starts at `$8E:A0DE` again. The rings are not filled anew, both characters' were at the open.
