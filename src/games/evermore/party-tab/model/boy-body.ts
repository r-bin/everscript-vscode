// Ownership: the Boy's body per act in the party ROM: other colors, or the pictures of any character or
// Dog form drawn over his own animations, with the slide of its attack. Reads the poses from the ROM and writes boy-body.asm, its
// tables and its hooks. Pure: the caller reads the .asm. Why it works this way: ../README.md.

import { busU16 } from '../../../../platform';
import { facingScript } from '../../maps/animation-table';
import { runAnimation } from '../../maps/animation-vm';
import type { VmFrame } from '../../maps/animation-vm';
import { notePiece } from '../../../../platform/snes/patch-journal';
import type { PieceSource } from '../../../../platform/snes/asar-patch';
import { assembleSource, EMPTY_ROM, fill, FOURTH_MB, jsl, nops, patch, withFourthMb, word } from './patch';
import type { PartyAsm } from './rom';

/** The animations a body is read from (records in bank $C4; 0 for none), and its palette (bank $90). */
export interface BodySource { palette: number; stand: number; walk: number; attack: number; hurt: number }
/** By `DOG_FORM_INDEX` / 2, the act: a palette for the Boy's own pictures, and a body. */
export interface BoyLooks {
    /** By the same index: a word for the export's labels and comments (`prehistoria`), and what the body is. */
    names?: readonly string[]; about?: readonly string[];
    colors: number[]; bodies: (BodySource | null)[];
    /** A body's walk moves the Boy at its own step (`body_walk_step`); otherwise at his. */
    bodySpeed?: boolean;
    /** The Boy's own walk and run (animation records): a body runs faster than it walks by as much. Run 0: it does not run faster. */
    gait?: Gait;
}
/** The Boy's walk and run animation records; `run` 0 for no running. */
export interface Gait { walk: number; run: number }

const FACINGS = [0, 4, 8, 12];
/** Poses a swing goes through, whatever the detail; and where the poses begin in a body's table. */
const SWING = 4, POSES = 10;
/** How many different poses to use per facing: fewer when the empty ROM gets short. */
type Detail = { stand: number; walk: number; attack: number };
const FULL: Detail = { stand: 4, walk: 8, attack: 4 };
const DETAILS: readonly Detail[] = [FULL, { stand: 2, walk: 4, attack: 4 }, { stand: 1, walk: 4, attack: 2 }, { stand: 1, walk: 2, attack: 2 }, { stand: 1, walk: 2, attack: 1 }];
/** Where each kind of pose sits in a facing, for boy-body.asm. */
const layoutOf = (d: Detail): Record<string, number> => {
    const WALKS = d.stand, ATTACKS = WALKS + d.walk, HURT = ATTACKS + SWING, STEPS = HURT + 1, WALK_STEP = STEPS + SWING, RUN_STEP = WALK_STEP + 1, PER_FACING = RUN_STEP + 1;
    return { WALKS, ATTACKS, HURT, STEPS, WALK_STEP, RUN_STEP, PER_FACING, PICTURES: POSES + FACINGS.length * PER_FACING };
};
/** `sprite` and `sprite2`, the two pictures a character is drawn from. */
type Pose = [number, number];
const poseOf = (f: VmFrame): Pose => [f.sprite ?? 0, f.sprite2 ?? 0];
const same = (a: Pose, b: Pose): boolean => a[0] === b[0] && a[1] === b[1];
/** At most `n` of a cycle's poses, spread evenly. */
const spread = (list: Pose[], n: number): Pose[] => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)]));

const framesOf = (rom: Uint8Array, record: number, facing: number): VmFrame[] =>
    (record ? runAnimation(rom, facingScript(rom, record, facing), facing).frames.filter((f) => f.sprite) : []);
const cycle = (frames: VmFrame[]): Pose[] => frames.map(poseOf).filter((p, i, all) => !i || !same(p, all[i - 1]));

/** Drawing back, the hit, the pose after it, and the end. A swing with more pictures goes round again. */
function swing(frames: VmFrame[], n: number): Pose[] {
    if (!frames.length) return [];
    const list = cycle(frames), hitFrame = frames.find((f) => f.strikeBox || f.spawns.length);
    if (!hitFrame) return spread(list, n);
    const hit = list.findIndex((p) => same(p, poseOf(hitFrame)));
    return n === 1 ? [list[hit]] : n === 2 ? [list[0], list[hit]] : [list[0], list[hit], list[Math.min(hit + 1, list.length - 1)], list[list.length - 1]];
}

