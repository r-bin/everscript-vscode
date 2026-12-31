// Ownership: fluid categories, preset metadata, room mappings, and settings validation.
// Pure TS (Node- and browser-safe); zero DOM, Node, or VS Code dependencies.

export type FluidCategory = 'water' | 'lava' | 'waterfall' | 'swamp';

export interface FluidPreset {
    readonly id: string;
    readonly category: FluidCategory;
    readonly label: string;
    readonly style: string;
    /** Pixel grid multiplier relative to native SNES 256x224: 1 = SNES, 2 = half-SNES HD-2D, 0 = full output resolution. */
    readonly grid: 0 | 1 | 2;
    readonly summary: string;
}

export interface FluidCategoryMeta {
    readonly id: FluidCategory;
    readonly label: string;
    readonly shortLabel: string;
    readonly occurrenceNote: string;
    readonly defaultPreset: string;
    readonly defaultRoomId: number;
}

export interface FluidConfig {
    readonly enabled: boolean;
    readonly animate: boolean;
    readonly shorelineEffects: boolean;
    readonly selected: Record<FluidCategory, string>;
}

export interface FluidRoomEntry {
    readonly roomId: number;
    readonly hex: string;
    readonly name: string;
    readonly area: string;
    readonly categories: readonly FluidCategory[];
}

export const FLUID_CATEGORIES: readonly FluidCategoryMeta[] = [
    {
        id: 'water',
        label: 'Water',
        shortLabel: 'Water',
        occurrenceNote: 'Most common (16+ rooms: Crustacia, Nobilia, Dark Forest, Aquagoth)',
        defaultPreset: 'water-hd2d-lake',
        defaultRoomId: 0x07,
    },
    {
        id: 'lava',
        label: 'Lava',
        shortLabel: 'Lava',
        occurrenceNote: 'Volcano Core & volcanic chambers (5 rooms: 0x3b, 0x3c, 0x3d, 0x3f, 0x52)',
        defaultPreset: 'v20',
        defaultRoomId: 0x3f,
    },
    {
        id: 'waterfall',
        label: 'Waterfalls & Rapids',
        shortLabel: 'Waterfalls',
        occurrenceNote: 'Cascades, rapids & fountains (5+ rooms: 0x6b, 0x6a, 0x4c, 0x69, 0x0b)',
        defaultPreset: 'fall-hd2d-mist',
        defaultRoomId: 0x6b,
    },
    {
        id: 'swamp',
        label: 'Swamp / Quicksand / Sludge',
        shortLabel: 'Swamp & Sludge',
        occurrenceNote: 'Bogs, desert quicksand & sewers (7 rooms: 0x65, 0x66, 0x40, 0x59, 0x5a, 0x12, 0x79)',
        defaultPreset: 'swamp-hd2d-ooze',
        defaultRoomId: 0x40,
    },
];

