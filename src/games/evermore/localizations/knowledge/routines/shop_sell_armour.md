---
addr: 8E8FD0
size: 144
end: 8E905F
kind: code
category: 🏪
name: shop_sell_armour
title: A shop buys a piece of armour from the party
confidence: confirmed
tags: [shop, armor, money, ring-menu]
evidence: ["disasm: X = the ring item's index ($8E:0006,x) = 2·armour; its record from $C4:3894,x is compared with the four worn words $0AC0, $0AC2, $0AC4, $0ABE; worn and fewer than 2 owned ($231C + X/2): sets RING_FLAGS bit $40 and leaves by $8E:AD67; else adds the price $0BF5 to the purse $0AC6 + $2348, plays sound $43 and prints the new sum", "the count itself drops in the tail, $8E:9060; the ring's list is rebuilt when it reaches 0"]
see: [routines/consumable_item_satchel_deduct.md, routines/ring_menu_gear_toggle_equip.md, docs/2p/per-boy-data.md]
---
The sell side of an armour shop. The last piece of a kind that is worn is not bought. The price goes into the act's purse.
It has nothing to do with quantities or with weapon experience, as earlier notes on this address and on `$8E:9000` said:
`$0AC6` and `$0AC8` are the purse, `$0ABE`-`$0AC4` the worn armour.
