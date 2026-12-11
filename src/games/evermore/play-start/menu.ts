// Ownership: what every Evermore build menu offers (the starts and the extras) and how a page's message
// is read back. Pure, no imports: page bundles take it too. The builds themselves: index.ts.

/** A start a tab offers in its build menu. */
export interface StartChoice { id: string; name: string; tip: string }
/** The starts of every build menu, the default first. */
export const PLAY_STARTS: readonly StartChoice[] = [
    { id: 'brian', name: "Brian's room", tip: 'An empty test room, straight after power-on' },
    { id: 'jungle', name: 'Jungle, east', tip: 'Act 1 from the west: weak enemies, no cutscene' },
    { id: 'vanilla', name: 'Vanilla', tip: 'No start written: the intro, or the room the tab starts in' },
];
export type PlayStart = 'brian' | 'jungle' | 'vanilla';
/** What every Evermore build menu offers (core/webview/ui/export-button.ts draws it); a page posts `{ start, ...extras }`. */
export const PLAY_MENU = {
    starts: PLAY_STARTS,
    extras: [
        { id: 'cheats', name: 'Cheat menu', tip: 'Hold L and R in the field: items, levels, money' },
        { id: 'skipIntro', name: 'Start skips the intro', tip: 'Start skips the 1965 intro even without a save, as the game allows with one' },
        { id: 'jaguar', name: 'Jaguar Ring', tip: 'Run from the start: the ring the game hands out in act 1' },
        { id: 'invincible', name: 'Invincible', tip: 'The Boy and the Dog take no damage', off: true },
        { id: 'noclip', name: 'No clip', tip: 'The Boy and the Dog walk through walls', off: true },
        { id: 'atlas', name: 'Atlas glitch', tip: 'Stats overflowed as by the Atlas glitch, with its invincibility', off: true },
    ],
} as const;
/** What a build menu asked for, as the page sends it. */
export interface PlayPick { start: PlayStart; cheats: boolean; skipIntro: boolean; jaguar?: boolean; invincible?: boolean; noclip?: boolean; atlas?: boolean }
/** A page's message read as a pick: Brian's room, the cheat menu, the intro skip and the Jaguar Ring unless it says otherwise; the other held extras only when asked for. */
export function playPick(msg: { readonly [k: string]: unknown }): PlayPick {
    return {
        start: PLAY_STARTS.find((s) => s.id === msg.start)?.id as PlayStart ?? 'brian',
        cheats: msg.cheats !== false, skipIntro: msg.skipIntro !== false, jaguar: msg.jaguar !== false,
        invincible: msg.invincible === true, noclip: msg.noclip === true, atlas: msg.atlas === true,
    };
}