/**
 * The `step` of each attacking pose, by `swing`'s four: how fast the body's own attack slides while it shows
 * (an Oglin's 5 at the hit, then 2). No character steps back here.
 */
function steps(frames: VmFrame[]): number[] {
    const runs: { pose: Pose; ticks: number; step: number; hit: boolean }[] = [];
    for (const f of frames) {
        const last = runs[runs.length - 1], hit = !!f.strikeBox || f.spawns.length > 0;
        if (last && same(last.pose, poseOf(f))) { last.ticks += f.ticks; last.step += f.step; last.hit ||= hit; }
        else runs.push({ pose: poseOf(f), ticks: f.ticks, step: f.step, hit });
    }
    const n = runs.length, hit = runs.findIndex((r) => r.hit);
    const mean = (from: number, to: number): number => {
        const part = runs.slice(Math.min(from, n - 1), Math.max(to, from + 1, 1)), ticks = part.reduce((t, r) => t + r.ticks, 0);
        return ticks ? Math.min(127, Math.max(0, Math.round(part.reduce((t, r) => t + r.step, 0) / ticks))) : 0;
    };
    if (hit < 0) return [0, 1, 2, 3].map((k) => mean(Math.floor(k * n / 4), Math.floor((k + 1) * n / 4)));
    return [mean(0, hit), mean(hit, hit + 1), mean(hit + 1, hit + 2), mean(hit + 2, n)];
}

/**
 * The body's walking speed: the mean `step` per tick of its walk script (the Boy's spear walk: 6 to 8).
 * 0 for a body that does not move by itself: the Boy keeps his own step then.
 */
export function walkStep(rom: Uint8Array, record: number, facing: number): number {
    return Math.min(127, Math.round(meanStep(rom, record, facing)));
}

/** The mean `step` per tick of an animation, unrounded; 0 without one. */
export function meanStep(rom: Uint8Array, record: number, facing: number): number {
    if (!record) return 0;
    const frames = runAnimation(rom, facingScript(rom, record, facing), facing).frames;
    const ticks = frames.reduce((t, f) => t + f.ticks, 0), steps = frames.reduce((t, f) => t + Math.max(0, f.step), 0);
    return ticks ? steps / ticks : 0;
}

/**
 * The body's running step: its walk times the Boy's run over his walk (the Boy: about 10.5 against 6.5, so 1.6
 * times), facing by facing. Without a gait, or with run 0 (no running), its walk: the run button gains nothing.
 */
export function runStep(rom: Uint8Array, record: number, facing: number, gait?: Gait): number {
    const walk = meanStep(rom, record, facing), boyWalk = gait?.run ? meanStep(rom, gait.walk, facing) : 0;
    const ratio = boyWalk ? meanStep(rom, gait!.run, facing) / boyWalk : 1;
    return Math.min(127, Math.round(walk * ratio));
}

/** A body as boy-body.asm reads it, or null when it has no standing picture (bodies drawn in segments). */
export function bodyTable(rom: Uint8Array, src: BodySource, detail: Detail = FULL, gait?: Gait): number[] | null {
    const facings = FACINGS.map((f) => {
        const walk = spread(cycle(framesOf(rom, src.walk, f)), detail.walk), standing = spread(cycle(framesOf(rom, src.stand, f)), detail.stand);
        // Hedgadillo stands in his hole, out of sight.
        const stand = standing.length ? standing : walk.slice(0, 1);
        const or = (list: Pose[]) => (list.length ? list : stand);
        return { stand, walk: or(walk), attack: or(swing(framesOf(rom, src.attack, f), detail.attack)), hurt: or(cycle(framesOf(rom, src.hurt, f))), steps: steps(framesOf(rom, src.attack, f)), walkStep: walkStep(rom, src.walk, f), runStep: runStep(rom, src.walk, f, gait) };
    });
    if (facings.some((f) => !f.stand.length)) return null;
    const standing = Math.max(...facings.map((f) => f.stand.length)), walking = Math.max(...facings.map((f) => f.walk.length));
    const poses = facings.flatMap((f) => [[f.stand, detail.stand], [f.walk, detail.walk], [f.attack, SWING], [f.hurt, 1]].flatMap(([list, n]) =>
        Array.from({ length: n as number }, (_, i) => (list as Pose[])[i % (list as Pose[]).length])));
    // Pictures of one character lie in one bank or two; the second ones (shadows) all in one, put first.
    const second = poses.find((p) => p[1]), banks = [...new Set([...(second ? [second[1] >> 16] : []), ...poses.map((p) => p[0] >> 16)])];
    if (banks.length > 2 || poses.some((p) => p[1] && p[1] >> 16 !== banks[0])) return null;
    const pictures: Pose[] = [];
    const index = poses.map((p) => {
        let at = pictures.findIndex((q) => same(p, q));
        if (at < 0) at = pictures.push(p) - 1;
        return at | (p[0] >> 16 === banks[0] ? 0 : 0x80);
    });
    const perFacing = index.length / FACINGS.length;
    return [...word(src.palette), ...word(standing), ...word(walking), 0, banks[0], 0, banks[1] ?? banks[0],
        ...facings.flatMap((f, i) => [...index.slice(i * perFacing, (i + 1) * perFacing), ...f.steps, f.walkStep, f.runStep]), ...pictures.flatMap((p) => [...word(p[0]), ...word(p[1])])];
}

