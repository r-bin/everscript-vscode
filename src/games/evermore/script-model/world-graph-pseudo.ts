// Ownership: intra-room pseudo-transition extraction (0x20, 0x21, 0x1B+0x43, 0x42) for WorldGraph.
// Pure; zero VS Code/DOM deps.

import { Instruction, Node, Operand, RoomScripts, ScriptRom, TEMP_AREA, facts, tree, walk } from '../script-vm';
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
    prepNote?: string;
}

export interface PseudoTransitionResult {
    edges: PseudoEdgeSpec[];
    extraLandings: Array<{ mapId: number; tileX: number; tileY: number }>;
}

interface TempRimWriter { rectSvg?: SvgRect; addr: number; value: number; }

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

const tempReadAddr = (node: Node): number | null => {
    const n = node.k === 'unary' ? node.arg : node;
    return n.k === 'read' && n.term.spec.kind === 'read' && n.term.spec.area === 'temp'
        ? TEMP_AREA + (n.term.value ?? 0)
        : null;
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

const rectEdgeDist = (a: SvgRect | undefined, b: SvgRect | undefined): number => {
    if (!a || !b) return Infinity;
    const dx = Math.max(0, Math.max(a.x1, b.x1) - Math.min(a.x2, b.x2));
    const dy = Math.max(0, Math.max(a.y1, b.y1) - Math.min(a.y2, b.y2));
    return Math.hypot(dx, dy);
};

function collectTempRimWriters(rom: ScriptRom, rs: RoomScripts, roomRects: ReadonlyMap<string, SvgRect>): TempRimWriter[] {
    const out: TempRimWriter[] = [];
    let stepIdx = 0;
    for (const t of rs.triggers) {
        if (t.kind !== 'step') continue;
        const index = stepIdx++;
        if (!rom.contains(t.script)) continue;
        const w = walk(rom, [t.script], false);
        const hasWarp = [...w.instructions.values()].some((ins) => [0x1B, 0x20, 0x21, 0x22, 0x42, 0x43].includes(ins.opcode));
        if (hasWarp) continue;
        const rectSvg = roomRects.get(`step-on:${index}`);
        for (const ins of w.instructions.values()) {
            const f = facts(ins);
            if (f.k === 'write' && f.area === 'temp' && f.value !== null) {
                out.push({ rectSvg, addr: f.addr, value: f.value });
            }
        }
    }
    return out;
}

function matchTempEqConst(ins: Instruction, dispatchAddr: number): number | null {
    if (ins.opcode !== 0x09 || ins.operands[0]?.k !== 'E') return null;
    const n = tree(ins.operands[0].expr);
    if (n.k !== 'binary' || n.op !== '==') return null;
    if (tempReadAddr(n.left) === dispatchAddr && n.right.k === 'const') return n.right.value;
    if (tempReadAddr(n.right) === dispatchAddr && n.left.k === 'const') return n.left.value;
    return null;
}

function resolveRandomPitDests(
    rom: ScriptRom,
    scriptEntry: number,
    w: ReturnType<typeof walk>,
    rectSvg: SvgRect | undefined,
    tpVars: ReadonlySet<string>,
    rimWriters: readonly TempRimWriter[],
): { pitIndex: number; destIndices: number[]; targets: Array<{ tileX: number; tileY: number; at: number }>; allCoords: Array<{ tileX: number; tileY: number; at: number }> } | null {
    const own = walk(rom, [scriptEntry], false);
    let dispatchAddr: number | null = null;
    let slotAddr: number | null = null;
    for (const ins of own.instructions.values()) {
        const f = facts(ins);
        if (f.k === 'write' && f.area === 'temp' && f.value === null && f.expr) {
            const src = tempReadAddr(tree(f.expr));
            if (src !== null) { dispatchAddr = f.addr; slotAddr = src; break; }
        }
    }
    if (dispatchAddr === null || slotAddr === null) return null;

    const sorted = [...w.instructions.entries()].sort((a, b) => a[0] - b[0]);
    const hasRandomRange = sorted.some(([, ins]) => {
        const f = facts(ins);
        return f.k === 'write' && f.area === 'temp' && f.addr === dispatchAddr && Boolean(f.expr?.terms.some((tm) => tm.subOp === 0x2B));
    });
    if (!hasRandomRange) return null;

    const indexCoords = new Map<number, { tileX: number; tileY: number; at: number }>();
    for (let i = 0; i < sorted.length - 1; i++) {
        const idx = matchTempEqConst(sorted[i][1], dispatchAddr);
        const [nextAddr, nextIns] = sorted[i + 1];
        if (idx === null || nextIns.opcode !== 0x1B) continue;
        const vx = constVal(nextIns.operands[0]), vy = constVal(nextIns.operands[1]);
        const tx = constVal(nextIns.operands[2]), ty = constVal(nextIns.operands[3]);
        if (vx !== null && vy !== null && tx !== null && ty !== null && tpVars.has(`${vx}:${vy}`)) {
            indexCoords.set(idx, { tileX: tx, tileY: ty, at: nextAddr });
        }
    }
    if (indexCoords.size < 2) return null;

    let pitIndex: number | null = null;
    let bestRimDist = Infinity;
    for (const rw of rimWriters) {
        if (rw.addr !== slotAddr) continue;
        const d = rectEdgeDist(rw.rectSvg, rectSvg);
        if (d <= 2 && d < bestRimDist) { bestRimDist = d; pitIndex = rw.value; }
    }
    if (pitIndex === null) {
        let bestCenter = Infinity;
        for (const [idx, c] of indexCoords) {
            const d = rectCenterDist(c.tileX, c.tileY, rectSvg);
            if (d <= 4 && d < bestCenter) { bestCenter = d; pitIndex = idx; }
        }
    }
    if (pitIndex === null) pitIndex = 0;

    const destIndices: number[] = [];
    if (pitIndex === 0) {
        destIndices.push(1);
    } else if (pitIndex < 4) {
        destIndices.push(0);
        if (pitIndex === 3) destIndices.push(1);
    } else {
        const lo = pitIndex >> 1;
        const hi = Math.max(lo, pitIndex - 2);
        for (let d = lo; d <= hi; d++) destIndices.push(d);
    }

    const targets = destIndices.map((d) => indexCoords.get(d)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (targets.length === 0) return null;
    return { pitIndex, destIndices, targets, allCoords: [...indexCoords.values()] };
}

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
    const rimWriters = collectTempRimWriters(rom, rs, roomRects);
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
            const pit = resolveRandomPitDests(rom, t.script, w, rectSvg, tpVars, rimWriters);
            if (pit) {
                const prepNote = `sandpit(pit #${pit.pitIndex} → #${pit.destIndices.join(',#')}; 1st fall → #0)`;
                for (const h of pit.targets) {
                    const sig = `${mapId}:${kind}:${index}:${h.tileX}:${h.tileY}`;
                    if (existingIntraSigs.has(sig)) continue;
                    edges.push({
                        sourceMap: mapId, kind, triggerIndex: index, ...(rectSvg ? { rectSvg } : {}),
                        scriptEntry: t.script, changeMapAt: h.at, tileX: h.tileX, tileY: h.tileY,
                        reason: 'pseudo_transition_router', prepNote,
                    });
                }
                for (const h of pit.allCoords) {
                    const lk = `${h.tileX}:${h.tileY}`;
                    if (!extraSeen.has(lk)) {
                        extraSeen.add(lk);
                        extraLandings.push({ mapId, tileX: h.tileX, tileY: h.tileY });
                    }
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
    }

    return { edges, extraLandings };
}
