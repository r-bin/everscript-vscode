---
addr: $7E:0B3B
name: ACTIVE_SAVE_SLOT
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
SRAM save slot, as slot·2 (0, 2, 4, 6: an index into the slot base table $C4:599A); read from battery RAM $30:6001 at boot (and #7).
