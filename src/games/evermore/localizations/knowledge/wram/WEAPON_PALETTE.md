---
addr: $7E:23CD
name: WEAPON_PALETTE
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm: $8F:8246 / $8F:9342 `lda $23CD : beq : clc : adc #$A7CB : sta $0A2F`", "test: tests/debugger/party/boy-body.test.mts"]
---
A room's own colors for the Boy: 0 = his weapon's palette (unarmed `$AD0B`); otherwise the palette at bank `$90`,
this value + `$A7CB`. Read by `$8F:81C9` (armed) and `$8F:92EF` (unarmed), cleared on every room load, set by the script
`$92:D8E9`, which then asks for the held weapon again (`$2441`) so the colors load.

Previously believed: a CGRAM byte offset; the code adds it to a ROM address.
