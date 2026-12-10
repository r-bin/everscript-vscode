---
addr: 819BDC
end: 81A75B
size: 2944
kind: padding
category: ⚙️
name: BANK81_PAD_9BDC
title: Bank $81 alignment padding ($9BDC)
confidence: confirmed
tags: ["unused","padding"]
evidence: ["ROM alignment gap preceding asset_81a75c_per_song_tables in Bank $81"]
---

Free space: the first 2,940 bytes are `$57`, and no recording reads them (CDL, 2026-12-10). The Party tab puts the Boy's
colors here (`src/games/evermore/party-tab/model/rom.ts`, `BOY_COLORS`)
and, from `$81:9CDC`, the two-player code (`two-players.ts`, `TWO_PLAYERS`; `docs/2p/two-player-mode.md`). Both are there only in ROMs the tab builds.
