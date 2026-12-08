---
addr: 7E2535
size: 2
kind: var
name: LOOT_TEXT_ARG_0
title: Text formatting argument slot 0 (base of $2535..$2544)
lifetime: room
confidence: confirmed
tags: [dialogue, script]
evidence: ["disasm: window_text_layout_align:60 reads `lda.l $7E2535,x` (X & $000F) to format integer arguments for text windows"]
---
Base word of the text formatting argument slots (`$7E:2535..$7E:2544`), preceding `LOOT_TEXT_ARG_2` (`$2537`) and `LOOT_TEXT_ARG_1` (`$2539`).

Previously believed: `LOOT_TEXT_ARG_ALIGN_PAD` (alignment pad).
