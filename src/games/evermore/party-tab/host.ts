// Ownership: the Party tab's host side: the bodies, ring icons and backdrops of the user's ROM, and
// keeping the setup. No VS Code dependency: everything from outside is injected by radar-open.ts.
//
//   page -> partyInit             host -> partyIndex { setup, rom, forms, rings, scenes, colors }
//   page -> partySave { setup }   host keeps it (read back through `readSetup`)
//   page -> partyCopy { setup }   host -> partyCopied
//   page -> partyPlay { setup, act, target, start, cheats }   host -> partyPlayed { report, saved, target } | { error, target }
//
// State owned: `_cache` (the pictures, for one ROM buffer).

import { readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../../../platform/source-dir';
import * as maps from '../maps';
import { DOG_FORMS, readSetup, ACTS } from './model/setup';
import type { Ring } from './model/setup';
import { FORM_ANIMATIONS } from './model/assess';
import type { PartyForm, PartyIndex } from './model/pictures';
import { boyColorSets, buildPartyRom } from './model/rom';
import type { PartyAsm } from './model/rom';
import { cheatMenu } from '../play-start/host';
import { playPick } from '../play-start/menu';
import { exportTargetOf } from '../../../core/webview/ui/export-button';
import type { ExportTarget } from '../../../core/webview/ui/export-button';
import { journaled } from '../../../platform/snes/patch-journal';
import { evermoreAsar, evermoreHeader, extrasText } from '../play-start/asar';
import type { AsarPatchInput } from '../../../platform/snes/asar-patch';

import { sceneOf } from './scenes';

type Rom = Uint8Array;
/** The Characters tab's list, as far as this tab reads it. */
interface PartyCharacter {
    id: number; name: string;
    thumbs?: Record<string, string | null> | null;
    anims?: { purpose?: string | null }[];
    stats?: { palette2?: number };
    disposition?: { hostile?: boolean };
}
interface PartyDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    characters(rom: Buffer | Uint8Array): readonly unknown[];
    /** A Dog form's standing picture, by its request value. */
    dogPicture(rom: Uint8Array, form: number): string | null;
    load(): unknown;
    save(setup: object): void;
    copy(text: string): void;
    /** Play the ROM, or write it or its IPS patch; returns the file. */
    /** `asar`: what the build told, for an Asar patch. */
    deliver(rom: Uint8Array, name: string, target: ExportTarget, asar?: Partial<Omit<AsarPatchInput, 'base' | 'rom'>>): string;
}

/** Ring item ids whose icon stands for each menu (knowledge routines/RING_MENU_ICON_TABLE.md): a sword, the flask, a petal, the bead, the armor, the actions. */
const RING_ICONS: Record<Ring, number> = { weapons: 0x2a, alchemy: 0x24, items: 0x8e, beads: 0x9c, armor: 0x20, options: 0x1a };
const BOY = 0, DOG = 1;

const COMMANDS = new Set(['partyInit', 'partySave', 'partyCopy', 'partyPlay']);
export const handlesPartyMessage = (command: unknown): boolean => COMMANDS.has(String(command));

function formsOf(rom: Rom, characters: PartyCharacter[], dogPicture: PartyDeps['dogPicture']): PartyForm[] {
    const picture = (c: PartyCharacter | undefined) => c?.thumbs?.s || c?.thumbs?.e || null;
    const out: PartyForm[] = [];
    const boy = picture(characters.find((c) => c.id === BOY));
    if (boy) out.push({ id: 'boy', group: 'Party', name: 'Boy', tag: '', uri: boy, missing: [], palettes: 1 });
    for (const f of DOG_FORMS) {
        const uri = dogPicture(rom, f.form);
        if (uri) out.push({ id: 'dog:' + f.form, group: 'Party', name: f.name, tag: '', uri, missing: [], palettes: 1 });
    }
    for (const c of characters) {
        const uri = c.id === BOY || c.id === DOG ? null : picture(c);
        if (!uri) continue;
        const has = new Set((c.anims ?? []).map((a) => a.purpose));
        out.push({
            id: 'char:' + c.id, group: c.disposition?.hostile ? 'Creatures' : 'People', name: c.name, tag: '#' + c.id, uri,
            missing: FORM_ANIMATIONS.filter((x) => !has.has(x)), palettes: c.stats?.palette2 ? 2 : 1,
        });
    }
    return out;
}

function ringIcons(rom: Rom): PartyIndex['rings'] {
    const out: PartyIndex['rings'] = {};
    for (const ring of Object.keys(RING_ICONS) as Ring[]) {
        const img = maps.renderItemIcon(rom, RING_ICONS[ring]);
        if (img) out[ring] = maps.encodePngDataUri(img);
    }
    return out;
}

/** The code that goes into the ROM, read when one is built. */
export function partyAsm(): PartyAsm {
    const text = (file: string) => readFileSync(join(sourceDir(__dirname), 'model', file), 'utf8');
    return { boyBody: text('boy-body.asm'), twoPlayers: text('two-players.asm'), shared: evermoreHeader().values };
}

/** Builds for the act on the stage, as the build menu asks (play-start). */
function play(msg: { [k: string]: unknown }, deps: PartyDeps): void {
    const target = exportTargetOf(msg.target);
    const reply = (body: object) => deps.post({ command: 'partyPlayed', target, ...body });
    try {
        const raw = deps.loadRom();
        if (!raw) throw new Error('Load a Secret of Evermore ROM first (Switch ROM).');
        const act = Number.isInteger(msg.act) ? Number(msg.act) : 1;
        const pick = playPick(msg);
        const setup = readSetup(msg.setup);
        const { value: { rom, report }, pieces, features } = journaled(() => buildPartyRom(raw, setup, act, partyAsm(), { pick, cheats: cheatMenu() }));
        const about = [`Built by the Everscript Party tab: ${Math.min(2, setup.players)} player${setup.players > 1 ? 's' : ''}, played in ${ACTS[act]?.name ?? 'act ' + act}.`, extrasText(pick)];
        reply({ report, saved: deps.deliver(rom, 'party', target, evermoreAsar('Party: the party set up in the Party tab', about, pieces, features)) });
    } catch (e) { reply({ error: e instanceof Error ? e.message : String(e) }); }
}

let _cache: { rom: Rom; index: PartyIndex } | null = null;

export function handlePartyMessage(msg: { command: string; [k: string]: unknown }, deps: PartyDeps): void {
    if (msg.command === 'partySave') { deps.save(readSetup(msg.setup)); return; }
    if (msg.command === 'partyCopy') {
        deps.copy(JSON.stringify(readSetup(msg.setup), null, 2));
        deps.post({ command: 'partyCopied' });
        return;
    }
    if (msg.command === 'partyPlay') { play(msg, deps); return; }
    const setup = readSetup(deps.load()), raw = deps.loadRom();
    if (!raw) { deps.post({ command: 'partyIndex', setup, rom: false }); return; }
    try {
        if (_cache?.rom !== raw) {
            _cache = { rom: raw, index: {
                forms: formsOf(raw, deps.characters(raw) as PartyCharacter[], deps.dogPicture),
                rings: ringIcons(raw),
                scenes: ACTS.map((_, a) => sceneOf(raw, a)),
                colors: boyColorSets(raw),
            } };
        }
        deps.post({ command: 'partyIndex', setup, rom: true, ..._cache.index });
    } catch (e) {
        deps.post({ command: 'partyIndex', setup, rom: false, error: e instanceof Error ? e.message : String(e) });
    }
}
