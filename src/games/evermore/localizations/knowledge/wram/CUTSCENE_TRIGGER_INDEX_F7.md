---
addr: 7E24F7
name: CUTSCENE_TRIGGER_INDEX_F7
type: u16
tags: [scripts, cutscene, trigger, dark-forest]
confidence: confirmed
evidence: ["disasm", "cdl", "script: room 0x21's way into the forest writes -6, the Doubles clearing's sides 119 / 169, Timberdrake's clearing 146; room 0x22's enter ($99:C2CA) reads it into temp[1] (v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
The Dark Forest's arrival cell: the room the party leaves writes the forest cell (`temp[1]`) it
arrives from, and room 0x22's enter script (`rom/99c2ca`) starts the maze there. Values: `-6`
from room 0x21 (north of cell 4), `119` from the Doubles clearing's west side (east of cell 118),
`169` from its east side (west of cell 170), `146` from Timberdrake's clearing (north of cell 156).
Read in `$99:C30F`, `$99:C329`.

Previously believed: a cutscene trigger condition / step index word with values {$00,$92,$FA}.
