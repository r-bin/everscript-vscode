---
addr: 7E2463
size: 2
kind: var
name: MARKET_ITEM_ID
title: Market commodity index passed to market dialogue routines
lifetime: room
confidence: confirmed
tags: [scripts, market, dialogue]
evidence: ["script: written in 62 market stall triggers in Nobilia (0x0A) and Ivor Tower (0x7B) with values 0..0x21", "disasm: read by $92:CDB3 and $92:CDBE via $92:CDCA"]
see: [routines/market_dialogue_not_enough_items.md, routines/market_dialogue_received_item.md, routines/market_dialogue_print_commodity_name.md]
---
Market commodity / trading item index (`0..0x21`) passed to common market vendor dialogue routines (`$92:CDB3`, `$92:CDBE`, `$92:CDCA`).

Previously believed: `DIALOGUE_TEMP_ARG_0`.
