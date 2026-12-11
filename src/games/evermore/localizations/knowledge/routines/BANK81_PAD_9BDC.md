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

Free space: the first 2,940 bytes are `$57`, and no recording reads them (CDL, 2026-12-10). The Party tab puts its code here, only in
ROMs it builds (`src/games/evermore/party-tab/model/patch.ts`, `EMPTY_ROM`): the two-player mode (`docs/2p/two-player-mode.md`), then the Boy's
colors and bodies (`boy-body.ts`).
