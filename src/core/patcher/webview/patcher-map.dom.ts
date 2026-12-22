// Ownership: the Patcher's ROM map — one canvas row per bank, 128 cells a row, MB lines and labels in the
// left gutter, the extension (past the game's end, grown by whole MB) in its own tint. Each patch's bytes in
// its own color (--pt-c0…); two patches on one cell: stripes of both, with a red edge when they conflict.
// The header checksum is drawn as a crisp border + corner tick over the cell so it never masquerades as a
// patch color. Hovering or pinning a patch dims unrelated patch cells, outlines its runs, and draws its hooks
// as curved arrows (dashed red: into empty space). Colors come from --pt-* / --ui-* tokens and re-read on theme change.

import { busOf } from '../../../platform/patches/collisions';
import { CELL, CELLS_PER_ROW, PALETTE_SIZE } from '../cells';
import type { PatcherView, PatchRow } from '../model';

const GUTTER = 52;
const MIN_ROW = 3, MAX_ROW = 16;
const MIN_ZOOM = 1, MAX_ZOOM = 4;
const REG_COLORS = 6;

export type HooksMode = 'selected' | 'all' | 'off';

interface Colors {
    clean: string; ext: string; ok: string; err: string; warn: string; line: string; mb: string;
    text: string; link: string; flash: string; bg: string; patch: string[]; regions: string[];
}

export interface MapOwner { id: string; name: string; color: number }
export interface MapHit {
    cell: number; from: number; to: number; bus: number | null;
    owners: MapOwner[]; state: number;
    region: { kind: string; name: string } | null;
}

export class RomMap {
    private ctx: CanvasRenderingContext2D;
    private view: PatcherView | null = null;
    private colors!: Colors;
    private rowH = 6;
    private cellW = 4;
    private zoom = 1;
    private showRegions = false;
    private expertMode = false;
    private hooksMode: HooksMode = 'selected';
    private linked: PatchRow | null = null;
    private pinned: PatchRow | null = null;
    private flash: [number, number] | null = null;
    private hoveredCell: number | null = null;
    private onZoomChange?: (zoom: number) => void;