export const FLUID_PRESETS: readonly FluidPreset[] = [
    // -- Water (default: water-hd2d-lake) --
    { id: 'vanilla', category: 'water', label: 'Vanilla (Unmodified)', style: 'Original', grid: 0, summary: 'Leaves the original game pixels untouched.' },
    { id: 'water-hd2d-lake', category: 'water', label: 'HD-2D Cerulean Lake (Default)', style: 'HD-2D Remaster', grid: 2, summary: 'Anchored on fam 31 #295aa5 with calm shallows, moving caustics, ledge drop-shadows, and soft foam meniscus.' },
    { id: 'water-vanilla-grain', category: 'water', label: 'Vanilla Cerulean + Subtle Grain', style: 'Pure Evermore', grid: 1, summary: 'Exact fam 31 palette with gentle animated mottling and quiet shoreline darkening.' },
    { id: 'water-evermore-ripples', category: 'water', label: 'Classic 16-Bit Wave Ripples', style: 'Classic SNES', grid: 1, summary: '6-color SNES ramp with Bayer-dithered horizontal wave bands and subtle glints.' },
    { id: 'water-shore-shadows', category: 'water', label: 'Shoreline-Rimmed Pool & Foam', style: 'Readability First', grid: 1, summary: 'Serene cerulean interior with a crisp shallow cyan shelf, foam edge, and directional bank shadows.' },
    { id: 'water-sun-caustics', category: 'water', label: 'Sunlit Caustics & Shallows', style: 'Evermore x Real', grid: 2, summary: 'Soft Voronoi caustic web shimmering slowly across warm-lit turquoise shallows.' },
    { id: 'water-deep-cobalt', category: 'water', label: 'Deep Cobalt River', style: 'Moody', grid: 2, summary: 'Richer, deeper royal-cobalt currents tuned for caves, Aquagoth, and night scenes.' },
    { id: 'water-real-shallows', category: 'water', label: 'Real Clear Shallows & Waves', style: 'Real', grid: 0, summary: 'High-res layered ripples transitioning from sunlit aqua shallows to deep marine blue.' },

    // -- Lava (default: v20) --
    { id: 'vanilla', category: 'lava', label: 'Vanilla (Unmodified)', style: 'Original', grid: 0, summary: 'Leaves the original game pixels untouched.' },
    { id: 'v20', category: 'lava', label: 'V20 - HD-2D Volcanic Lake (Default)', style: 'HD-2D Remaster', grid: 2, summary: 'Recommended sweet spot: #C86E2C vanilla heart, calm convection swells, faint skin threads, ledge shadows, understated blisters, and quiet sparks.' },
    { id: 'v11', category: 'lava', label: 'V11 - Vanilla Terracotta + SNES Grain', style: 'Pure Evermore', grid: 1, summary: 'Closest to vanilla #C06828 with quiet +/-1-2 step mottling, 1-texel rust shore rim, and tiny warm blisters.' },
    { id: 'v12', category: 'lava', label: 'V12 - Vanilla HDMA Depth & Slow Currents', style: 'Upgraded Vanilla', grid: 1, summary: 'Restrained top-to-bottom depth shift, horizontal scanline shimmer, and lazy low-contrast currents.' },
    { id: 'v13', category: 'lava', label: 'V13 - Thick Viscous Swells', style: 'Classic SNES', grid: 1, summary: 'Tight 6-color muted palette (no black/white), broad pillowy swells, and 3-5 texel dome blisters.' },
    { id: 'v14', category: 'lava', label: 'V14 - Shoreline-Rimmed Terracotta Pool', style: 'Readability First', grid: 1, summary: 'Calm matte pool with concentric ripples, 2-3 texel oxidized-rust collar, and directional ledge drop-shadows.' },
    { id: 'v15', category: 'lava', label: 'V15 - Subsurface Convection Glow', style: 'Evermore x Real', grid: 1, summary: 'Broad slow thermal blooms pulsing gently under semi-opaque terracotta skin plus sparse 1-texel sparks.' },
    { id: 'v16', category: 'lava', label: 'V16 - Calm Molten Silt & Slag Flecks', style: 'Geological SNES', grid: 1, summary: '~82% clean warm terracotta lake with ~18% crisp burnt-brown slag flakes drifting and gathering in coves.' },
    { id: 'v17', category: 'lava', label: 'V17 - Real Daylight Lava Lake', style: 'Real (Calm)', grid: 0, summary: 'Erta Ale daylight look: silky terracotta magma laced with thin reddish-brown cooling skin threads.' },
    { id: 'v18', category: 'lava', label: 'V18 - Real Fresh Molten Pahoehoe Sheet', style: 'Real (Viscous)', grid: 0, summary: 'Heavy matte-terracotta liquid folds curving around islands with warm dark-rust cooling creases.' },
    { id: 'v19', category: 'lava', label: 'V19 - Thermal Haze & Soft Blisters', style: 'Real Vanilla', grid: 0, summary: 'Dusty #C26929 magma with fine viscous grain, low-relief burbling blisters, and fading ripples.' },
    { id: 'v01', category: 'lava', label: 'V01 - Classic Crusted Magma (Dramatic)', style: 'Round-1 SNES', grid: 1, summary: 'High-contrast 8-color swirling molten pillows with dark crimson seams and chilled shore rims.' },
    { id: 'v03', category: 'lava', label: 'V03 - HDMA Heat-Wave & Pixel-Boil (Dramatic)', style: 'Round-1 SNES', grid: 1, summary: 'Bright fiery lake with scanline wobble, depth banding, and stepped pixel blisters.' },
    { id: 'v05', category: 'lava', label: 'V05 - Pixel Pahoehoe Ropy Flow (Dramatic)', style: 'Round-1 Hybrid', grid: 1, summary: 'Braided dark-crested ropy folds glowing incandescent in the troughs.' },
    { id: 'v08', category: 'lava', label: 'V08 - Real Kilauea Pahoehoe (Dramatic)', style: 'Round-1 Real', grid: 0, summary: 'Silvery-charcoal rippled basaltic skin torn by jagged blackbody incandescent cracks.' },
    { id: 'v09', category: 'lava', label: 'V09 - Real Viscous Magma River (Dramatic)', style: 'Round-1 Real', grid: 0, summary: 'Etna-style streaming crimson/amber shear streaks carrying rough dark clinker rafts.' },

    // -- Waterfalls & Rapids (default: fall-hd2d-mist) --
    { id: 'vanilla', category: 'waterfall', label: 'Vanilla (Unmodified)', style: 'Original', grid: 0, summary: 'Leaves the original game pixels untouched.' },
    { id: 'fall-hd2d-mist', category: 'waterfall', label: 'HD-2D Cascading Mist (Default)', style: 'HD-2D Remaster', grid: 2, summary: 'Downward-advected aqua ribbons, aerated foam spray bands, soft cliffside shadows, and mist flecks.' },
    { id: 'fall-evermore-streaks', category: 'waterfall', label: 'Classic 16-Bit Streaks', style: 'Pure Evermore', grid: 1, summary: 'Exact fam 316 slate-to-ice palette with crisp vertical animated waterfall streaks and Bayer dithering.' },
    { id: 'fall-foam-cascade', category: 'waterfall', label: 'Foaming Whitewater Rapids', style: 'Energetic SNES', grid: 1, summary: 'Heavier churning white-aqua crests and surging plunge-pool foam bands.' },
    { id: 'fall-real-rapids', category: 'waterfall', label: 'Real Churning Rapids', style: 'Real', grid: 0, summary: 'High-res turbulent directional-shaded ribbons of cobalt water and seafoam spray.' },

    // -- Swamp / Quicksand / Sludge (default: swamp-hd2d-ooze) --
    { id: 'vanilla', category: 'swamp', label: 'Vanilla (Unmodified)', style: 'Original', grid: 0, summary: 'Leaves the original game pixels untouched.' },
    { id: 'swamp-hd2d-ooze', category: 'swamp', label: 'HD-2D Murky Mire (Default)', style: 'HD-2D Remaster', grid: 2, summary: 'Deep jade-moss bog with drifting algae filaments, subtle bank shadows, and slow gas blisters.' },
    { id: 'swamp-evermore-mire', category: 'swamp', label: 'Classic 16-Bit Bog', style: 'Pure Evermore', grid: 1, summary: 'Muted 6-color pine-green palette with quiet Bayer-dithered scum patches.' },
    { id: 'swamp-bubbling-bog', category: 'swamp', label: 'Bubbling Marsh Gas', style: 'Animated SNES', grid: 1, summary: 'Slow-rising marsh-gas blisters with pale moss rings over dark emerald sludge.' },
    { id: 'swamp-quicksand-drift', category: 'swamp', label: 'Drifting Quicksand', style: 'Desert Variant', grid: 2, summary: 'Warm ochre-sand swirls pulling inward for Quicksand Field.' },
    { id: 'swamp-toxic-sludge', category: 'swamp', label: 'Sewer Alchemical Sludge', style: 'Gothica Variant', grid: 2, summary: 'Olive-chartreuse glowing ooze tuned for Ebon Keep and Ivor Tower sewers.' },
];

