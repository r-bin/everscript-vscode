# What the mode should offer

The design, for up to four players. What is built, and how it differs: [two-player-mode.md](two-player-mode.md). Not built: the group
camera, HP as a percentage, enemy HP, players 3 and 4.

## Which characters?

| Step | Players | Why this order |
|---|---|---|
| 1 | Boy + dog | Both exist, all scripts know them. Everything else needs this to be stable |
| 2 | Boy + second boy in the dog's place | Shown to work by the [second hero patch](prior-work.md#the-second-hero). Scripts still see "the dog" |
| 3 | 3–4 players: extra boys | New characters no script knows, so they are hidden in cutscenes. Needs a multitap |
| 4 | Enemies or guests from other games | Every one needs its own attack, stats and palette. See the [plan](../plans/multiplayer-mod.md) §9 |

"Anything + anything" is therefore the last step, not the first. Dog + dog adds little and is not planned.

Scripts set the limit: in the 3,288 decoded scripts, `boy` appears about 3,000 times and `dog` about 2,350 times. They also
wait for them: 443 times for the boy, 310 times for the dog.

## Start and Select

Using Start to switch between boy and dog is a good idea for pads 2 and up, if joining and leaving share the button:

| Pad | Input | Effect |
|---|---|---|
| Not in the game | Start | Join |
| 2 and up, in the game | Tap Start | Swap boy/dog (from step 2) |
| 2 and up, in the game | Hold Start for 1 second | Leave; the AI takes over |
| 1 | Start | As in vanilla |
| Any, in the game | Select | Take the camera |

- Swap only when the character stands free: no attack, no ring, no dialog, no cutscene. Otherwise a swap could skip a
  cooldown or break a script that waits.
- Keep HP as a percentage on a swap, so it is not a free heal.
- In rooms without the boy, player 2 becomes the dog automatically.
- A character that a script has stopped ignores its pad.

This replaces the ring picker in the plan §4 until there are more than two choices.

## Camera

One player is the **leader**. The camera, exits and step-on events follow the leader, as in vanilla.

The engine can already follow a second character (`$7E:143A`), but that is no group camera. Measured: as soon as the
two are too far apart, the second one wins completely and the first leaves the screen (boy 240 pixels below the dog: the
dog stays in view, the boy is 120 pixels below the screen edge). So:

1. Aim at the middle between all players. **Built** for two, on in Default ([two-player-mode.md](two-player-mode.md#the-camera)).
2. Limit that so the leader always stays in view. **Built.**
3. Others may leave the screen. Not built: after a few seconds, or when the leader changes rooms, they are pulled to the leader.

A hard stop at the screen edge, as in Mana, stays an option.

**On entering a room** all players stand where the leader stands and ignore triggers for a few frames. That removes the
"trapped behind an invisible exit" problem.

## Who may loot and interact?

| Action | Default (vanilla rules) | Option "everyone" |
|---|---|---|
| Open chests and pots, talk to people | Any boy | Any player |
| Sniff out ingredients | Dog only | Dog only |
| Exits, step-on events | Leader | Leader |
| Switches and pressure plates | As the room's script says | same |

**Why this is cheap:** the engine lets either character trigger things. The *scripts* ask "is the acting character the
boy?" (86 places) or "the dog?" (34 and more). Changing the answer to that one question for a second boy opens chests and
conversations for that player.

**Why not "everyone" by default:** some scripts have separate text and effects for the dog, and some puzzles need the
dog to be the dog. Those tests must keep the true answer.

More rules:

- The player who starts a dialog owns it. Other pads can neither skip nor answer it.
- Scenes nobody started belong to the leader.
- Two players pressing in the same tick: one trigger runs, the other waits for the next tick.
- Loot goes into the shared bag. With [own bags](two-boys.md) it goes to whoever opened the chest; key items stay shared.

## Difficulty

Two humans hit more often than one human and an AI. Offer enemy HP ×1, ×1.5 and ×2, default ×1. The second hero patch
settled at about ×1.5 by lowering damage, which avoids touching enemy records.
