---
addr: 8FD988
size: 51
end: 8FD9BA
kind: code
category: 🧠
name: ai_keep_going
title: Keep going: follow a set path, or return to re-plan after hitting something
confidence: likely
tags: [entities, ai]
evidence: ["disasm: decompiled in full (v0.342.0): +$6A ≥ 0 → follow the path and leave the behaviour; else leave unless +$12 bit 0 and +$0E ≥ 20, then return to the caller"]
see: [docs/entities/ai-behaviours.md]
---
Keep going: follow a set path, or return to re-plan after hitting something.

How it leaves the behaviour: it is reached by `JSR` from the behaviour routine (`ai_wander`, the companion and enemy
state machines), and its `PLA` drops that 2-byte return frame. The `JML` to `entity_anim_set_walk` then makes that
routine's `RTL` return from the behaviour itself, to whoever `JSL`ed it (`entity_gravity_and_ground_contact_tick`,
`$8F:B05D`). The `PLA; RTL` at `$8F:D9B8` leaves the same way; only the `RTS` at `$8F:D9BA` returns to the behaviour.
A host that pairs calls with returns (the recomp, C bindings) has to treat that `RTL` as non-local (found 2026-12-08:
the C binding of `entity_anim_set_walk` returned into `ai_wander` and desynced a raptor replay).
