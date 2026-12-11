---
addr: 80B5B6
size: 373
end: 80B72A
kind: code
name: enable_nmi_and_enter_frame_loop
title: Enable NMI and auto-joypad, then run the first frames
confidence: likely
tags: [engine, nmi]
evidence: ["disasm: PEA $0000, then $4200 = $81 and its mirror $0E6B = $81, JSL wait_for_frame_and_prep_input_filter, JSL $80:B506, $0106 = $0080 (CDL export)", "MesenCE 2.2.1, power-on, 2026-10-30: called from the reset code at $80:81F3; its $4200 write lands at V=226, inside vblank, so the first NMI fires at once (V=226, not 225)"]
see: [src/games/evermore/localizations/knowledge/routines/reset_handler.md, knowledge/wram/PPU_FRAME_COUNTER_LOW.md]
---
The reset code's last step. Because NMI is switched on just after vblank began, hardware fires the first
NMI immediately; an emulator that only delivers NMI at the start of vblank misses it and runs one NMI
behind from then on (SecretOfEvermoreRecomp docs/imperfections/late-nmi.md).

## Which buttons skip the logo
The word it pushes (`PEA $0000` here, `PEA $F0F0` from `title_screen_push_f0f0_and_fade` on the soft-reset path) is
popped into the abort mask `$0E69` ($80:B5E8) that `poll_title_input_and_signal_abort` tests: after power-on no button
skips the logo, after a soft reset A, B, X, Y, Select and Start do. It also decides whether the held buttons are
acknowledged first (`PLX : PHX : BEQ`). Not tied to a save: the save gate of the intro skip is in room `0x31`
(`GAMEPLAY_FLAGS_22EA` bit `0x04`).
