// Ownership: crisp monochrome 14x14 SVG icons aligned with VS Code Codicon aesthetics.
// Pure TS (Node- and browser-safe), zero DOM or VS Code dependencies.

export type UiIconName =
    | 'memory'
    | 'map'
    | 'characters'
    | 'scaling'
    | 'docs'
    | 'rng'
    | 'music'
    | 'scripts'
    | 'data'
    | 'routes'
    | 'world'
    | 'forest'
    | 'party'
    | 'code'
    | 'fluids'
    | 'chevron-left'
    | 'chevron-right'
    | 'info'
    | 'shuffle'
    | 'sliders'
    | 'stats'
    | 'templates'
    | 'refresh'
    | 'lock';

const ICON_PATHS: Record<UiIconName, string> = {
    // IC chip
    memory:
        '<rect x="4" y="4" width="8" height="8" rx="1"/>' +
        '<rect x="6.5" y="6.5" width="3" height="3" fill="currentColor" stroke="none"/>' +
        '<path d="M6 2v2M10 2v2M6 12v2M10 12v2M2 6h2M2 10h2M12 6h2M12 10h2"/>',
    // Folded map
    map:
        '<path d="M2 3.5l4-1.5 4 1.5 4-1.5v10.5l-4 1.5-4-1.5-4 1.5z"/>' +
        '<path d="M6 2v10.5M10 3.5V14"/>',
    // Character figure
    characters:
        '<circle cx="8" cy="4.75" r="2.25"/>' +
        '<path d="M3.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4"/>',
    // Crossed blades
    scaling:
        '<path d="M3 13L13 3M10 3h3v3M3 3l4.5 4.5M8.5 8.5L13 13M3 6V3h3M4.5 11.5L2.5 9.5M11.5 11.5l2-2"/>',
    // Open book
    docs:
        '<path d="M8 4.2C6.6 3.2 4.6 3 2.5 3.5v9c2.1-.5 4.1-.3 5.5.7 1.4-1 3.4-1.2 5.5-.7v-9C11.4 3 9.4 3.2 8 4.2z"/>' +
        '<path d="M8 4.2v9"/>',
    // Die with pips
    rng:
        '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>' +
        '<circle cx="5.5" cy="5.5" r="0.9" fill="currentColor" stroke="none"/>' +
        '<circle cx="10.5" cy="5.5" r="0.9" fill="currentColor" stroke="none"/>' +
        '<circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none"/>' +
        '<circle cx="5.5" cy="10.5" r="0.9" fill="currentColor" stroke="none"/>' +
        '<circle cx="10.5" cy="10.5" r="0.9" fill="currentColor" stroke="none"/>',
    // Beamed eighth notes
    music:
        '<path d="M6.5 11.5V3.5l7-1.5v8"/>' +
        '<path d="M6.5 6l7-1.5"/>' +
        '<circle cx="4.75" cy="12" r="1.75"/>' +
        '<circle cx="11.75" cy="10.5" r="1.75"/>',
    // Script document
    scripts:
        '<path d="M4 2.5h5.5L12.5 5.5v8h-8.5z"/>' +
        '<path d="M9.5 2.5v3h3M6 8h4M6 10.5h4"/>',
    // Database cylinder
    data:
        '<ellipse cx="8" cy="4.25" rx="5" ry="1.75"/>' +
        '<path d="M3 4.25v7.5c0 1 2.25 1.75 5 1.75s5-.75 5-1.75v-7.5"/>' +
        '<path d="M3 8c0 1 2.25 1.75 5 1.75S13 9 13 8"/>',
    // Compass
    routes:
        '<circle cx="8" cy="8" r="5.75"/>' +
        '<polygon points="10.5,5.5 8.8,8.8 5.5,10.5 7.2,7.2"/>',
    // Globe
    world:
        '<circle cx="8" cy="8" r="5.75"/>' +
        '<ellipse cx="8" cy="8" rx="2.5" ry="5.75"/>' +
        '<path d="M2.5 8h11"/>',
    // Pine tree
    forest:
        '<path d="M8 2L4.25 7h2.25L3.5 11.25h9L9.5 7h2.25z"/>' +
        '<path d="M8 11.25V14"/>',
    // Game pad
    party:
        '<rect x="1.5" y="4.5" width="13" height="7.5" rx="3.75"/>' +
        '<path d="M5.25 6.75v3M3.75 8.25h3"/>' +
        '<circle cx="10" cy="9.25" r="0.8" fill="currentColor" stroke="none"/>' +
        '<circle cx="12" cy="7.25" r="0.8" fill="currentColor" stroke="none"/>',
    // Code brackets
    code:
        '<path d="M5.5 4.5L2.25 8l3.25 3.5M10.5 4.5L13.75 8l-3.25 3.5M9 3.5l-2 9"/>',
    // Water droplet
    fluids:
        '<path d="M8 2.2C5.9 5.3 3.75 7.8 3.75 10.1a4.25 4.25 0 0 0 8.5 0c0-2.3-2.15-4.8-4.25-7.9z"/>' +
        '<path d="M6.25 10.5a1.8 1.8 0 0 0 1.6 1.5"/>',
    // Scroll chevrons
    'chevron-left': '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
    'chevron-right': '<path d="M6 3.5L10.5 8l-4.5 4.5"/>',
    // Info circle (ⓘ)
    info:
        '<circle cx="8" cy="8" r="6"/>' +
        '<path d="M8 7.25v4"/>' +
        '<circle cx="8" cy="4.75" r="0.75" fill="currentColor" stroke="none"/>',
    // Shuffle / random seed
    shuffle:
        '<path d="M2.5 5h3l5 6h3M11.5 3.5L13.5 5l-2 1.5M2.5 11h3l1.5-1.8M9 6.8L10.5 5h3M11.5 9.5L13.5 11l-2 1.5"/>',
    // Sliders / settings
    sliders:
        '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>' +
        '<circle cx="5.5" cy="4.5" r="1.4" fill="currentColor"/>' +
        '<circle cx="10.5" cy="8" r="1.4" fill="currentColor"/>' +
        '<circle cx="6.5" cy="11.5" r="1.4" fill="currentColor"/>',
    // Bar chart / stats
    stats:
        '<path d="M2.5 13.5h11"/>' +
        '<path d="M4.5 13.5V9M8 13.5V4.5M11.5 13.5V7"/>',
    // 2x2 grid / templates
    templates:
        '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.75"/>' +
        '<rect x="9" y="2.5" width="4.5" height="4.5" rx="0.75"/>' +
        '<rect x="2.5" y="9" width="4.5" height="4.5" rx="0.75"/>' +
        '<rect x="9" y="9" width="4.5" height="4.5" rx="0.75"/>',
    // Circular arrow / reload
    refresh:
        '<path d="M13 8a5 5 0 1 1-1.46-3.54"/>' +
        '<path d="M11.75 2v2.75H9"/>',
    // Padlock
    lock:
        '<rect x="3.5" y="7" width="9" height="6.5" rx="1.25"/>' +
        '<path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
};

/** Render a monochrome 14x14 Codicon-style SVG icon (`stroke="currentColor"`). */
export function uiIconSvg(name: UiIconName, className?: string): string {
    const cls = className ? ` class="${className.replace(/"/g, '&quot;')}"` : '';
    return (
        `<svg${cls} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" ` +
        `stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
        ICON_PATHS[name] +
        '</svg>'
    );
}
