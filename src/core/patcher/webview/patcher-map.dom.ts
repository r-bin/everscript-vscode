// Ownership: the Patcher's ROM map — one canvas row per bank, 128 cells a row, MB lines and labels in the
// left gutter, the extension (past the game's end, grown by whole MB) in its own tint. Each patch's bytes in
// its own color (--pt-c0…); two patches on one cell: stripes of both, with a red edge when they conflict;
// amber: the header checksum still to recompute. The patch hovered in the list is outlined and its hooks
// drawn as curved arrows to where they land (dashed red: into empty space). Colors come from the --pt-* /
// --ui-* tokens and are re-read when the theme changes. Hover reports the cell; the page decides what a click does.

import { busOf } from '../../../platform/patches/collisions';
import { CELL, CELLS_PER_ROW, PALETTE_SIZE } from '../cells';
import type { PatcherView, PatchRow } from '../model';

const GUTTER = 52;
const MIN_ROW = 3, MAX_ROW = 14;

interface Colors { clean: string; ext: string; ok: string; err: string; warn: string; line: string; mb: string; text: string; link: string; flash: string; bg: string; patch: string[] }

export interface MapHit { cell: number; from: number; to: number; bus: number | null; owners: string[]; state: number }

export class RomMap {
    private ctx: CanvasRenderingContext2D;
    private view: PatcherView | null = null;
    private colors!: Colors;
    private rowH = 6;
    private cellW = 4;
    private linked: PatchRow | null = null;
    private flash: [number, number] | null = null;