/** The Boy's own palette (PALETTE_BOY in evermore.asm). */
const BOY_PALETTE = 0xad0b;
const hex = (v: number, n: number): string => '$' + v.toString(16).toUpperCase().padStart(n, '0');
const row = (code: string, why = ''): string => (why ? `${('    ' + code).padEnd(47)} ; ${why}` : '    ' + code);

/** A body's table as the export writes it: a label, then a row per field (boy-body.asm names the layout). */
function bodyLines(table: readonly number[], detail: Detail, label: string, about: string): string[] {
    const w = (i: number) => table[i] | table[i + 1] << 8, layout = layoutOf(detail);
    const out = [`${label}:${about ? ' '.repeat(Math.max(1, 47 - label.length - 1)) + '; ' + about : ''}`,
        row(`dw ${w(0) === BOY_PALETTE ? 'PALETTE_BOY' : hex(w(0), 4)}`, 'its palette, in bank $90'),
        row(`dw ${w(2)}, ${w(4)}`, 'standing and walking poses per facing'),
        row(`dw ${hex(table[7], 2)}<<8, ${hex(table[9], 2)}<<8`, 'its two picture banks, each in the high byte')];
    const bytes = (from: number, n: number) => Array.from({ length: n }, (_, k) => hex(table[from + k], 2)).join(',');
    FACINGS.forEach((f, i) => {
        const at = POSES + i * layout.PER_FACING;
        out.push(`    ; facing ${f}: a byte per pose, the picture (bit 7: in the second bank)`,
            row(`db ${bytes(at, layout.WALKS)}`, 'standing'),
            row(`db ${bytes(at + layout.WALKS, layout.ATTACKS - layout.WALKS)}`, 'walking'),
            row(`db ${bytes(at + layout.ATTACKS, SWING)}`, 'attacking'),
            row(`db ${bytes(at + layout.HURT, 1)}`, 'hurt'),
            row(`db ${Array.from({ length: SWING }, (_, k) => table[at + layout.STEPS + k]).join(', ')}`, "the attack's slide per pose, in quarter pixels"),
            row(`db ${table[at + layout.WALK_STEP]}, ${table[at + layout.RUN_STEP]}`, 'the walking and running step, in quarter pixels; 0: his own'));
    });
    // Which pose first shows each picture, to say it on its row.
    const POSE_NAMES: [string, number, number][] = [['standing', 0, layout.WALKS], ['walking', layout.WALKS, layout.ATTACKS - layout.WALKS],
        ['attacking', layout.ATTACKS, SWING], ['hurt', layout.HURT, 1]];
    const shown = new Map<number, string>();
    FACINGS.forEach((f, i) => {
        for (const [name, from, n] of POSE_NAMES) for (let k = 0; k < n; k++) {
            const b = table[POSES + i * layout.PER_FACING + from + k];
            if (!shown.has(b)) shown.set(b, `facing ${f}, ${name}${n > 1 ? ' ' + (k + 1) : ''}`);
        }
    });
    out.push('    ; the pictures: its address in its bank, and a second one drawn with it (0: none); bit 7 of a pose: the second bank');
    for (let at = layout.PICTURES, k = 0; at + 3 < table.length; at += 4, k++) {
        const second = !shown.has(k) && shown.has(k | 0x80), bank = second ? table[9] : table[7], pose = shown.get(second ? k | 0x80 : k);
        out.push(row(`dw ${hex(w(at), 4)}, ${w(at + 2) ? hex(w(at + 2), 4) : '0'}`, `picture ${hex(k, 2)}: ${hex(bank, 2)}:${hex(w(at), 4).slice(1)}${pose ? ', first ' + pose : ''}`));
    }
    return out;
}

