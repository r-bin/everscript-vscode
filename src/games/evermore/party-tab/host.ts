// Ownership: the Party tab's host side: the bodies, ring icons, palettes and backdrops of the
// user's ROM, and keeping the setup. No VS Code dependency: everything from outside is injected by radar-open.ts.
//
//   page -> partyInit             host -> partyIndex { setup, rom, forms, rings, scenes, colors, palettes }
//   page -> partySave { setup }   host keeps it (read back through `readSetup`)
//   page -> partyPlay { setup, act, target, start, cheats }   host -> partyPlayed { report, saved, target } | { error, target }
//
// State owned: `_cache` (the pictures, for one ROM buffer).

import { readFileSync } from 'fs';
import { join } from 'path';
import { busU16 } from '../../../platform';
import { sourceDir } from '../../../platform/source-dir';
import * as maps from '../maps';
import { characterName, CHARACTER_STRIDE, CHARACTER_TABLE } from '../maps/character-record';
import { facingScript } from '../maps/animation-table';
import { runAnimation } from '../maps/animation-vm';
import { DOG_FORMS, readSetup, ACTS } from './model/setup';
import type { Ring } from './model/setup';
import { FORM_ANIMATIONS } from './model/assess';
import type { FormFacts } from './model/assess';
import { meanStep } from './model/boy-body';
import type { PaletteEntry, PartyForm, PartyIndex, Scene } from './model/pictures';
import { boyColorSets, buildPartyRom } from './model/rom';
import type { PartyAsm } from './model/rom';
import { cheatMenu } from '../play-start/host';
import { playPick } from '../play-start/menu';
import { exportTargetOf } from '../../../core/webview/ui/export-button';
import type { ExportTarget } from '../../../core/webview/ui/export-button';
import type { IndexedSprite } from '../../../core/webview/ui/palette-picker';
import { journaled } from '../../../platform/snes/patch-journal';
import { evermoreAsar, evermoreGameName, evermoreHeader, extrasText } from '../play-start/asar';
import type { AsarPatchInput } from '../../../platform/snes/asar-patch';

import { sceneOf } from './scenes';
import type { VfsReader } from './scenes';

type Rom = Uint8Array;
/** The Characters tab's list, as far as this tab reads it. */
interface PartyCharacter {
    id: number; name: string;
    thumbs?: Record<string, string | null> | null;
    anims?: { purpose?: string | null }[];
    weapons?: { paletteAddr?: number }[];
    stats?: { palette?: number; palette2?: number };
    disposition?: { hostile?: boolean };
}
interface PartyDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    characters(rom: Buffer | Uint8Array): readonly unknown[];
    /** A Dog form's standing picture, by its request value. */
    dogPicture(rom: Uint8Array, form: number): string | null;
    /** All ROM palettes with character/weapon owners. */
    palettes?(rom: Uint8Array): readonly { addr: number; addrHex: string; index: number; owners: string[] }[];
    load(): unknown;
    save(setup: object): void;
    /** Optional VFS reader for `soe://` room animations and renders. */
    readVfs?: VfsReader;
    /** Play the ROM (`pads` 2: with the second controller on), or write it or its IPS/Asar patch; returns the file. */
    deliver(rom: Uint8Array, name: string, target: ExportTarget, asar?: Partial<Omit<AsarPatchInput, 'base' | 'rom'>>, pads?: number): string;
}

/** Ring item ids whose icon stands for each menu (knowledge routines/RING_MENU_ICON_TABLE.md): a sword, the flask, a petal, the bead, the armor, the actions. */
const RING_ICONS: Record<Ring, number> = { weapons: 0x2a, alchemy: 0x24, items: 0x8e, beads: 0x9c, armor: 0x20, options: 0x1a };
const BOY = 0, DOG = 1, FORM_TABLE = 0x8f945d, BOY_PALETTE = 0xad0b;

const COMMANDS = new Set(['partyInit', 'partySave', 'partyPlay']);
export const handlesPartyMessage = (command: unknown): boolean => COMMANDS.has(String(command));