    constructor(private canvas: HTMLCanvasElement, private scroller: HTMLElement) {
        this.ctx = canvas.getContext('2d')!;
        this.readColors();
        new MutationObserver(() => { this.readColors(); this.draw(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        new ResizeObserver(() => { if (scroller.clientWidth > 0) this.draw(); }).observe(scroller);
    }

    private readColors(): void {
        const css = getComputedStyle(document.body);
        const v = (n: string) => css.getPropertyValue(n).trim() || 'gray';
        this.colors = { clean: v('--pt-clean'), ext: v('--pt-ext'), ok: v('--pt-ok'), err: v('--pt-err'), warn: v('--pt-warn'),
            line: v('--ui-line'), mb: v('--pt-mb'), text: v('--ui-fg-dim'), link: v('--ui-focus'), flash: v('--ui-fg'), bg: v('--ui-bg'),
            patch: Array.from({ length: PALETTE_SIZE }, (_, k) => v(`--pt-c${k}`)) };
    }

    set(view: PatcherView): void { this.view = view; this.draw(); }
    /** The patch under the pointer in the list: its cells outlined, its hooks drawn. */
    link(patch: PatchRow | null): void { this.linked = patch; this.draw(); }
    /** A collision's cells, outlined until the next call; scrolled into view. */
    show(first: number, last: number): void {
        this.flash = [first, last];
        this.draw();
        const y = Math.floor(first / CELLS_PER_ROW) * this.rowH;
        if (y < this.scroller.scrollTop || y > this.scroller.scrollTop + this.scroller.clientHeight - this.rowH) this.scroller.scrollTop = Math.max(0, y - this.scroller.clientHeight / 2);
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
        const owners = v.patches.filter((p) => p.runs.some(([a, b]) => cell >= a && cell <= b)).map((p) => p.name);
        return { cell, from, to: from + v.layout.cellBytes - 1, bus: busOf(from, v.rom.map), owners, state: v.cells[cell] };
    }

    draw(): void {
        const v = this.view, c = this.colors, ctx = this.ctx;
        const width = Math.max(200, this.scroller.clientWidth);
        const rows = v?.layout.rows ?? 0;
        this.rowH = Math.max(MIN_ROW, Math.min(MAX_ROW, Math.floor((this.scroller.clientHeight - 8) / Math.max(1, rows))));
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
        const w = Math.max(1, this.cellW - (this.cellW > 3 ? 0.5 : 0)), h = this.rowH - gap;
        const pc = (k: number) => c.patch[(k - 1) % PALETTE_SIZE];
        for (let i = 0; i < v.cells.length; i++) {
            const s = v.cells[i], state = s & 7, x = GUTTER + (i % CELLS_PER_ROW) * this.cellW, y = ((i / CELLS_PER_ROW) | 0) * this.rowH;
            const a = v.own1[i], b = v.own2[i];
            ctx.fillStyle = state === CELL.stale ? c.warn : state === CELL.checksum ? c.ok : a ? pc(a) : s & CELL.ext ? c.ext : c.clean;
            ctx.fillRect(x, y, w, h);
            if ((state === CELL.conflict || state === CELL.shared) && b) this.stripes(x, y, w, h, pc(b));
            if (state === CELL.conflict) { ctx.strokeStyle = c.err; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
        }
        this.gutter(v, width);
        if (this.linked) {
            this.outline(this.linked.runs, c.link, 1.5);
            for (const hk of this.linked.hooks) this.arrow(hk.from, hk.to, hk.broken ? c.err : c.patch[this.linked.color % PALETTE_SIZE], hk.broken);
        }
        if (this.flash) this.outline([this.flash], c.flash, 2);
    }

    /** MB lines across the map, the game's end, MB and bank labels on the left. */
    private gutter(v: PatcherView, width: number): void {
        const ctx = this.ctx, c = this.colors, L = v.layout;
        ctx.font = '10px ' + (getComputedStyle(document.body).getPropertyValue('--ui-mono') || 'monospace');
        ctx.textBaseline = 'middle';
        const labelEvery = Math.max(1, Math.ceil(12 / this.rowH));
        for (let row = 0; row < L.rows; row++) {
            const y = row * this.rowH;
            if (row % L.mbRows === 0) {
                ctx.fillStyle = c.mb;
                ctx.fillRect(0, y, width, 1);
                ctx.fillStyle = c.text;
                ctx.fillText(`${row / L.mbRows} MB`, 4, y + Math.max(6, this.rowH / 2));
            } else if (row % labelEvery === 0 && (row % L.mbRows) >= labelEvery) {
                const bus = busOf(row * L.bankBytes, v.rom!.map);
                if (bus !== null) { ctx.fillStyle = c.text; ctx.globalAlpha = 0.7; ctx.fillText('$' + (bus >> 16).toString(16).toUpperCase().padStart(2, '0'), 12, y + this.rowH / 2); ctx.globalAlpha = 1; }
            }
        }
        if (L.cleanRows < L.rows) {
            const y = L.cleanRows * this.rowH;
            ctx.strokeStyle = c.mb;
            ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(width, y + 0.5); ctx.stroke();
            ctx.setLineDash([]);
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
        for (let d = -h; d < w + h; d += Math.max(3, Math.min(w, h) * 0.8)) { ctx.beginPath(); ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y); ctx.stroke(); }
        ctx.restore();
    }

    /** A hook: a curved arrow from the cell of the jump to the cell it lands in. */
    private arrow(from: number, to: number, color: string, dashed: boolean): void {
        const ctx = this.ctx;
        const centre = (cell: number): [number, number] => [GUTTER + ((cell % CELLS_PER_ROW) + 0.5) * this.cellW, (((cell / CELLS_PER_ROW) | 0) + 0.5) * this.rowH];
        const [x0, y0] = centre(from), [x1, y1] = centre(to);
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(120, len * 0.25);
        const cx = (x0 + x1) / 2 + (dy / len) * bend, cy = (y0 + y1) / 2 - (dx / len) * bend;
        const path = () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = this.colors.bg; ctx.lineWidth = 4; ctx.globalAlpha = 0.7; path(); ctx.stroke();
        ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
        if (dashed) ctx.setLineDash([5, 4]);
        path(); ctx.stroke();
        ctx.setLineDash([]);
        // Head along the curve's last tangent; a dot where the jump is.
        const ang = Math.atan2(y1 - cy, x1 - cx), hd = 7;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - hd * Math.cos(ang - 0.45), y1 - hd * Math.sin(ang - 0.45));
        ctx.lineTo(x1 - hd * Math.cos(ang + 0.45), y1 - hd * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(x0, y0, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    private outline(runs: Array<[number, number]>, color: string, w: number): void {
        const ctx = this.ctx;
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        for (const [a, b] of runs) {
            for (let row = (a / CELLS_PER_ROW) | 0; row <= ((b / CELLS_PER_ROW) | 0); row++) {
                const c0 = Math.max(a, row * CELLS_PER_ROW) % CELLS_PER_ROW, c1 = Math.min(b, row * CELLS_PER_ROW + CELLS_PER_ROW - 1) % CELLS_PER_ROW;
                ctx.strokeRect(GUTTER + c0 * this.cellW - 1, row * this.rowH - 1, (c1 - c0 + 1) * this.cellW + 2, this.rowH + 1);
            }
        }
    }
}
