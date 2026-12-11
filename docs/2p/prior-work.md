# How others did it

Described in our own words from the public readmes, change logs and the behaviour of the patched ROMs. No code or tables
are taken from them: none of the repositories states a licence that would allow it.

## Overview

| Project | Players | Player 2 is | Main problems |
|---|---|---|---|
| FuSoYa, *2 Player Edition* 1.02 (2004–2009) | 2 | Boy or dog | Only the camera character can use exits and events; "wrong player" bugs; the crash in [why-soe102-crashes.md](why-soe102-crashes.md) |
| [Casual Run](https://github.com/andrewclunn/Secret-of-Evermore-Casual-Run) 2.5 (2026) | 3 | FuSoYa's mode, plus a third "reflection" of the boy | The reflection has no menus, no spells, no talking; it inherits FuSoYa's crash |
| [A second hero instead of the dog](https://github.com/Silentfan86/SoE-A-second-hero-instead-of-the-dog) beta 1 (2026), on Casual Run 2.0 | 2 | A second boy, living in the dog's slot | HP, defence and experience stay the dog's; people still talk to a dog; cutscenes untested |
| [Souls of Evermore](https://github.com/NumDog/souls-of-evermore) (NumDog, 2026), for the German ROM | 2 | Boy or dog, or Nina once she is in the team | Its notes do not say what player 2 cannot do |
| [2 Player + MSU-1](https://www.zeldix.net/t2129-secret-of-evermore-2-player-msu-1) (Conn, 2021) | 2 | FuSoYa's mode | Merge only |

## FuSoYa's 2 Player Edition

It reads both pads once per frame, remembers which pad owns which character, and answers "which buttons belong to the
character being handled now?" at about 60 places in the game. Start joins and leaves, Select moves the camera.

Problems its readme lists:

- Only the character with the camera can leave a room or start events, and only that one flashes when charged.
- The other character can end up behind an invisible exit after entering some inns and the pyramid.
- The colosseum pushes back whoever talked last, not whoever should be pushed.
- In the pyramid the other character freezes at the first camera switch. Vanilla does that on purpose against its own AI.
- The desert spin locks Select; leaving with Start is the way out.

**The shared cause:** "who is acting" and "who owns the dialog" are one value each for the whole game. When both players
do something in the same tick, the second overwrites the first. Two of its releases only fixed such cases.

Two traps for anyone who merges it: it checks the ROM header at run time. A wrong region word stops the CPU at power-on;
a changed title silently switches pad 2 off. Casual Run 2.0 hit the second one and fixed it in 2.2.

## Casual Run's third player

The third player is not a party member. It is an extra character from the enemy pool, drawn as a blue boy, with its own
copy of HP, weapon and stats. It needs a multitap and the Magic Gourd, walks, attacks and charges, and goes away on every
room change and event.

**Worth copying as an idea:** because no script knows it, no script can break on it. Their list of gaps is our list of
work: enemy spells and status effects on it, weapon experience, palettes in crowded rooms, blocking narrow paths. They
exclude it from spell targets because targeting it froze the game.

## The second hero

Player 2 gets the boy's animations, an own palette, own weapon, own rings and may open chests, while the character stays
the dog for the engine. It takes over saving, following, cutscene walks and revival for free.

**The most useful result of all three:** the dog's slot can carry a second boy without rewriting the scripts. One change
in the place where a script asks "who is the acting character?" was enough to let player 2 loot. The dog returns by
itself in scenes without the boy. Enemies take about a third less damage while player 2 is in the game.

## Souls of Evermore

A large fan mod (8 MB, a patch for the German ROM; closed, no licence stated). **The dog stays.** Nina, Satoshi's daughter, is a *third*
character with a bow, her own HP and level, normally played by the AI.

| Question | What its notes say |
|---|---|
| Two players? | Yes, since v1101: Start on controller 2 plays the Boy or the Dog, or Nina with her bow when she is in the team |
| AI | Nina takes orders: fight freely, or stay and shoot. If the Boy dies, control goes to her |
| Select | Switches without the dog too (v1060) |
| Labels | Its home page is said to show 1P and 2P over the characters and to give player 2's character back to the AI after 10 idle seconds, until Start (from a summary of the page, not checked) |
| Menus, texts, doors and step-on events with two players | Not described |

Ideas for us: the 1P/2P labels, and the idle timeout. (Its German readme, change log and home page, read 2026-12-11; its ROM and code were not looked at.)

## How they handle palettes

Nobody gets more than the SNES's 8 sprite palettes ([who has which](../entities/palettes.md#who-has-which-palette)); each avoids needing one.

| Project | Colours of the extra player | Cost |
|---|---|---|
| FuSoYa | None: Boy and Dog keep theirs | Nothing |
| Casual Run | The blue reflection takes an unused palette, or the Boy's colours when none is free | Enemies may have one less; its readme calls crowded rooms untested |
| The second hero | His own, in the Dog's palette, since he replaces the Dog. Checked every frame | Nothing; its notes list a moment in Dog colours when he falls |
| Ours | The Boy's or a creature's colours in the Boy's and the Dog's palettes | Nothing |

(Their public readmes, read 2026-12-11; not measured in their ROMs.)

## Crash reports from players

There are few, and none names a cause.

| Report | What happened | Cause |
|---|---|---|
| [sdc-forum.de, March 2025](https://www.sdc-forum.de/threads/secret-of-evermore-softlock-beim-2-spieler-romhack.73216/) | Freeze at the swamp boss while it attacked and new wisps appeared; music kept playing; fine on the retry | Unknown. Music that plays on fits a stopped CPU. See [why-soe102-crashes.md](why-soe102-crashes.md) |
| [zeldix.net, January 2021](https://www.zeldix.net/t2129-secret-of-evermore-2-player-msu-1) | Black screen at the start | Wrong ROM or header; the right one worked |

Not readable when checked: the romhacking.net page (refused) and two ZSNES board threads about freezes at "the sand
place" (offline), so it is unknown whether those were about the patch. The [LaunchBox page](https://gamesdb.launchbox-app.com/games/details/133244-secret-of-evermore-2-player-edition) has no reports.
