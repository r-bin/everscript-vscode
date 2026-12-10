// Ownership: what the host sends the page from the ROM (`partyIndex`): bodies, ring icons and the
// stage's backdrops. Types only, so the page never imports the host.

import type { FormFacts } from './assess';
import type { FormId, Ring } from './setup';

export interface PartyForm extends FormFacts { id: FormId; group: 'Party' | 'Creatures' | 'People'; uri: string; tag: string }
export interface Scene { uri: string; room: string }
export interface PartyIndex { forms: PartyForm[]; rings: Partial<Record<Ring, string>>; scenes: (Scene | null)[] }
