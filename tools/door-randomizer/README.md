# tools/door-randomizer — Door Exit Extractor & Chaos Mode Patcher

Scans all 127 rooms of Secret of Evermore (US HiROM), extracts the swappable transition logic for every exit classified as a randomisable door (`coupled_door`, `shared_interior`, `selector_hub`, `one_way`), relocates each extracted exit script into the 4th MB ROM extension at a configurable offset, and replaces each in-place `0x22 load_map` with a 5-byte `0x29 call <u24> + 0x00 end` pointing to the extension.

## Usage

```sh
# Extract all randomisable doors to 0x318000 ($B1:8000) with vanilla wiring
npm run door:rando

# Extract at a custom 4th-MB offset
npm run door:rando -- --offset 0x338000 --out out/door-randomizer/custom.sfc

# Chaos Mode: symmetric 2-way door shuffle + cross-act invariant hygiene
npm run door:rando -- --chaos --seed 42 --report out/door-randomizer/report.md --spoiler out/door-randomizer/spoiler.json

# Coupled 1:1 doors only, dry-run validation
npm run door:rando -- --chaos --seed random --pool coupled --dry-run
```

## Options

| Flag | Default | Meaning |
|---|---|---|
| `--out <file>` | `out/door-randomizer/evermore-doors[-chaos-<seed>].sfc` | Output 4 MB HiROM file |
| `--offset <addr>` | `0x318000` (`$B1:8000`) | 4th-MB extension start (`0x308000..0x3FFFFF`, upper half `$8000..$FFFF`) |
| `--chaos` | off | Shuffle coupled 2-way doors symmetrically (`X ↔ Y`) and one-way doors among themselves |
| `--seed <n\|str\|random>` | `1` | Deterministic PRNG seed (or `random`) |
| `--pool <all\|coupled\|clean>` | `all` | `all`: all randomisable pools; `coupled`: mutual 1:1 pairs only; `clean`: `splitClean` + `good` quality only |
| `--no-cross-act-fix` | enabled in `--chaos` | Skip automatic act dog-breed, currency, music, palette, and pacified hygiene |
| `--room <hex,hex>` | all rooms | Restrict extraction to specific source rooms (e.g. `33,34`) |
| `--report <file>` | — | Write Markdown extraction, skip, and spoiler report |
| `--spoiler <file>` | — | Write JSON spoiler & allocation log |
| `--dry-run` | off | Run extraction, relocation, and post-patch verification in memory without writing a ROM |

## How It Works

1. **Classification:** Uses `buildWorldGraph` (`src/games/evermore/script-model/world-graph.ts`) and selects edges whose `shufflePool` is in `{coupled_door, shared_interior, selector_hub, one_way}`. Enter redirects, cutscenes, Windwalker flights, self-loops, and `attach_script` hooks stay untouched.
2. **In-place 5-byte replacement:** `0x22 load_map(x, y, map16)` is 5 bytes. Overwriting it in place with `0x29 <packed u24> 0x00` (`call` + `end`) keeps every script pointer, trigger table, and relative jump offset intact.
3. **4th-MB Extension (`ExtensionAllocator`):** Allocates relocated arrival scripts inside upper bank halves (`$8000..$FFFF`), never splits a script across a 64 KB bank boundary, and skips the `$80:D113` Mode 2 OOB read zone (`0x30E293..0x30E6D1`).
4. **Symmetric Chaos Pairing:** Every coupled 2-way pair `(A, B)` is shuffled via a fixed-point-free involution: for each new pair `(X, Y)`, exiting `X` calls `arrival(vanilla_partner(Y))` (landing in front of `Y`) and exiting `Y` calls `arrival(vanilla_partner(X))` (landing back in front of `X`).
5. **Post-Patch Verification:** Re-parses the patched 4 MB image with `ScriptRom` to verify every `0x29` target, extension `0x22` landing, trigger reachability, SNES checksum, and 2-way symmetry.