/** A hook site: its address, the bytes the US ROM has there, the label it calls, the bytes after the call. */
type Site = [bus: number, was: number[], label: string, rest: number[]];
/** Hooks in words for the Asar export (why here, when, what the game did, what happens now), by goal. */
interface Hook { site: Site; why: string; when: string; before: string; after: string }
const DRAWN = {
    title: 'The Boy is drawn as another body',
    why: "The Boy's own animation scripts keep running, so his speed, weapons, strikes, scenes and waits stay the game's. "
        + 'Only where he is drawn does each picture of his become the pose of the body for what he does; a body that '
        + 'slides in its attack slides him too.',
};
const COLORED = {
    title: "The Boy's colors follow the act",
    why: 'The game picks the Boy\'s palette when he takes up a weapon (each kind has one) or puts it away. A body or '
        + 'recolor per act needs its own palette instead, and the choice must be made again when the act changes.',
};
/** The game's code at a hook site, by name (the export's `was:` line; it checks them against the ROM's bytes). */
const WAS: Readonly<Record<number, string>> = {
    0x8f8246: 'lda.w SCRIPT_PALETTE : beq boy_load_weapon+$88 : clc : adc.w #PALETTE_BOY_WEAPONS : bra boy_load_weapon+$8C : lda.l WEAPON_RECORDS+WeaponRecord.palette,x',
    0x8f9342: 'lda.w SCRIPT_PALETTE : beq stamina_prime_and_weapon_slice_dispatch+$5E : clc : adc.w #PALETTE_BOY_WEAPONS : bra stamina_prime_and_weapon_slice_dispatch+$61 : lda.w #PALETTE_BOY',
    0x908678: 'sta.b ARG : lda.w Character.facing,y',
};
const HOOKS: readonly (Hook & { group: typeof DRAWN })[] = [
    { group: DRAWN, site: [0x8fc6c7, jsl(0x8fc773), 'body_draw', []], why: 'The call that draws a character\'s current picture.', when: 'Every frame, for each character on screen.',
        before: "The Boy's picture was drawn.", after: "The body's picture for the same pose (standing, walking, attacking, hurt) is drawn instead, in the act that has a body." },
    { group: DRAWN, site: [0x8fb05f, jsl(0x9080d2), 'body_tick', []], why: 'The call of a character\'s animation tick.', when: 'Every frame, for each character.',
        before: 'The Boy\'s script moved him.', after: 'Also: in an attack, he slides as the body\'s own attack would (once a swing, never while a script holds him).' },
    { group: COLORED, site: [0x8f8246, [0xad, 0xcd, 0x23, 0xf0, 6, 0x18, 0x69, 0xcb, 0xa7, 0x80, 4, 0xbf, 0x04, 0x00, 0xc4], 'colors_armed', [0x80, 9, ...nops(9)]],
        why: 'The choice of colors in the weapon loader.', when: 'The Boy takes up a weapon.', before: "The weapon's palette.", after: "The act's palette when it has one, else the weapon's." },
    { group: COLORED, site: [0x8f9342, [0xad, 0xcd, 0x23, 0xf0, 6, 0x18, 0x69, 0xcb, 0xa7, 0x80, 3, 0xa9, 0x0b, 0xad], 'colors_unarmed', [0x80, 8, ...nops(8)]],
        why: 'The same choice without a weapon.', when: 'The Boy puts his weapon away.', before: 'His own palette.', after: "The act's palette when it has one, else his own." },
    { group: COLORED, site: [0x8f9471, [0x8e, 0x63, 0x23, 0x9c, 0x43, 0x24], 'form_load', nops(2)], why: 'Where the Dog\'s form changes, which is how the game knows the act.',
        when: 'A room asks for another Dog form (a new act, or the wolf taking up the stick).', before: 'Only the Dog changed.', after: "The Boy's colors are chosen again for the new act." },
];
/** The `step` command of the animation scripts (`$90:866C`), where it hands the distance to the mover: only with `bodySpeed` (walking and running). */
const WALK_HOOK = { group: DRAWN, site: [0x908678, [0x85, 0x02, 0xb9, 0x22, 0x00], 'body_walk_step', nops(1)] as Site,
    why: 'Where an animation step hands its distance to the mover.', when: 'Every step of the Boy\'s walk or run.',
    before: 'He moved at his own speed.', after: "He moves at the body's walking speed, and runs as much faster as the Boy runs faster than he walks." };

/**
 * Writes the looks into `rom` at `at` in the empty ROM. When not even the fewest poses fit there, behind the
 * two-player code with many different bodies, they go into a 4th MB from `fourth` (behind the two-player code when
 * that went there). Returns the ROM: `rom`, or the longer copy.
 */