export const DEFAULT_FLUID_CONFIG: FluidConfig = {
    enabled: true,
    animate: true,
    shorelineEffects: true,
    selected: {
        water: 'water-hd2d-lake',
        lava: 'v20',
        waterfall: 'fall-hd2d-mist',
        swamp: 'swamp-hd2d-ooze',
    },
};

export const FLUID_ROOMS: readonly FluidRoomEntry[] = [
    // Water
    { roomId: 0x07, hex: '0x07', name: 'Crustacia west shore', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x4f, hex: '0x4f', name: 'Crustacia east shore', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x68, hex: '0x68', name: 'Crustacia outside', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x04, hex: '0x04', name: 'Crustacia fire pit', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x05, hex: '0x05', name: 'Antiqua desert oasis', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x06, hex: '0x06', name: 'Pyramid outside', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x2f, hex: '0x2f', name: 'Horace camp', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x0b, hex: '0x0b', name: 'Nobilia palace grounds', area: 'Antiqua', categories: ['water', 'waterfall'] },
    { roomId: 0x21, hex: '0x21', name: 'Dark Forest entrance', area: 'Gothica', categories: ['water'] },
    { roomId: 0x1f, hex: '0x1f', name: 'Dark Forest clearing', area: 'Gothica', categories: ['water'] },
    { roomId: 0x6d, hex: '0x6d', name: 'Aquagoth chamber', area: 'Antiqua', categories: ['water'] },
    { roomId: 0x53, hex: '0x53', name: 'Arrival in Antiqua', area: 'Antiqua', categories: ['water', 'waterfall'] },
    // Lava
    { roomId: 0x3f, hex: '0x3f', name: 'Volcano boss chamber', area: 'Prehistoria', categories: ['lava'] },
    { roomId: 0x3b, hex: '0x3b', name: 'Volcano second chamber', area: 'Prehistoria', categories: ['lava'] },
    { roomId: 0x3c, hex: '0x3c', name: 'Volcano first chamber', area: 'Prehistoria', categories: ['lava'] },
    { roomId: 0x3d, hex: '0x3d', name: 'Volcano pipe maze', area: 'Prehistoria', categories: ['lava'] },
    { roomId: 0x52, hex: '0x52', name: 'Volcano top', area: 'Prehistoria', categories: ['lava'] },
    // Waterfalls & Rapids
    { roomId: 0x6b, hex: '0x6b', name: 'Waterfall', area: 'Antiqua', categories: ['waterfall', 'water'] },
    { roomId: 0x6a, hex: '0x6a', name: 'Arrival waterfall scene', area: 'Antiqua', categories: ['waterfall', 'water'] },
    { roomId: 0x4c, hex: '0x4c', name: 'Nobilia fountain', area: 'Antiqua', categories: ['waterfall', 'water'] },
    { roomId: 0x69, hex: '0x69', name: 'Volcano path', area: 'Prehistoria', categories: ['waterfall', 'water'] },
    // Swamp / Quicksand / Sludge
    { roomId: 0x40, hex: '0x40', name: 'Swamp south of Gomi tower', area: 'Gothica', categories: ['swamp'] },
    { roomId: 0x65, hex: '0x65', name: 'Prehistoria swamp main', area: 'Prehistoria', categories: ['swamp'] },
    { roomId: 0x66, hex: '0x66', name: 'Prehistoria swamp west', area: 'Prehistoria', categories: ['swamp'] },
    { roomId: 0x59, hex: '0x59', name: 'Quicksand Field desert', area: 'Prehistoria', categories: ['swamp'] },
    { roomId: 0x5a, hex: '0x5a', name: 'Quicksand Acid Rain giver', area: 'Prehistoria', categories: ['swamp', 'water'] },
    { roomId: 0x12, hex: '0x12', name: 'Ebon Keep sewers', area: 'Gothica', categories: ['swamp'] },
    { roomId: 0x79, hex: '0x79', name: 'Ivor Tower sewers', area: 'Gothica', categories: ['swamp'] },
];

