---
addr: 8FABED
end: 8FAC62
size: 118
kind: code
category: 🧠
name: talk_to_entity_in_front
title: Talk: find the talkable entity in front of the acting character and start its script
confidence: confirmed
tags: [entities, script-vm, field, talk]
evidence: ["disasm 2026-12-15, whole body (74 instructions to the rts at $8F:AC62): Y = ENTITY ($4C); probe point = its x/y ($1A/$1C) plus a per-facing offset from the tables at $8F:AC63 / $8F:AC73 (index: facing $22); walks the entity list from $3DDF through the next link +$5E; takes the first entity with bit $0040 of +$68 whose y and x lie less than $21 px past the probe point and whose level +$18 matches; then stores its x, y, layer bits ($18 & $30 >> 4) and bit $40 to $2421/$2423/$2425/$2427 and starts its event script (jsl script_start_entity_event_script at $8F:AC5D), carry clear; none found: carry set", "two-player patch: hooks the call at $8F:AC5D so a talk waits while the partner's own script runs (party/field test 'a scene answers to who set it off')"]
see: [routines/script_start_entity_event_script.md, routines/player_b_trigger_search_box_setup.md]
---
The talk search, run for the acting character (`ENTITY`): a point a little in front of it (by its facing) is
tested against every entity in the list from `$3DDF`; the first one flagged talkable (bit `$0040` of `+$68`),
less than 33 px from that point and on the same level, gets its position copied to the words the step-on code
also fills (`$2421`..`$2427`) and its event script started. Returns carry clear when it started one, carry set
when nobody is there.

An earlier, partial read named this a companion leash check; the whole body shows no leash logic.
