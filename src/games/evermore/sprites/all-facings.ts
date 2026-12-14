// Ownership: render all 8 compass facings of one animation for the Characters tab's All-Directions view. Pure.

import { readByte, snesToRom } from '../maps/rom';
import { ANIMATION_TABLE } from '../maps/animation-table';
import { hexLower } from '../../../platform';
import { attackFacing, renderAnimation, resolveAnimRecord, resolveScript } from './animation-decoder';
import type { AnimArg } from './animation-decoder';

export type FacingMode = '8_way' | '4_way' | 'any' | 'none';
export type FacingStatus = 'unique' | 'shared' | 'rounded' | 'omni' | 'empty';

export interface FacingFrameSummary {
    png: string;
    ticks: number;
    spriteHex: string;
    spriteIndex: number;
}

export interface FacingSummary {
    name: string;
    facing: number;
    effectiveFacing: number;
    status: FacingStatus;
    relation: string;
    sharedWith: string[];
    scriptAddr: number;
    scriptHex: string;
    width: number;
    height: number;
    originX: number;
    originY: number;
    totalTicks: number;
    loopFrom: number;
    frames: FacingFrameSummary[];
}

export interface AllFacingsResult {
    facingMode: FacingMode;
    recordHex: string;
    declaredCount: number;
    uniqueCount: number;
    duplicateGroups: string[][];
    paletteAddr: number;
    paletteIndex: number;
    paletteColors: string[];
    scriptPalette: string | null;
    facings: FacingSummary[];
}

const COMPASS: ReadonlyArray<readonly [string, number]> = [
    ['N', 0], ['NE', 2], ['E', 4], ['SE', 6], ['S', 8], ['SW', 10], ['W', 12], ['NW', 14],
];
const DECLARED_4 = new Set(['N', 'E', 'S', 'W']);
const ROUNDED_LABEL: Record<number, string> = { 2: '→ E', 6: '→ E', 10: '→ W', 14: '→ W' };

function detectFacingMode(rom: Uint8Array, rec: number, hasScriptAddr: boolean): FacingMode {
    if (!rec) return hasScriptAddr ? 'any' : 'none';
    const flags = readByte(rom, snesToRom(ANIMATION_TABLE + rec + 3));
    if (flags & 0x80) return '8_way';
    if (flags & 0x40) return '4_way';
    return 'any';
}

/**
 * Evaluate all 8 compass facings for an animation, caching identical script renders
 * and flagging declared facings that share the same script address.
 */
export function renderAllFacings(rom: Uint8Array, characterId: number, animOpt: AnimArg = {}): AllFacingsResult {
    const rec = resolveAnimRecord(rom, characterId, animOpt);
    const hasScriptAddr = typeof animOpt === 'object' && !!animOpt.scriptAddr;
    const facingMode = detectFacingMode(rom, rec, hasScriptAddr);
    const declaredSet = facingMode === '8_way' ? new Set(COMPASS.map(([n]) => n)) : facingMode === '4_way' ? DECLARED_4 : new Set<string>();

    const renderCache = new Map<string, ReturnType<typeof renderAnimation>>();
    const resolved = COMPASS.map(([name, facing]) => {
        const effectiveFacing = attackFacing(rom, characterId, animOpt, facing);
        const scriptAddr = resolveScript(rom, characterId, animOpt, effectiveFacing);
        const key = `${scriptAddr}:${effectiveFacing}`;
        let anim = renderCache.get(key);
        if (anim === undefined) {
            anim = scriptAddr ? renderAnimation(rom, characterId, animOpt, facing) : null;
            renderCache.set(key, anim);
        }
        return { name, facing, effectiveFacing, scriptAddr, anim };
    });

    const byScript = new Map<number, string[]>();
    for (const r of resolved) {
        if (!declaredSet.has(r.name) || !r.scriptAddr || !r.anim?.frames?.length) continue;
        const list = byScript.get(r.scriptAddr);
        if (list) list.push(r.name);
        else byScript.set(r.scriptAddr, [r.name]);
    }
    const duplicateGroups = [...byScript.values()].filter((g) => g.length > 1);

    const facings: FacingSummary[] = resolved.map((r) => {
        const a = r.anim;
        const hasFrames = !!(r.scriptAddr && a && a.frames && a.frames.length);
        let status: FacingStatus = 'unique';
        let relation = '';
        let sharedWith: string[] = [];
        if (!hasFrames) {
            status = 'empty';
            relation = 'missing';
        } else if (facingMode === 'any') {
            status = 'omni';
            relation = '1-way';
        } else if (facingMode === '4_way' && r.facing % 4 !== 0) {
            status = 'rounded';
            relation = ROUNDED_LABEL[r.facing] ?? '';
        } else {
            const grp = byScript.get(r.scriptAddr);
            if (grp && grp.length > 1) {
                status = 'shared';
                sharedWith = grp.filter((n) => n !== r.name);
                relation = '= ' + sharedWith.join(',');
            }
        }
        return {
            name: r.name,
            facing: r.facing,
            effectiveFacing: r.effectiveFacing,
            status,
            relation,
            sharedWith,
            scriptAddr: r.scriptAddr,
            scriptHex: r.scriptAddr ? '$' + hexLower(r.scriptAddr, 6) : '—',
            width: a ? a.width : 0,
            height: a ? a.height : 0,
            originX: a ? a.originX : 0,
            originY: a ? a.originY : 0,
            totalTicks: a ? a.totalTicks : 0,
            loopFrom: a ? a.loopFrom : 0,
            frames: hasFrames
                ? a.frames.map((f: { png: string; ticks: number; spriteHex: string; spriteIndex: number }) => ({
                    png: f.png,
                    ticks: f.ticks,
                    spriteHex: f.spriteHex,
                    spriteIndex: f.spriteIndex,
                }))
                : [],
        };
    });

    const firstWithAnim = resolved.find((r) => r.anim)?.anim;
    const declaredCount = facingMode === '8_way' ? 8 : facingMode === '4_way' ? 4 : facingMode === 'any' ? 1 : 0;
    const uniqueCount = facingMode === 'any' ? (facings[0].frames.length ? 1 : 0) : byScript.size;

    return {
        facingMode,
        recordHex: rec ? '$' + hexLower(rec, 4) : '—',
        declaredCount,
        uniqueCount,
        duplicateGroups,
        paletteAddr: firstWithAnim?.paletteAddr ?? 0,
        paletteIndex: firstWithAnim?.paletteIndex ?? -1,
        paletteColors: firstWithAnim?.paletteColors ?? [],
        scriptPalette: firstWithAnim?.scriptPalette ?? null,
        facings,
    };
}