export function putBoyLooks(rom: Uint8Array, looks: BoyLooks, asm: PartyAsm, at: number, fourth: number = FOURTH_MB.start): Uint8Array {
    if (placeLooks(rom, looks, asm, at, EMPTY_ROM.end)) return rom;
    const grown = withFourthMb(rom);
    if (!placeLooks(grown, looks, asm, fourth, FOURTH_MB.end)) throw new Error('So many different bodies for the Boy do not fit.');
    return grown;
}

function placeLooks(rom: Uint8Array, looks: BoyLooks, asm: PartyAsm, at: number, end: number): boolean {
    const symbols = new Map<string, number>(asm.shared), tables = 2 * (looks.colors.length + looks.bodies.length);
    symbols.set('ACT_COLORS', at);
    symbols.set('ACT_BODIES', at + 2 * looks.colors.length);
    let fits = false;
    let code: number[] = [], data: number[] = [], pointers: number[] = [], source: PieceSource | null = null;
    const labels = new Map<number, string>(), lines: string[] = [];
    for (const detail of DETAILS) {
        labels.clear();
        lines.length = 0;
        symbols.set('STAND_POSES', detail.stand);
        symbols.set('WALK_POSES', detail.walk);
        ({ code, source } = assembleSource('boy-body.asm', asm.boyBody, at + tables, symbols, asm.game, asm.library));
        source.about = { STAND_POSES: 'standing poses a facing keeps (fewer when the empty ROM gets short)', WALK_POSES: 'walking poses a facing keeps' };
        const from = at + tables + code.length;
        const placed = new Map<string, number>();
        data = [];
        pointers = looks.bodies.map((src, k) => {
            const table = src && bodyTable(rom, src, detail, looks.gait);
            if (!table) return 0;
            const key = table.join();
            if (!placed.has(key)) {
                const label = `body_${looks.names?.[k] ?? k}`;
                placed.set(key, from + data.length);
                labels.set(from + data.length, label);
                lines.push(...bodyLines(table, detail, label, looks.about?.[k] ?? ''), '');
                data.push(...table);
            }
            return placed.get(key)! & 0xffff;
        });
        fits = from + data.length <= end;
        if (fits) break;
    }
    if (!fits) return false;
    const byAct = (list: readonly number[], what: (v: number, k: number) => string) => list.map((v, k) => row(`dw ${what(v, k)}`, looks.names?.[k] ?? ''));
    fill(rom, at, [...looks.colors, ...pointers].flatMap(word).concat(code, data), 'The Boy\'s bodies', end);
    notePiece({ kind: 'data', at, bytes: looks.colors.flatMap(word), label: 'ACT_COLORS', width: 2, title: "The Boy's colors per act: a palette in bank $90 each, 0 for his own",
        why: 'Read by DOG_FORM_INDEX, which stands for the act (the Dog form the act asks for).',
        lines: byAct(looks.colors, (v) => (v ? hex(v, 4) : '0')) });
    notePiece({ kind: 'data', at: at + 2 * looks.colors.length, bytes: pointers.flatMap(word), label: 'ACT_BODIES', width: 2, title: "The Boy's body per act: its table, 0 for none",
        why: 'Read by DOG_FORM_INDEX like ACT_COLORS. The tables lie in this bank, so a word is enough.',
        lines: byAct(pointers, (v) => (v ? `${labels.get((at & 0xff0000) | v)}&$FFFF` : '0')) });
    notePiece({ kind: 'code', at: at + tables, bytes: code, source: source!, title: "The Boy's body: draws him as the body, slides him in its attack, picks his colors" });
    if (data.length) notePiece({ kind: 'data', at: at + tables + code.length, bytes: data, title: "The bodies: per facing the poses, the attack's slide, the walk and run steps, then the pictures",
        why: "Read from the characters' own animations; laid out as the code names it (BodyRecord, WALKS, ATTACKS, HURT, STEPS, WALK_STEP, PICTURES).",
        lines: lines.slice(0, -1) });
    for (const { group, site: [bus, was, label, rest], why, when, before, after } of looks.bodySpeed ? [...HOOKS, WALK_HOOK] : HOOKS) {
        patch(rom, bus, was, [...jsl(symbols.get(label)!), ...rest]);
        notePiece({ kind: 'hook', at: bus, bytes: [...jsl(symbols.get(label)!), ...rest], title: `To ${label}`, mx: 0, group, why, when, before, after, was: WAS[bus] });
    }
    return true;
}
