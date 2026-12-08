---
addr: 7E0CB3
size: 2
kind: var
name: SCRIPT_TEXT_WINDOW_ACTIVE
title: Active script text window counter/flag
lifetime: room
confidence: confirmed
tags: [dialogue, script]
evidence: ["disasm: incremented by initialize_script_text_window, zeroed by clear_script_text_window, read by per_frame_field_tick"]
---
Active script text window counter/flag (`$7E:0CB3`). Incremented when a script text window opens and cleared to `0` when it closes.

Previously believed: `RING_MENU_ALCH_ALIGN_PAD` (alignment pad).
