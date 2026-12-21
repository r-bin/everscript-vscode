---
addr: 8DB492
end: 8DB4F9
size: 104
kind: code
category: 💾
name: load_saved_game
title: Load path: load the chosen save and set up the field
confidence: likely
tags: [save, sram]
evidence: ["disasm 2026-12-21: entered by `jml $8DB492` from main_loop_entry ($80:8C6C); keeps a bit of $22EB, calls $80:8D4D, sets $238F, then the setup calls ($8D:A07F, $8F:B1AC, $8F:803C, $8E:9A86, $8C:9DE7, $91:CC15, $8C:AB10), loads the slot (`jsl save_slot_load` at $8D:B4DD), copies DOG_FORM_INDEX to DOG_FORM_REQUEST and WEAPON to WEAPON_REQUEST, and leaves by `jml $8EE4E2`", "previously listed as padding (kind: padding): it is code, every byte runs"]
---
The load path of a saved game: sets up the field, loads the chosen slot (`save_slot_load`, `$8D:B4FA`, the call at `$8D:B4DD`),
then asks for the saved Dog form and weapon to be applied as the first room loads (`DOG_FORM_REQUEST`, `WEAPON_REQUEST`). The session
start (`gameplay_session_subsystems_init`, from `$80:8C74`) runs after it. The Party tab's two-boys code hooks the slot load
(`second_load`, docs/2p/two-player-mode.md). Previously listed as alignment padding, wrongly.
