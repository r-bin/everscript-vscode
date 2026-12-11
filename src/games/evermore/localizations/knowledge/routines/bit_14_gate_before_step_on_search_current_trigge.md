---
addr: 8FB078
size: 24
end: 8FB08F
kind: code
category: 🧠
name: bit_14_gate_before_step_on_search_current_trigge
title: Gate check: test bit 14 before executing step-on trigger search
confidence: confirmed
tags: [maps, triggers, gate, movement]
evidence: ["disasm: $8F:B06D takes the leader ($0F42), leaves when its +$10 has $0021; here LDA +$3C / BIT #$4000: clear stores $FFFF in $2429, set calls step_on_trigger_search ($8F:ACB1)", "trace: the two-player mode asks the same for both characters, doors open for either (v0.557.0)"]
see: [docs/disassembly/maps/step-triggers.md, routines/step_on_trigger_search.md]
---
Runs once a frame, for the leader only: the AI's character sets off nothing. Bit 14 of `+$3C` says that the cell the character stands on is
marked as having a step-on box. Set: the boxes are searched. Clear: `$7E:2429` becomes `$FFFF`, "in no box". A dead or held leader
(`+$10` `$0021`) skips both, and `$2429` stays.
Full disassembly and clean C reconstruction: `docs/disassembly/maps/step-triggers.md`.

Previously believed: bit 14 of the status word excludes jumping or airborne entities. It is the other way round, and another word.
