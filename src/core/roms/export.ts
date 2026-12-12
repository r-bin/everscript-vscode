// Ownership: what a tab's Export button does with a ROM it built (the shared button:
// src/core/webview/export-button.ts). Play stays the caller's (it knows what to hand the emulator);
// Export ROM, Export IPS patch and Export Asar patch write the file into one export folder beside the user's
// own ROM and open that folder with the file selected. The Asar patch is a folder of its own (the patch and its
// include/ headers) and also opens in the editor: it is meant to be read. No save dialog: the button prepares everything. Game-neutral; the game hands in the build's pieces
// and how to name its addresses (platform/snes/asar-patch.ts).


import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ipsDiff } from '../../platform';
import { asarPatch } from '../../platform/snes/asar-patch';
import type { AsarPatchInput } from '../../platform/snes/asar-patch';

/** The folder exports go to, inside the extension's storage (or the temp folder). */
const EXPORT_FOLDER = 'exports';

export interface RomExport {
    /** The built ROM. */
    rom: Uint8Array;
    /** The user's ROM it was built from: the IPS is made against it. */
    base: Uint8Array;
    /** The user's ROM file, or null: never written over. */
    basePath: string | null;
    /** The file name without extension. */
    name: string;
    target: 'rom' | 'ips' | 'asm';
    /** The extension's global storage folder. */
    storageDir?: string;
    /** For an Asar patch: what the build told (title, pieces, names); without it the patch is every changed byte. */
    asar?: Partial<Omit<AsarPatchInput, 'base' | 'rom'>>;
}

const EXT = { rom: '.sfc', ips: '.ips', asm: '.asm' } as const;

/** Write the export, open its folder with the file selected, and return the file's path. */
export function exportBuiltRom(x: RomExport): string {
    const stem = x.name.replace(/[^\w.-]+/g, '_') || 'export';
    // An Asar patch: the patch and its includes, in a folder named after it.
    const files: { path: string; bytes: Uint8Array }[] = x.target === 'asm'
        ? asarPatch({ title: stem, baseName: 'base', ...x.asar, base: x.base, rom: x.rom }, stem).map((f) => ({ path: path.join(stem, f.path), bytes: new TextEncoder().encode(f.text) }))
        : [{ path: stem + EXT[x.target], bytes: x.target === 'ips' ? ipsDiff(x.base, x.rom) : x.rom }];
    const dirs = [x.storageDir ? path.join(x.storageDir, EXPORT_FOLDER) : null, path.join(os.tmpdir(), 'everscript-' + EXPORT_FOLDER)];
    let lastError: unknown = null;
    for (const dir of dirs) {
        if (!dir) continue;
        const target = path.join(dir, files[0].path);
        if (x.basePath && files.some((f) => path.resolve(dir, f.path) === path.resolve(x.basePath!))) throw new Error('refusing to overwrite the ROM the export is built from');
        try {
            for (const f of files) {
                fs.mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true });
                fs.writeFileSync(path.join(dir, f.path), f.bytes);
            }
        } catch (e) { lastError = e; continue; }
        void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(target));
        if (x.target === 'asm') void vscode.window.showTextDocument(vscode.Uri.file(target), { preview: false });
        return target;
    }
    throw lastError instanceof Error ? lastError : new Error('could not write the export');
}
