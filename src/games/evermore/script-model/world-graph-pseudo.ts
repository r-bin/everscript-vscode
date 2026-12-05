// Ownership: intra-room pseudo-transition extraction (0x20, 0x21, 0x1B+0x43, 0x42) for WorldGraph.
// Pure; zero VS Code/DOM deps.

import { Operand, RoomScripts, ScriptRom, walk } from '../script-vm';
import type { SvgRect } from './world-graph-types';

export interface PseudoEdgeSpec {
    sourceMap: number;
    kind: 'step-on' | 'b-trigger';
    triggerIndex: number;
    rectSvg?: SvgRect;
    scriptEntry: number;
    changeMapAt: number;
    tileX: number;
    tileY: number;
    reason: 'pseudo_transition' | 'pseudo_transition_router';
}

export interface PseudoTransitionResult {
    edges: PseudoEdgeSpec[];
    extraLandings: Array<{ mapId: number; tileX: number; tileY: number }>;
}

const isPlayerEntity = (op: Operand | undefined): boolean => {
    if (!op || op.k !== 'E') return false;
    const terms = op.expr.terms;
    return terms.length === 1 && (terms[0].spec.name === 'active' || terms[0].spec.name === 'boy' || terms[0].spec.name === 'both');
};

const saveVarAddr = (op: Operand | undefined): number | null => {
    if (!op || op.k !== 'E') return null;
    const terms = op.expr.terms;
    if (terms.length !== 1) return null;
    const t = terms[0];
    return t.spec.kind === 'read' && t.spec.area === 'save' ? (t.value ?? null) : null;
};

const constVal = (op: Operand | undefined): number | null => {
    if (!op) return null;
    if (op.k === 'u8' || op.k === 'u16') return op.value;
    if (op.k === 'E' && op.expr.terms.length === 1 && op.expr.terms[0].spec.kind === 'const') {
        const n = Number(op.expr.terms[0].spec.name);
        return Number.isFinite(n) ? n : null;
    }
    return null;
};

const rectCenterDist = (x: number, y: number, r: SvgRect | undefined): number => {
    if (!r) return Infinity;
    return Math.hypot(x - (r.x1 + r.x2) / 2, y - (r.y1 + r.y2) / 2);
};

/** Scan one room's triggers for intra-room teleport/warp transitions (0x20, 0x21, 0x1B+0x43, 0x42). */
export function collectPseudoTransitions(
    rom: ScriptRom,
    mapId: number,
    rs: RoomScripts,
    roomRects: ReadonlyMap<string, SvgRect>,
    existingIntraSigs: ReadonlySet<string>,
): PseudoTransitionResult {
    const edges: PseudoEdgeSpec[] = [];
    const extraLandings: Array<{ mapId: number; tileX: number; tileY: number }> = [];
    const extraSeen = new Set<string>();
    let stepIdx = 0;
    let bIdx = 0;

    for (const t of rs.triggers) {
        if (!rom.contains(t.script)) continue;
        const kind: 'step-on' | 'b-trigger' = t.kind === 'step' ? 'step-on' : 'b-trigger';
        const index = t.kind === 'step' ? stepIdx++ : bIdx++;
        const rectSvg = roomRects.get(`${kind}:${index}`);
        const w = walk(rom, [t.script], true);

        const tpVars = new Set<string>();
        const directHits = new Map<string, { tileX: number; tileY: number; at: number }>();
        const tile42Hits = new Map<string, { tileX: number; tileY: number; at: number }>();

        for (const [addr, ins] of w.instructions) {
            if (ins.opcode === 0x20 || ins.opcode === 0x21) {
                const tx = constVal(ins.operands[0]);
                const ty = constVal(ins.operands[1]);
                if (tx !== null && ty !== null) directHits.set(`${tx}:${ty}`, { tileX: tx, tileY: ty, at: addr });
            } else if (ins.opcode === 0x43 && isPlayerEntity(ins.operands[0])) {
                const vx = saveVarAddr(ins.operands[1]);
                const vy = saveVarAddr(ins.operands[2]);
                if (vx !== null && vy !== null) tpVars.add(`${vx}:${vy}`);
            } else if (ins.opcode === 0x42 && isPlayerEntity(ins.operands[0])) {
                const tx = constVal(ins.operands[1]);
                const ty = constVal(ins.operands[2]);
                if (tx !== null && ty !== null && rectCenterDist(tx, ty, rectSvg) >= 6) {
                    tile42Hits.set(`${tx}:${ty}`, { tileX: tx, tileY: ty, at: addr });
                }
            }
        }

        if (tpVars.size > 0) {
            for (const [addr, ins] of w.instructions) {
                if (ins.opcode !== 0x1B) continue;
                const vx = constVal(ins.operands[0]);
                const vy = constVal(ins.operands[1]);
                const tx = constVal(ins.operands[2]);
                const ty = constVal(ins.operands[3]);
                if (vx !== null && vy !== null && tx !== null && ty !== null && tpVars.has(`${vx}:${vy}`)) {
                    directHits.set(`${tx}:${ty}`, { tileX: tx, tileY: ty, at: addr });
                }
            }
        }

        const hits = directHits.size > 0 ? [...directHits.values()] : [...tile42Hits.values()];
        if (hits.length === 0) continue;

        if (hits.length <= 4) {
            for (const h of hits) {
                const sig = `${mapId}:${kind}:${index}:${h.tileX}:${h.tileY}`;
                if (existingIntraSigs.has(sig)) continue;
                edges.push({
                    sourceMap: mapId, kind, triggerIndex: index, ...(rectSvg ? { rectSvg } : {}),
                    scriptEntry: t.script, changeMapAt: h.at, tileX: h.tileX, tileY: h.tileY,
                    reason: 'pseudo_transition',
                });
            }
        } else {
            let nearest = hits[0];
            let bestD = rectCenterDist(nearest.tileX, nearest.tileY, rectSvg);
            for (const h of hits) {
                const d = rectCenterDist(h.tileX, h.tileY, rectSvg);
                if (d < bestD) { bestD = d; nearest = h; }
            }
            const sig = `${mapId}:${kind}:${index}:${nearest.tileX}:${nearest.tileY}`;
            if (!existingIntraSigs.has(sig)) {
                edges.push({
                    sourceMap: mapId, kind, triggerIndex: index, ...(rectSvg ? { rectSvg } : {}),
                    scriptEntry: t.script, changeMapAt: nearest.at, tileX: nearest.tileX, tileY: nearest.tileY,
                    reason: 'pseudo_transition_router',
                });
            }
            for (const h of hits) {
                const lk = `${h.tileX}:${h.tileY}`;
                if (!extraSeen.has(lk)) {
                    extraSeen.add(lk);
                    extraLandings.push({ mapId, tileX: h.tileX, tileY: h.tileY });
                }
            }
        }
    }

    return { edges, extraLandings };
}
