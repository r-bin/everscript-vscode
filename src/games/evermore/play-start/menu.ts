// Ownership: what every Evermore build menu offers (the starts and the extras) and how a page's message
// is read back. Pure, no imports: page bundles take it too. The builds themselves: index.ts.

/** A start a tab offers in its build menu. */
export interface StartChoice { id: string; name: string; tip: string }
/** The starts of every build menu, the default first. */
export const PLAY_STARTS: readonly StartChoice[] = [
    { id: 'vanilla', name: 'Vanilla', tip: 'No start written: the intro, or the room the tab starts in' },
    { id: 'brian', name: "Brian's room", tip: 'An empty test room, straight after power-on' },
    { id: 'jungle', name: 'Jungle, east', tip: 'Act 1 from the west: weak enemies, no cutscene' },
    { id: 'blimp', name: "Blimp's cave, outside", tip: "Act 2: Crustacia's east shore, walked into from the west as from Crustacia's outside; the Boy alone, the Dog left out (the room parks him in its top-left corner); Blimp's cave is on this shore" },
    { id: 'crustaciaWest', name: 'West of Crustacia', tip: "Act 2: walked into from the east as from Crustacia's outside, with the Dog; the broken bridge only the Dog can leap is just ahead" },
];
export type PlayStart = 'brian' | 'jungle' | 'blimp' | 'crustaciaWest' | 'vanilla';
/** What every Evermore build menu offers (core/webview/ui/export-button.ts draws it); a page posts `{ start, ...extras }`. */
export const PLAY_MENU = {
    starts: PLAY_STARTS,
    extras: [
        { id: 'cheats', name: 'Cheat menu', tip: 'Hold L and R in the field: items, levels, money', off: true },
        { id: 'skipIntro', name: 'Start skips the intro', tip: 'Start skips the 1965 intro even without a save, as the game allows with one', off: true },
        { id: 'jaguar', name: 'Jaguar Ring', tip: 'Run from the start: the ring the game hands out in act 1', off: true },
        { id: 'invincible', name: 'Invincible', tip: 'The Boy and the Dog take no damage', off: true },
        { id: 'noclip', name: 'No clip', tip: 'The Boy and the Dog walk through walls', off: true },
        { id: 'noclipL', name: 'Hold L: no clip', tip: 'The Boy and the Dog walk through walls while L is held, on either controller; let go on open ground, or hold L again to get out', off: true },
        { id: 'atlas', name: 'Atlas glitch', tip: 'Stats overflowed as by the Atlas glitch, with its invincibility', off: true },
        { id: 'god', name: 'God mode', tip: "Everything from the start: every weapon at its top level, all alchemy at level 9, every item, ingredient and armour, all charms (not the key items), 666,666 of each money, the Boy and the Dog at level 99, the Dog's attack at level 3", off: true },
        { id: 'startAlchemy', name: 'Alchemy selection', group: 'Start button', tip: "Start in the field opens the alchemists' formula selection, as an alchemist's talk does, for the character whose player pressed it: with two players, player 2's Start opens it for player 2, and with two boys on his own ring. Start then no longer takes the camera", off: true },
    ],
} as const;
/** What a build menu asked for, as the page sends it. */
export interface PlayPick { start: PlayStart; cheats: boolean; skipIntro: boolean; jaguar?: boolean; invincible?: boolean; noclip?: boolean; noclipL?: boolean; atlas?: boolean; god?: boolean; startAlchemy?: boolean }
/** A page's message read as a pick: Vanilla unless it says otherwise; every extra (all cheats) only when asked for. */
export function playPick(msg: { readonly [k: string]: unknown }): PlayPick {
    return {
        start: PLAY_STARTS.find((s) => s.id === msg.start)?.id as PlayStart ?? 'vanilla',
        cheats: msg.cheats === true, skipIntro: msg.skipIntro === true, jaguar: msg.jaguar === true,
        invincible: msg.invincible === true, noclip: msg.noclip === true, noclipL: msg.noclipL === true, atlas: msg.atlas === true, god: msg.god === true,
        startAlchemy: msg.startAlchemy === true,
    };
}