export const ROOM_FLUID_CATEGORIES: Record<number, readonly FluidCategory[]> = Object.fromEntries(
    FLUID_ROOMS.map((r) => [r.roomId, r.categories]),
);

const VALID_BY_CATEGORY = new Map<FluidCategory, Set<string>>();
for (const cat of FLUID_CATEGORIES) {
    VALID_BY_CATEGORY.set(cat.id, new Set(FLUID_PRESETS.filter((p) => p.category === cat.id).map((p) => p.id)));
}

export function presetsForCategory(category: FluidCategory): FluidPreset[] {
    return FLUID_PRESETS.filter((p) => p.category === category);
}

export function findPreset(category: FluidCategory, id: string): FluidPreset {
    return FLUID_PRESETS.find((p) => p.category === category && p.id === id)
        ?? FLUID_PRESETS.find((p) => p.category === category && p.id === 'vanilla')!;
}

export function readFluidConfig(raw: unknown): FluidConfig {
    const obj = (raw && typeof raw === 'object') ? (raw as Record<string, unknown>) : {};
    const sel = (obj.selected && typeof obj.selected === 'object') ? (obj.selected as Record<string, unknown>) : {};
    const pick = (cat: FluidCategory): string => {
        const val = typeof sel[cat] === 'string' ? (sel[cat] as string) : '';
        return VALID_BY_CATEGORY.get(cat)?.has(val) ? val : DEFAULT_FLUID_CONFIG.selected[cat];
    };
    return {
        enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_FLUID_CONFIG.enabled,
        animate: typeof obj.animate === 'boolean' ? obj.animate : DEFAULT_FLUID_CONFIG.animate,
        shorelineEffects: typeof obj.shorelineEffects === 'boolean' ? obj.shorelineEffects : DEFAULT_FLUID_CONFIG.shorelineEffects,
        selected: {
            water: pick('water'),
            lava: pick('lava'),
            waterfall: pick('waterfall'),
            swamp: pick('swamp'),
        },
    };
}
