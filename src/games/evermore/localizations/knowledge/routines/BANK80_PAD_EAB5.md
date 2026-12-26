---
addr: 80EAB5
end: 80EC92
size: 478
kind: table
category: 📋
name: BANK80_PAD_EAB5
title: Not free, despite the name: the level rows of the Mode 7 horizon seam table ($EAB5)
confidence: confirmed
tags: ["mode7"]
evidence: ["disasm: mode7_flight_hud_indicator_oam_formatter indexes $80:EA93,X up to $80:EC72", "CDL: all 478 bytes are read as data (checked 2026-12-26)"]
---

Part of row 0 of the horizon seam's roll table (`$80:EA93`), 478 bytes of `$8C`. Previously believed: alignment padding. Never put code here: the flight reads it.
