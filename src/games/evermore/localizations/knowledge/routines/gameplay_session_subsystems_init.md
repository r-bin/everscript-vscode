---
addr: 808CC9
size: 132
end: 808D4C
kind: code
category: ⚙️
name: gameplay_session_subsystems_init
title: Gameplay session and engine subsystems initializer
confidence: likely
tags: [engine, init, session, subsystems, wram]
evidence: ["disasm: called from main_loop_entry ($80:8B66) and game load entry ($80:B394); preserves gameplay mode flags $7E:22E9-$7E:22EB; calls $80:8D4D (WRAM buffer init), $8C:CE2A (script VM reset), $8D:A07F (menu init), $8F:B1AC (combat tables), $8F:803C (party state), $8E:9A86 (shop tables), and $91:CC15 (map triggers); unfreezes field with STZ $143C (REA dossier 0x808cc9)", "disasm 2026-12-15: entry is jsl init_entity_pool (4 bytes); its JSL calls are at $80:8C74 (in main_loop_entry) and $80:B3A0 (in the game load entry); its zero-fill ($80:8D4D) covers $7E:2258..2558 only, so RAM a patch keeps elsewhere survives a load; the two-player patch hooks the entry to let player 2 go"]
---
Master initialization routine for starting a new game or resuming a loaded save session, initializing memory buffers, script VM state, combat tables, inventory structures, and map trigger systems.
