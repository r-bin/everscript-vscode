---
addr: 8FAC84
size: 45
end: 8FACB0
kind: code
category: 🗺️
name: player_b_trigger_search_box_setup
title: Player interaction search box projector for B-button triggers ($8F:AC84)
confidence: confirmed
evidence: ["disasm: reads player coordinates +$1A,Y and +$1C,Y into DP $46/$48; sets probe distance $12 = $0010 (16 px); reads facing direction +$22,Y and calls direction vector handler at ($C3FF,X); loads trigger table pointer from $1069/$106A into DP $26..$27; jumps to trigger scanner $8F:ACCE; caller: $8F:CE43", "disasm 2026-12-15: entry is ldy $4C : lda $001A,y, 5 bytes, nothing pushed; JSL callers $8F:CE49 and $8F:CF7B (B in the Boy's and the Dog's control code); the two-player patch hooks the entry"]
see: [routines/scan_room_triggers.md, routines/b_button_bit_15_search_b_triggers_else_swing.md]
tags: [triggers, interaction, player, input]
---
Projects a 16-pixel interaction box in front of the player character when pressing the B button to detect NPC dialogue and interactive objects. Copies player position into `$46`/`$48`, projects 16 pixels forward using facing direction vector table at `($C3FF,X)`, prepares map trigger descriptors from `$1067..$106A`, and branches to trigger cell evaluation routine `$8F:ACCE`.