    constructor(private canvas: HTMLCanvasElement, private scroller: HTMLElement, onZoomChange?: (zoom: number) => void) {
        this.ctx = canvas.getContext('2d')!;
        this.onZoomChange = onZoomChange;
        this.readColors();
        new MutationObserver(() => { this.readColors(); this.draw(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        new ResizeObserver(() => { if (scroller.clientWidth > 0) this.draw(); }).observe(scroller);
        scroller.addEventListener('wheel', (ev) => this.onWheel(ev), { passive: false });
    }

    private readColors(): void {
        const css = getComputedStyle(document.body);
        const v = (n: string) => css.getPropertyValue(n).trim() || 'gray';
        this.colors = {
            clean: v('--pt-clean'), ext: v('--pt-ext'), ok: v('--pt-ok'), err: v('--pt-err'), warn: v('--pt-warn'),
            line: v('--ui-line'), mb: v('--pt-mb'), text: v('--ui-fg-dim'), link: v('--ui-focus'), flash: v('--ui-fg'), bg: v('--ui-bg'),
            patch: Array.from({ length: PALETTE_SIZE }, (_, k) => v(`--pt-c${k}`)),
            regions: Array.from({ length: REG_COLORS }, (_, k) => v(`--pt-reg-${k}`)),
        };
    }

    set(view: PatcherView): void {
        this.view = view;
        if (this.pinned) this.pinned = view.patches.find((p) => p.id === this.pinned!.id && p.enabled) ?? null;
        if (this.linked) this.linked = view.patches.find((p) => p.id === this.linked!.id && p.enabled) ?? null;
        this.draw();
    }

    /** Temporary hover link from the patch list. */
    link(patch: PatchRow | null): void {
        if (this.linked?.id === patch?.id) return;
        this.linked = patch;
        this.draw();
    }

    /** Persistent focused patch (clicked in the list). */
    pin(patch: PatchRow | null): void {
        this.pinned = patch;
        this.draw();
    }

    setShowRegions(on: boolean): void { this.showRegions = on; this.draw(); }
    setExpertMode(on: boolean): void { this.expertMode = on; this.draw(); }
    setHooksMode(mode: HooksMode): void { this.hooksMode = mode; this.draw(); }
    setHoveredCell(cell: number | null): void {
        if (this.hoveredCell === cell) return;
        this.hoveredCell = cell;
        this.draw();
    }

    getZoom(): number { return this.zoom; }
    fit(): void { this.setZoom(1); this.scroller.scrollTop = 0; }
    setZoom(next: number, anchorClientY?: number): void {
        const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(next * 100) / 100));
        if (clamped === this.zoom) return;
        const oldRowH = this.rowH;
        const rect = this.scroller.getBoundingClientRect();
        const offsetY = anchorClientY !== undefined ? anchorClientY - rect.top : this.scroller.clientHeight / 2;
        const rowAtAnchor = (this.scroller.scrollTop + offsetY) / Math.max(1, oldRowH);
        this.zoom = clamped;
        this.draw();
        if (oldRowH > 0) this.scroller.scrollTop = Math.max(0, rowAtAnchor * this.rowH - offsetY);
        this.onZoomChange?.(this.zoom);
    }

    private onWheel(ev: WheelEvent): void {
        if (!ev.ctrlKey && !ev.metaKey) return;
        ev.preventDefault();
        const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
        const clamped = Math.max(-120, Math.min(120, dy));
        this.setZoom(this.zoom * Math.exp(-clamped * 0.008), ev.clientY);
    }

    /** Selects a cell range and scrolls it into view; pass null to clear. */
    show(first: number | null, last?: number): void {
        if (first === null) { this.flash = null; this.draw(); return; }
        this.flash = [first, last ?? first];
        this.draw();
        const y = Math.floor(first / CELLS_PER_ROW) * this.rowH;
        if (y < this.scroller.scrollTop || y > this.scroller.scrollTop + this.scroller.clientHeight - this.rowH) {
            this.scroller.scrollTop = Math.max(0, y - this.scroller.clientHeight / 2);
        }
    }

    /** Looks up the clean ROM region at `cell` using the compact RLE table. */
    regionAt(cell: number): { kind: string; name: string; kindIdx: number } | null {
        const v = this.view;
        if (!v || !v.cellRegion.length) return null;
        let lo = 0, hi = v.cellRegion.length - 1;
        while (lo <= hi) {
            const m = (lo + hi) >> 1;
            const entry = v.cellRegion[m];
            if (cell < entry[0]) hi = m - 1;
            else if (cell > entry[1]) lo = m + 1;
            else return { kind: v.regionKinds[entry[2]] ?? '', name: v.regionNames[entry[3]] ?? '', kindIdx: entry[2] };
        }
        return null;
    }

    hit(ev: MouseEvent): MapHit | null {
        const v = this.view;
        if (!v || !v.rom) return null;
        const r = this.canvas.getBoundingClientRect();
        const x = ev.clientX - r.left - GUTTER, y = ev.clientY - r.top;
        if (x < 0) return null;
        const col = Math.min(CELLS_PER_ROW - 1, Math.floor(x / this.cellW)), row = Math.floor(y / this.rowH);
        const cell = row * CELLS_PER_ROW + col;
        if (row < 0 || cell >= v.cells.length) return null;
        const from = cell * v.layout.cellBytes;
        const owners = v.patches
            .filter((p) => p.enabled && p.runs.some(([a, b]) => cell >= a && cell <= b))
            .map((p) => ({ id: p.id, name: p.name, color: p.color }));
        const reg = this.regionAt(cell);
        return {
            cell, from, to: from + v.layout.cellBytes - 1, bus: busOf(from, v.rom.map),
            owners, state: v.cells[cell],
            region: reg ? { kind: reg.kind, name: reg.name } : null,
        };
    }

    private focusContains(patch: PatchRow, cell: number): boolean {
        for (let i = 0; i < patch.runs.length; i++) {
            const [a, b] = patch.runs[i];
            if (cell >= a && cell <= b) return true;
        }
        return false;
    }

    draw(): void {
        const v = this.view, c = this.colors, ctx = this.ctx;
        const width = Math.max(200, this.scroller.clientWidth);
        const rows = v?.layout.rows ?? 0;
        const availH = Math.max(120, this.scroller.clientHeight - 8);
        const baseRowH = Math.max(MIN_ROW, Math.min(MAX_ROW, Math.floor(availH / Math.max(1, rows))));
        this.rowH = Math.max(MIN_ROW, Math.min(MAX_ROW * MAX_ZOOM, Math.round(baseRowH * this.zoom)));
        this.cellW = (width - GUTTER) / CELLS_PER_ROW;
        const height = Math.max(1, rows * this.rowH);
        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
        this.canvas.style.width = width + 'px';
        this.canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        if (!v || !v.rom) return;

        const gap = this.rowH >= 5 ? 1 : 0;
        const w = Math.max(1, this.cellW - (this.cellW > 3 ? 0.5 : 0)), h = Math.max(1, this.rowH - gap);
        const pc = (k: number) => c.patch[(k - 1) % PALETTE_SIZE];
        const focusPatch = this.linked ?? this.pinned;

        // Walk RLE region array once while drawing cells if region backdrop is active.
        let regIdx = 0;
        const rle = this.showRegions && v.annotated ? v.cellRegion : null;

        for (let i = 0; i < v.cells.length; i++) {
            const s = v.cells[i], state = s & 7;
            const x = GUTTER + (i % CELLS_PER_ROW) * this.cellW;
            const y = ((i / CELLS_PER_ROW) | 0) * this.rowH;
            const a = v.own1[i], b = v.own2[i];
            const isExt = !!(s & CELL.ext);

            let regFill: string | null = null;
            if (rle && !a && !isExt) {
                while (regIdx < rle.length && rle[regIdx][1] < i) regIdx++;
                if (regIdx < rle.length && rle[regIdx][0] <= i) regFill = c.regions[rle[regIdx][2] % REG_COLORS];
            }

            const dim = focusPatch && a && !this.focusContains(focusPatch, i);
            ctx.fillStyle = a ? pc(a) : isExt ? c.ext : regFill ?? c.clean;
            if (dim) {
                ctx.fillStyle = isExt ? c.ext : c.clean;
                ctx.fillRect(x, y, w, h);
                ctx.globalAlpha = 0.28;
                ctx.fillStyle = pc(a);
                ctx.fillRect(x, y, w, h);
                ctx.globalAlpha = 1;
            } else {
                ctx.fillRect(x, y, w, h);
            }

            if ((state === CELL.conflict || state === CELL.shared) && b) {
                ctx.globalAlpha = dim ? 0.28 : 1;
                this.stripes(x, y, w, h, pc(b));
                ctx.globalAlpha = 1;
            }
            if (state === CELL.conflict) {
                ctx.strokeStyle = c.err;
                ctx.lineWidth = 1;
                ctx.globalAlpha = dim ? 0.45 : 1;
                ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
                ctx.globalAlpha = 1;
            }
            if (v.checksumCell === i && v.checksum !== 'untouched' && v.checksum !== 'none') {
                this.drawChecksumMark(x, y, w, h, v.checksum === 'fixed' ? c.ok : c.warn);
            }
        }

        this.gutter(v, width);

        if (this.hoveredCell !== null && this.hoveredCell < v.cells.length) {
            this.outline([[this.hoveredCell, this.hoveredCell]], c.flash, 1, 0.55);
        }
        if (focusPatch) {
            this.outline(focusPatch.runs, c.link, 1.5, 1);
        }
        if (this.expertMode) {
            for (const p of v.patches) if (p.enabled) for (const b of p.blocks) if (b.suspicious) this.outline([[b.fromCell, b.toCell]], c.warn, 1.5, 0.9, true);
            if (this.hooksMode === 'all') {
                for (const p of v.patches) {
                    if (!p.enabled) continue;
                    const dim = focusPatch && focusPatch.id !== p.id ? 0.2 : 0.85;
                    for (const hk of (p.pointers.length ? p.pointers : p.hooks)) this.arrow(hk.from, hk.to, hk.broken ? c.err : c.patch[p.color % PALETTE_SIZE], hk.broken, dim);
                }
            } else if (this.hooksMode === 'selected' && focusPatch) {
                for (const hk of (focusPatch.pointers.length ? focusPatch.pointers : focusPatch.hooks)) this.arrow(hk.from, hk.to, hk.broken ? c.err : c.patch[focusPatch.color % PALETTE_SIZE], hk.broken, 1);
            }
        }
        if (this.flash) {
            this.outline([this.flash], c.bg, 3.5, 0.9);
            this.outline([this.flash], c.flash, 1.75, 1);
        }
    }

    /** Crisp border + top-right corner triangle so the checksum never looks like a green patch. */
    private drawChecksumMark(x: number, y: number, w: number, h: number, color: string): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
        const tri = Math.min(w, h, 5);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x + w, y);
        ctx.lineTo(x + w - tri, y);
        ctx.lineTo(x + w, y + tri);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /** MB lines across the map, the game's end, MB and bank labels on the left. */
    private gutter(v: PatcherView, width: number): void {
        const ctx = this.ctx, c = this.colors, L = v.layout;
        ctx.font = '10px ' + (getComputedStyle(document.body).getPropertyValue('--ui-mono') || 'monospace');
        ctx.textBaseline = 'middle';
        const labelEvery = Math.max(1, Math.ceil(13 / this.rowH));
        for (let row = 0; row < L.rows; row++) {
            const y = row * this.rowH;
            if (row % L.mbRows === 0) {
                ctx.fillStyle = c.mb;
                ctx.fillRect(0, y, width, 1);
                ctx.fillStyle = c.text;
                ctx.fillText(`${row / L.mbRows} MB`, 4, y + Math.max(6, Math.min(9, this.rowH / 2 + 1)));
            } else if (this.expertMode && row % labelEvery === 0 && (row % L.mbRows) >= labelEvery && (L.mbRows - (row % L.mbRows)) * this.rowH >= 10) {
                const bus = busOf(row * L.bankBytes, v.rom!.map);
                if (bus !== null) {
                    ctx.fillStyle = c.text;
                    ctx.globalAlpha = 0.72;
                    ctx.fillText('$' + (bus >> 16).toString(16).toUpperCase().padStart(2, '0'), 12, y + this.rowH / 2);
                    ctx.globalAlpha = 1;
                }
            }
        }
        if (L.cleanRows < L.rows) {
            const y = L.cleanRows * this.rowH;
            ctx.save();
            ctx.strokeStyle = c.mb;
            ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(width, y + 0.5); ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '10px ' + (getComputedStyle(document.body).getPropertyValue('--ui-font') || 'sans-serif');
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillStyle = c.text;
            ctx.globalAlpha = 0.78;
            ctx.fillText(this.expertMode ? 'Extension' : 'Extra space', width - 4, y + 2);
            ctx.restore();
        }
        ctx.fillStyle = c.mb;
        ctx.fillRect(0, L.rows * this.rowH - 1, width, 1);
    }

