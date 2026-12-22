---
addr: $7E:1434
name: PENDING_TALK_TARGET_PTR
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm: $8F:935E `ldx EQUIPPED_WEAPON : cpx $1434 : beq : stx $1434 : jml $8F81C9`", "test: tests/debugger/party/boy-body.test.mts"]
---
The weapon whose record the Boy has loaded (index × 2, 0 = unarmed, `$FFFF` = load again). The per-tick check `$8F:92EF`
compares it with `EQUIPPED_WEAPON` and loads the weapon's animations and colors when they differ; equipping writes `$FFFF`.

The name is wrong (it once was read as the NPC being talked to) and stays until the next WRAM name pass.