function encodeIndexed(rom: Rom, sprite: number): IndexedSprite | undefined {
    if (!sprite) return undefined;
    try {
        const c = maps.trimSpritePixels(maps.composeSprite(rom, maps.readSpriteInfo(rom, sprite)));
        if (!c.width || !c.height) return undefined;
        const packed = new Uint8Array(Math.ceil(c.pixels.length / 2));
        for (let i = 0; i < c.pixels.length; i++) {
            const v = c.pixels[i] > 0 ? c.pixels[i] & 15 : 0;
            if (i & 1) packed[i >> 1] |= v << 4;
            else packed[i >> 1] = v;
        }
        return { w: c.width, h: c.height, px: Buffer.from(packed).toString('base64') };
    } catch { return undefined; }
}

function charRestingSprite(rom: Rom, id: number): number {
    const script = maps.animationScript(rom, id, maps.FACING_SOUTH, 0x32);
    if (!script) return 0;
    const run = runAnimation(rom, script, maps.FACING_SOUTH);
    for (let i = run.frames.length - 1; i >= 0; i--) {
        const f = run.frames[i];
        if (f.sprite) return f.sprite;
        if (f.segments && f.segments.sprites.length) return f.segments.sprites[0];
    }
    return 0;
}

function dogRestingSprite(rom: Rom, form: number): { sprite: number; palAddr: number } {
    const entry = 0x8f0000 | busU16(rom, FORM_TABLE + form);
    const palAddr = busU16(rom, entry + 6);
    const idleRec = busU16(rom, entry + 10);
    const script = idleRec ? facingScript(rom, idleRec, maps.FACING_SOUTH) : 0;
    const sprite = script ? (runAnimation(rom, script, maps.FACING_SOUTH).frames.find((f) => f.sprite)?.sprite ?? 0) : 0;
    return { sprite, palAddr };
}

/** How a character walks and whether it has an attack, for the notes (a character record's animations: walk +$34, first attack +$38). */
function gaitOf(rom: Rom, id: number): Pick<FormFacts, 'pace' | 'touches'> {
    const record = (field: number) => busU16(rom, CHARACTER_TABLE + id * CHARACTER_STRIDE + field), walk = record(0x34) || record(0x32), attack = record(0x38);
    return { pace: Math.round(meanStep(rom, walk, maps.FACING_SOUTH) * 10) / 10, touches: attack === walk };
}

function formsOf(rom: Rom, characters: PartyCharacter[], dogPicture: PartyDeps['dogPicture']): PartyForm[] {
    const picture = (c: PartyCharacter | undefined) => c?.thumbs?.s || c?.thumbs?.e || null;
    const out: PartyForm[] = [];
    const boyChar = characters.find((c) => c.id === BOY);
    const boyUri = picture(boyChar);
    if (boyUri) {
        const palAddr = boyChar?.weapons?.[0]?.paletteAddr || BOY_PALETTE;
        out.push({
            id: 'boy', charIndex: 0, category: 'hero', group: 'Party', name: 'Boy', tag: '#0', uri: boyUri, missing: [], palettes: 1,
            palAddr, baseColors: maps.paletteBgr(rom, palAddr), indexed: encodeIndexed(rom, charRestingSprite(rom, BOY)),
        });
    }
    DOG_FORMS.forEach((f, idx) => {
        const uri = dogPicture(rom, f.form);
        if (!uri) return;
        const { sprite, palAddr } = dogRestingSprite(rom, f.form);
        out.push({
            id: 'dog:' + f.form, charIndex: 1 + idx * 0.01, category: 'hero', group: 'Party', name: f.name, tag: '#1', uri, missing: [], palettes: 1,
            palAddr, baseColors: maps.paletteBgr(rom, palAddr), indexed: encodeIndexed(rom, sprite),
        });
    });
    for (const c of characters) {
        const uri = c.id === BOY || c.id === DOG ? null : picture(c);
        if (!uri) continue;
        const has = new Set((c.anims ?? []).map((a) => a.purpose));
        const palAddr = c.stats?.palette ?? maps.characterPaletteAddress(rom, c.id);
        const hostile = !!c.disposition?.hostile;
        out.push({
            id: 'char:' + c.id, charIndex: c.id, category: hostile ? 'enemy' : 'npc', group: hostile ? 'Creatures' : 'People', name: c.name, tag: '#' + c.id, uri,
            missing: FORM_ANIMATIONS.filter((x) => !has.has(x)), palettes: c.stats?.palette2 ? 2 : 1, ...gaitOf(rom, c.id),
            palAddr, baseColors: palAddr ? maps.paletteBgr(rom, palAddr) : undefined, indexed: encodeIndexed(rom, charRestingSprite(rom, c.id)),
        });
    }
    return out.sort((a, b) => a.charIndex - b.charIndex);
}

