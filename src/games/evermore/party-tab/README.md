# party-tab/ — Party tab

The radar panel's **Party** tab, an experiment: sketch a party and see it. How many players, which
role each has, the body each wears per act, what every pad button does, and which ring menus each may
open. It is a sketch only: no ROM is changed. The research behind the co-op part is in
[docs/2p/](../../../../docs/2p/README.md).

| Part | What |
|---|---|
| Header | Players 1-4 · Start from (presets: Vanilla, Boy and Dog co-op, Two boys, Creature Dog, Four players) with Undo · Copy JSON |
| Stage | The party at 2x in a real room of the picked act. Click one to select it |
| Board | Rows are party members, columns are acts; each cell is the body worn there. With one player the second row is the AI partner |
| What this would take | One note per difference from vanilla: in the game / table change / new code / won't play |
| Inspector | **Character** (role, body in the picked act, search by name or `#id`, Use in every act), **Buttons** (pad drawing and one list per button), **Ring Menus** (six menus on a ring; click to allow or lock) |

**Role and body are apart.** The role (Boy or Dog) is what the scripts see: who talks, loots, sniffs.
The body is a look: the Boy, one of the Dog's six forms, or any character record.

| File | Role |
|---|---|
| `index.ts` | Public API |
| `model/setup.ts` | The setup, vanilla defaults, presets, and `readSetup` for a stored one |
| `model/assess.ts` | The notes |
| `model/pictures.ts` | Types of what the host sends |
| `host.ts` | `partyInit` / `partySave` / `partyCopy`: pictures from the ROM, the setup kept in the extension's storage |
| `scenes.ts` | The stage's backdrops: one room and spot per act |
| `render-party-tab.ts`, `webview/` | Pane scaffold; the page (`party-tab.dom.ts` state and events, `party-view.dom.ts` HTML) |

## What vanilla does, and where it is written down

| Default | Evidence |
|---|---|
| A Dog form per act | `knowledge/wram/DOG_FORM_REQUEST.md`, `knowledge/routines/dog_load_form.md` |
| B attacks and talks, A runs (Configuration 1) | `knowledge/wram/ACTION_BUTTON.md`, `RUN_BUTTON.md`, `CONTROL_CONFIGURATION.md` |
| Y opens the own ring, X the partner's, whoever is controlled | `$8F:CDDD` (Boy), `$8F:CF10` (Dog): they test `$4000` and `$0040` of `$0104` |
| L or R sends the Dog to the sniff spot | `$8F:D018` (`knowledge/routines/ai_companion_dog.md`) |
| Select switches the character | `knowledge/routines/select_switch_character.md` |
| The Boy's rings; the Dog has only options, with the collar behind Equipment | `knowledge/routines/RING_FLOWS.md` |

Pads 2 and up (Start joins, swaps and leaves; no partner ring; no L/R) follow `docs/2p/features.md`.
Call Beads are an item in vanilla, not a ring of their own; here they can be locked separately.
