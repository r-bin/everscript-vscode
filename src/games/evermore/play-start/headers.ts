// Ownership: the headers every Evermore Asar patch includes (asar/*.asm and the platform's snes.asm) and the values
// they define, which the tabs assemble their code against. Node only (reads the files once).

import { readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../../../platform/source-dir';
import type { AsarInclude } from '../../../platform/snes/asar-patch';
import { asarConstants } from '../../../platform/snes/patch-journal';

/**
 * The headers every Evermore patch includes, in order, and the values they define (constants and struct fields), which
 * the tabs assemble their code against: the SNES names (platform), then the game's RAM, values and script commands.
 */
const HEADERS: readonly { file: string; dir: 'platform' | 'game' }[] = [
    { file: 'snes.asm', dir: 'platform' }, { file: 'evermore-ram.asm', dir: 'game' }, { file: 'evermore.asm', dir: 'game' }, { file: 'evermore-script.asm', dir: 'game' },
];
let _header: { files: AsarInclude[]; values: Map<string, number>; ram: Map<string, number> } | null = null;
export function evermoreHeader(): { files: AsarInclude[]; values: Map<string, number>; ram: Map<string, number> } {
    if (!_header) {
        const here = join(sourceDir(__dirname), 'asar'), platform = join(sourceDir(__dirname), '..', '..', '..', 'platform', 'snes', 'asar');
        const files = HEADERS.map((h) => ({ file: h.file, text: readFileSync(join(h.dir === 'game' ? here : platform, h.file), 'utf8') }));
        const values = new Map<string, number>();
        let ram = new Map<string, number>();
        for (const f of files) {
            const defined = asarConstants(f.text, values);
            if (f.file === 'evermore-ram.asm') ram = defined;
            for (const [n, v] of defined) values.set(n, v);
        }
        _header = { files, values, ram };
    }
    return _header;
}
