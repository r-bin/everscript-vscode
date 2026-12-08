---
addr: 7E2348
size: 1
kind: var
name: CURRENT_CURRENCY
title: Active currency index (talons, jewels, gold, credits)
lifetime: save
confidence: likely
tags: [currency, system]
evidence: ["disasm: read as current currency index (0, 3, 6, 9: talons, jewels, gold pieces, credits); ammunition counts are $2345-$2347"]
---
Active act currency index (`0` = Talons, `3` = Jewels, `6` = Gold Pieces, `9` = Credits).

Previously believed: `AMMO_RESERVED_2348`.