function ringIcons(rom: Rom): PartyIndex['rings'] {
    const out: PartyIndex['rings'] = {};
    for (const ring of Object.keys(RING_ICONS) as Ring[]) {
        const img = maps.renderItemIcon(rom, RING_ICONS[ring]);
        if (img) out[ring] = maps.encodePngDataUri(img);
    }
    return out;
}

function paletteEntries(rom: Rom, deps: PartyDeps): PaletteEntry[] | undefined {
    const list = deps.palettes?.(rom);
    if (!list) return undefined;
    return list.map((p) => ({
        index: p.index,
        addr: p.addr,
        addrHex: p.addrHex,
        owners: p.owners,
        colors: maps.paletteBgr(rom, p.addr),
    }));
}

/** The code that goes into the ROM, read when one is built. */
export function partyAsm(): PartyAsm {
    const text = (file: string) => readFileSync(join(sourceDir(__dirname), 'model', file), 'utf8');
    return { boyBody: text('boy-body.asm'), twoPlayers: text('two-players.asm'), shared: evermoreHeader().values, game: evermoreGameName, library: evermoreHeader().files.map((f) => f.text).join('\n'), characterName };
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
        reply({ report, saved: deps.deliver(rom, 'party', target, evermoreAsar('Party: the party set up in the Party tab', about, pieces, features), Math.min(2, setup.players)) });
    } catch (e) { reply({ error: e instanceof Error ? e.message : String(e) }); }
}

let _cache: { rom: Rom; index: PartyIndex } | null = null;

export function handlePartyMessage(msg: { command: string; [k: string]: unknown }, deps: PartyDeps): void {
    if (msg.command === 'partySave') { deps.save(readSetup(msg.setup)); return; }
    if (msg.command === 'partyPlay') { play(msg, deps); return; }
    const setup = readSetup(deps.load()), raw = deps.loadRom();
    if (!raw) { deps.post({ command: 'partyIndex', setup, rom: false }); return; }
    try {
        if (_cache?.rom === raw) {
            deps.post({ command: 'partyIndex', setup, rom: true, ..._cache.index });
            return;
        }
        const forms = formsOf(raw, deps.characters(raw) as PartyCharacter[], deps.dogPicture);
        const rings = ringIcons(raw);
        const colors = boyColorSets(raw);
        const palettes = paletteEntries(raw, deps);
        const finish = (scenes: (Scene | null)[]) => {
            _cache = { rom: raw, index: { forms, rings, scenes, colors, palettes } };
            deps.post({ command: 'partyIndex', setup, rom: true, ..._cache.index });
        };
        const rawScenes = ACTS.map((_, a) => sceneOf(raw, a, deps.readVfs));
        if (rawScenes.some((s) => s instanceof Promise)) {
            void Promise.all(rawScenes).then(
                finish,
                (e) => deps.post({ command: 'partyIndex', setup, rom: false, error: e instanceof Error ? e.message : String(e) }),
            );
        } else {
            finish(rawScenes as (Scene | null)[]);
        }
    } catch (e) {
        deps.post({ command: 'partyIndex', setup, rom: false, error: e instanceof Error ? e.message : String(e) });
    }
}
