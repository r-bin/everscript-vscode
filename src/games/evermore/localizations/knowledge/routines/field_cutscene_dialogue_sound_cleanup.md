---
addr: 8F89A3
size: 207
end: 8F8A71
kind: code
category: ⚙️
name: field_cutscene_dialogue_sound_cleanup
title: The field HUD's frame step (show or blank the HUD, the meter words, redraw, the two charge gauges)
confidence: confirmed
tags: [hud, field]
evidence: ["disasm $8F:89A3-$8A71: PEA $7E7E; $0B29 bits 0-3 by BIT/TSB/TRB; $2261 bits 1 and 0; $0561/$051D = $0B, $13 or 3; JSL $8F:87FE; JSL $8F:8A72 with Y = $0F3E / $0F40; the HUD-off path DP $02-$08 and $8C:AFE6, $8C:AFD0", "reconstructed-c/8F/8F89A3_field_cutscene_dialogue_sound_cleanup.c: G1 33/33 real (one more state waits on the NMI in the harness), 384/384 fuzzed, walk-check on every state (2026-12-08)", "callers (from the old entry): field_cutscene_freeze_init_and_entities_deactivate ($8E:E124), per_frame_field_tick ($8E:E41E)"]
see: [routines/field_hud_meters_refresh_and_reactivate.md, routines/hud_stamina_meter_recharge_step.md]
---
The old name says sound, but no sound code runs here. This is the field HUD's frame step, run with DB = `$7E`. It works
on the HUD flags `$0B29`:

- **Bit 0 clear (HUD off).** When bit 1 (drawn) is set, it is cleared and the HUD rows are blanked: DP `$02..$08` = 3,
  `$18`, `$1C`, 4, then `$8C:AFE6` and `$8C:AFD0` with DB = `$8F`. The VRAM queue that the blanking goes through
  (`$80:8650`) can wait on the NMI.
- **Bit 0 set (HUD on).** It updates two words, first for `$2261` bit 1, then for bit 0:
  - The word is `$0561` for bit 1 and `$051D` for bit 0.
  - The first frame the bit is seen, the word is `$0B`. Flag 4 (bit 1) or 8 (bit 0) is then set in `$0B29` by TSB,
    and bit 1 is cleared so the HUD redraws.
  - Otherwise the word is `$13` (bit 1) or 3 (bit 0), and flag 4 or 8 is cleared. If that flag was set, bit 1 is also
    cleared to redraw.
- **Redraw.** Bit 1 is set by TSB. If it was clear, `$8F:87FE` redraws the meters.
- **The charge gauges.** `$8F:8A72` (with Y = the record) runs for `$0F3E` (the Boy) when it exists and `$2261` bit 1
  is 0, then for `$0F40` (the Dog) when it exists and bit 0 is 0.

Not settled: which meter word is whose. `$0561` goes with bit 1, which also gates the Boy's gauge, but its WRAM name
says Dog.
