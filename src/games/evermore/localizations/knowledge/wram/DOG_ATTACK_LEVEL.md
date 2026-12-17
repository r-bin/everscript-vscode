---
addr: $7E:0B07
name: DOG_ATTACK_LEVEL
type: u16
tags: [dog, combat]
confidence: confirmed
evidence: ["disasm: $8F:97C0 (combat_kill_milestone_event_trigger, called by the Dog's kill XP proc $8F:B77D) loads it, stops at $0300 (cmp #$0300 / bpl), adds 2 a kill, and when the high byte changes writes (value & $FF00) << 2 to $0A9C (DOG_STATS +$2C, the charge maximum) and queues the level-up text script $8F:9801 with '0' + the level", "measure: the Party tab's God mode writes $0300 and $0C00 as that level-up does (tests/debugger/play-start.test.mts, 2026-12-17)"]
see: [routines/combat_kill_milestone_event_trigger.md, knowledge/wram/DOG_STATS.md, knowledge/wram/LEVEL_FIST.md]
---
The Dog's attack level, kept like the Boy's weapon levels (`$0ADD + 2·weapon`, which it follows): the level in the
high byte (1 to 3, `$0100` at a new game), the progress in the low byte. Each kill adds 2, so 128 kills a level; at
`$0300` it stops counting. A level-up also sets the Dog's charge maximum (`$0A9C`) to four times the word's high
byte. Earlier entries called this word the Boy's charge capacity; the code says otherwise.
