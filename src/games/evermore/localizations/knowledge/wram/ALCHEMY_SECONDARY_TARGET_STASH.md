---
addr: 7E15D4
size: 2
kind: var
name: ALCHEMY_SECONDARY_TARGET_STASH
title: Stashed secondary alchemy target entity index
lifetime: room
confidence: confirmed
tags: [alchemy, entity]
evidence: ["disasm: alchemy_save_secondary_target_to_15d4 ($91:9F07) and alchemy_restore_secondary_target_from_15d4 save/restore entity +$30 through $15D4"]
---
Global stash for a secondary alchemy target entity index (`$7E:15D4`), saved and restored around multi-target alchemy animation steps.

Previously believed: `BG_TILEMAP_UPLOAD_ALIGN_PAD` (alignment pad).
