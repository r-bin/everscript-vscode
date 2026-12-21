// Ownership: the Patcher's patch list — adding files (each applied alone to the clean ROM), refusing the same
// bytes twice, turning patches on and off, reordering, removing, re-applying all after a ROM switch. Asar
// sources are assembled onto a copy of the ROM (checksum fixing off, from the patch's folder so `incsrc`
// works). No `vscode`: the panel (panel.ts) owns the page and the ROM; the tests drive this directly.

import * as cp from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { crc32 } from '../../platform/crc32';
import { applyPatchFile, patchFormatOf, withoutGrowthFill } from '../../platform/patches';
import type { PatchEntry, PatcherOptions } from './model';
import { PALETTE_SIZE } from './cells';

export interface AddResult { added: PatchEntry | null; message?: string }

/** Asar from ASAR, then PATH, then the usual install folders; null when none. */
export function findAsar(): string | null {
    const exe = process.platform === 'win32' ? 'asar.exe' : 'asar';
    const dirs = [...String(process.env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin'];
    const candidates = [process.env.ASAR, ...dirs.filter(Boolean).map((d) => path.join(d, exe))];
    return candidates.find((f): f is string => !!f && fs.existsSync(f)) ?? null;
}

function assemble(clean: Uint8Array, file: string): Uint8Array {
    const bin = findAsar();
    if (!bin) throw new Error('needs Asar to assemble: put asar on PATH or set ASAR');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'everscript-patcher-'));
    try {
        const rom = path.join(dir, 'rom.sfc');
        fs.writeFileSync(rom, clean);
        const res = cp.spawnSync(bin, ['--fix-checksum=off', path.resolve(file), rom], { cwd: path.dirname(path.resolve(file)), encoding: 'utf8', timeout: 60000 });
        if (res.status !== 0) throw new Error(`Asar failed: ${(res.stderr || res.stdout || String(res.error ?? '')).trim().split('\n')[0]}`);
        return new Uint8Array(fs.readFileSync(rom));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export class PatcherSession {
    entries: PatchEntry[] = [];
    options: PatcherOptions = { autocorrect: false, fixChecksum: true };
    /** When soloing a single patch, its id and the previous enabled states so clicking Solo again restores them. */
    soloId: string | null = null;
    private soloRestore: Map<string, boolean> | null = null;
    /** Each entry's file bytes (Asar sources are read again from their path). */
    private raw = new Map<string, Uint8Array>();
    private next = 1;

    constructor(private clean: Uint8Array | null) {}

    get rom(): Uint8Array | null { return this.clean; }

    /** A new clean ROM: every patch applied again (a BPS made for another ROM then shows its error). */
    setRom(clean: Uint8Array | null): void {
        this.clean = clean;
        for (const e of this.entries) this.apply(e);
    }

    /** Adds a patch file; refused when the same bytes are already listed or the type is unknown. */
    add(name: string, bytes: Uint8Array, filePath: string | null, enabled = true): AddResult {
        const format = patchFormatOf(name);
        if (!format) return { added: null, message: `${name}: not a patch (.ips, .bps, .asm or a patched ROM)` };
        const crc = crc32(bytes);
        const twin = this.entries.find((e) => e.crc === crc && e.fileSize === bytes.length);
        if (twin) return { added: null, message: `${name} is already in the list${twin.name !== name ? ` as ${twin.name}` : ''} (same bytes)` };
        this.clearSolo();
        const entry: PatchEntry = { id: `p${this.next++}`, name: this.uniqueName(name), path: filePath, format, crc, fileSize: bytes.length, enabled,
            color: this.freeColor(), applied: null };
        this.raw.set(entry.id, bytes);
        this.apply(entry);
        this.entries.push(entry);
        return { added: entry, message: entry.error ? `${entry.name}: ${entry.error}` : undefined };
    }

    toggle(id: string, on?: boolean): void {
        const e = this.entries.find((x) => x.id === id);
        if (!e) return;
        this.clearSolo();
        e.enabled = on ?? !e.enabled;
    }

    /** Turns on only `id` (saving the prior states), or restores the prior states when `id` is already soloed. */
    solo(id: string): void {
        const target = this.entries.find((x) => x.id === id);
        if (!target || target.error) return;
        if (this.soloId === id && this.soloRestore) {
            for (const e of this.entries) {
                const prev = this.soloRestore.get(e.id);
                if (prev !== undefined && !e.error) e.enabled = prev;
            }
            this.clearSolo();
            return;
        }
        const snap = new Map<string, boolean>();
        for (const e of this.entries) snap.set(e.id, e.enabled);
        this.soloRestore = snap;
        this.soloId = id;
        for (const e of this.entries) {
            if (!e.error) e.enabled = e.id === id;
        }
    }

    setAllEnabled(on: boolean): void {
        this.clearSolo();
        for (const e of this.entries) if (!e.error) e.enabled = on;
    }

    remove(id: string): void {
        this.clearSolo();
        this.entries = this.entries.filter((e) => e.id !== id);
        this.raw.delete(id);
    }

    clear(): void {
        this.clearSolo();
        this.entries = [];
        this.raw.clear();
    }

    /** Re-reads files with a disk path (one entry when `id` is given, or all) and re-applies them. */
    reload(id?: string): { reloaded: number; errors: string[] } {
        const targets = id ? this.entries.filter((e) => e.id === id) : this.entries.filter((e) => !!e.path);
        let reloaded = 0;
        const errors: string[] = [];
        for (const e of targets) {
            if (!e.path) continue;
            try {
                const bytes = new Uint8Array(fs.readFileSync(e.path));
                this.raw.set(e.id, bytes);
                e.crc = crc32(bytes);
                e.fileSize = bytes.length;
                this.apply(e);
                reloaded++;
                if (e.error) errors.push(`${e.name}: ${e.error}`);
            } catch (err) {
                e.applied = null;
                e.error = `cannot read file: ${(err as Error).message}`;
                errors.push(`${e.name}: ${e.error}`);
            }
        }
        return { reloaded, errors };
    }

    private clearSolo(): void {
        this.soloId = null;
        this.soloRestore = null;
    }

    /** Moves an entry to `index` in the list: order decides which patch stays put (Autocorrect) and which wins (merge). */
    move(id: string, index: number): void {
        const from = this.entries.findIndex((e) => e.id === id);
        if (from < 0) return;
        const [e] = this.entries.splice(from, 1);
        this.entries.splice(Math.max(0, Math.min(index, this.entries.length)), 0, e);
    }

    /** What to remember between sessions: files with a path, in order, on or off. */
    remembered(): Array<{ path: string; enabled: boolean }> {
        return this.entries.filter((e) => e.path).map((e) => ({ path: e.path!, enabled: e.enabled }));
    }

    /** The first palette color no listed patch has (the page has PALETTE_SIZE; past that they repeat). */
    private freeColor(): number {
        for (let c = 0; ; c++) if (!this.entries.some((e) => e.color === c)) return c % PALETTE_SIZE;
    }

    private uniqueName(name: string): string {
        if (!this.entries.some((e) => e.name === name)) return name;
        const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
        for (let n = 2; ; n++) if (!this.entries.some((e) => e.name === `${stem} (${n})${ext}`)) return `${stem} (${n})${ext}`;
    }

    private apply(e: PatchEntry): void {
        e.applied = null;
        e.error = undefined;
        if (!this.clean) return;
        try {
            if (e.format === 'asar' && !e.path) throw new Error('an Asar source needs its folder: add it from VS Code or with Add Patch…');
            e.applied = e.format === 'asar'
                ? withoutGrowthFill(this.clean, { name: e.name, image: assemble(this.clean, e.path!), writes: null })
                : applyPatchFile(this.clean, e.name, this.raw.get(e.id)!, e.format);
        } catch (err) {
            e.applied = null;
            e.error = (err as Error).message.replace(`${e.name}: `, '');
        }
    }
}
