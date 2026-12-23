---
addr: 91B3A4
size: 62
end: 91B3E1
kind: code
category: 🧠
name: slow_burn_status_tick
title: Slow Burn as a status, damage every 120 ticks ($91:B3A4)
confidence: confirmed
evidence: ["disasm: status $70's tick is $91:B392 (table $91:AE31), which falls into or calls $91:B3A4; ends the status past 1,800 ticks", "disasm: at 120 ($78) in (<$62): lda $2F98,x with x = $3C, Slow Burn's level; asl; +4; damage through $91:B621", "played: tests/debugger/party/own-statuses.test.mts"]
see: ["routines/status_effect_apply.md", "routines/entity_apply_strike_if_not_moving.md"]
tags: ["combat","status-effects","alchemy"]
---
Slow Burn working on as status `$70` of whoever it hit (Y, the character's record). `(<$60)` counts the ticks it has lasted,
`(<$62)` the ticks since the last damage: every 120 it takes 4 + 2 × the formula's level at that moment. The status does not
keep who cast it. The tick starts at `$91:B392`; the last 18 bytes here (`$91:B3D0`) are the next status's tick.
