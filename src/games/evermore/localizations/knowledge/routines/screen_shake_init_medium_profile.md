---
addr: 909B3B
size: 29
end: 909B57
kind: code
category: 🎮
name: screen_shake_init_medium_profile
title: Configure medium screen shake effect amplitude parameters ($90:9B3B)
confidence: confirmed
evidence: ["disasm: sets shake flag $14E4 = 1; sets amplitude registers $7E:22FA = $14 and $7E:22FB = $14; clears displacement offsets $2417 and $2419"]
see: []
tags: ["shake","screen","vfx","profile"]
---
Initializes medium screen shake effect profile. Sets active flag `$14E4 = 1`, amplitude factors `$7E:22FA = $14` and `$7E:22FB = $14`, and clears coordinate offset registers `$2417` and `$2419`.

**The two clears miss.** `STZ $2417` / `STZ $2419` are DB-relative, and the game calls this routine with DB $90 (replays 01 and 02, recomp `SOE_HLE_LOG=2`, 2026-12-08). In bank $90, $2417 and $2419 are unmapped, so both stores are dead writes and `$7E:2417`/`$7E:2419` ([CAMERA_WORLD_ORIGIN_X](../wram/CAMERA_WORLD_ORIGIN_X.md)) keep their values (probably meant to be cleared). The heavy profile writes them with long addresses and does reach WRAM. The C reaches them through `soe_io_write16`, as open bus.