    /** Diagonal stripes of a second patch's color over a cell. */
    private stripes(x: number, y: number, w: number, h: number, color: string): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, Math.min(w, h) / 3);
        const step = Math.max(3, Math.min(w, h) * 0.8);
        for (let d = -h; d < w + h; d += step) { ctx.beginPath(); ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y); ctx.stroke(); }
        ctx.restore();
    }

    /** A hook: a curved arrow from the cell of the jump to the cell it lands in. */
    private arrow(from: number, to: number, color: string, dashed: boolean, alpha: number): void {
        const ctx = this.ctx;
        const centre = (cell: number): [number, number] => [GUTTER + ((cell % CELLS_PER_ROW) + 0.5) * this.cellW, (((cell / CELLS_PER_ROW) | 0) + 0.5) * this.rowH];
        const [x0, y0] = centre(from), [x1, y1] = centre(to);
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(120, len * 0.25);
        const cx = (x0 + x1) / 2 + (dy / len) * bend, cy = (y0 + y1) / 2 - (dx / len) * bend;
        const path = () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = this.colors.bg; ctx.lineWidth = 4; ctx.globalAlpha = 0.65 * alpha; path(); ctx.stroke();
        ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
        if (dashed) ctx.setLineDash([5, 4]);
        path(); ctx.stroke();
        ctx.setLineDash([]);
        const ang = Math.atan2(y1 - cy, x1 - cx), hd = 7;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - hd * Math.cos(ang - 0.45), y1 - hd * Math.sin(ang - 0.45));
        ctx.lineTo(x1 - hd * Math.cos(ang + 0.45), y1 - hd * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(x0, y0, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    private outline(runs: Array<[number, number]>, color: string, w: number, alpha: number, dashed = false): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.globalAlpha = alpha;
        if (dashed) ctx.setLineDash([4, 3]);
        for (const [a, b] of runs) {
            for (let row = (a / CELLS_PER_ROW) | 0; row <= ((b / CELLS_PER_ROW) | 0); row++) {
                const c0 = Math.max(a, row * CELLS_PER_ROW) % CELLS_PER_ROW;
                const c1 = Math.min(b, row * CELLS_PER_ROW + CELLS_PER_ROW - 1) % CELLS_PER_ROW;
                ctx.strokeRect(GUTTER + c0 * this.cellW - 1, row * this.rowH - 1, (c1 - c0 + 1) * this.cellW + 2, this.rowH + 1);
            }
        }
        ctx.restore();
    }
}
