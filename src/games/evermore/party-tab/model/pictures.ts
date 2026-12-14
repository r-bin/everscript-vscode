// Ownership: what the host sends the page from the ROM (`partyIndex`): bodies, ring icons,
// palettes, and the stage's backdrops. Types only, so the page never imports the host.

import type { IndexedSprite } from '../../../../core/webview/ui/palette-picker';
import type { FormFacts } from './assess';
import type { FormId, Ring } from './setup';

export interface PaletteEntry { index: number; addr: number; addrHex: string; owners: string[]; colors: number[] }
export interface PartyForm extends FormFacts {
    id: FormId;
    charIndex: number;
    category: 'hero' | 'enemy' | 'npc';
    group: 'Party' | 'Creatures' | 'People';
    uri: string;
    tag: string;
    palAddr?: number;
    baseColors?: number[];
    indexed?: IndexedSprite;
}
export interface Scene { uri: string; room: string; width: number; height: number; spotX: number; spotY: number }
/** The Boy's colors 1-11 (BGR555): his own (unarmed), Bad Boy's, and those of each of his palettes (pictures may be drawn in any). */
export interface BoyColorSets { own: number[]; badBoy: number[]; all: number[][] }
export interface PartyIndex {
    forms: PartyForm[];
    rings: Partial<Record<Ring, string>>;
    scenes: (Scene | null)[];
    colors?: BoyColorSets;
    palettes?: PaletteEntry[];
}
