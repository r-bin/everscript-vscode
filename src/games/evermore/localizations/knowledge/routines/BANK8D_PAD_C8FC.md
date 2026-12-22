---
addr: 8DC8FC
end: 8DC8FF
size: 4
kind: data
category: 🧪
name: BANK8D_PAD_C8FC
title: Icon rows of the Alchemy Formulas screen, by ring slot (the first four of nine)
confidence: confirmed
tags: [alchemy, menu, data]
evidence: ["disasm 2026-12-22: read by $8D:C8B8 with X = the ring slot (0-8), low byte only: 152, 138, 124, 110, 96, 82, 68, 54, 40 up to $8D:C904"]
see: ["routines/alchemy_formulas_icons_draw.md"]
---
Nine screen rows, one byte a ring slot: slot 0 at the bottom (152), slot 8 on top (40), 14 pixels apart. Five of them were recorded as
`data_8DC900`. Not padding, as the name says.
