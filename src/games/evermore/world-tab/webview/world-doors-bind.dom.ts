// Ownership: World tab wiring for the Debug lenses — the HUD legend of the active colouring, the
// lens switch, "Open in Scripts", and the host's `worldDoors` answer. Split out of world-tab.dom.ts
// (file size); state stays in world-tab.dom.ts's `st` and world-doors.dom.ts's lens.

import type { DoorCompatSummary, DoorContract } from '../../script-model/door-contract-types';
import type { EdgeExitScript, WorldGraph } from '../../script-model/world-graph-types';
import type { SeedView } from '../../door-randomizer/seed-types';
import { debugLens, setDebugLens, setDoorSummaries } from './world-doors.dom';
import { seedActive, seedHud } from './world-seed.dom';

/** Every answer the host posts to the World tab (host.ts). */
export interface WorldMessage {
    command?: string; graph?: WorldGraph | null; splitGraph?: WorldGraph | null; error?: string; mapId?: number; imageUri?: string | null;
    edgeId?: number; script?: EdgeExitScript | null; contract?: DoorContract | null;
    doors?: DoorCompatSummary[] | null; measured?: boolean; splitForest?: boolean; seedGraph?: boolean;
    /** worldSeed / worldSeedPlayed (world-seed.dom.ts). */
    view?: SeedView | null; staged?: string; seed?: number;
}

/** The Scripts tab's door opener (`scrOpenDoor`): room, script key (`step:n`, `b:n`, `enter`), address hex. */
export type OpenScript = (mapId: number, scriptKey: string, atHex: string) => void;

/** The HUD's legend for the colouring in use. */
export function hudLegend(m: { debugMode: boolean; requirementsMode: boolean; randomisableOnly: boolean }): string {
    if (seedActive()) return seedHud();
    if (m.debugMode && debugLens() === 'doors') return 'Door lens · Green=works after any exit · Yellow=fixed, not tested · Red=no fix or the fix failed · Purple=kept vanilla · Blue=not walked · Grey=not a door · ';
    if (m.debugMode) return 'Exit Debug · Green=Easily identified · Yellow=Needs review · Red=Way too much script / missed · ';
    if (m.requirementsMode) return 'Requirements · Orange 🐕=Dog only · Blue 👦=Boy only · Purple 🔒=condition · Teal ⇢=sets next room · ';
    if (m.randomisableOnly) return 'Randomisable audit · Green=1:1 Optimal · Amber=1:1 Review · Cyan dashed=One-way/Unpaired · ';
    return '';
}

/** A click on the lens switch or on "Open in Scripts"; true when handled. */
export function doorLensClick(t: Element, openScript: OpenScript | null, onLens: () => void): boolean {
    const lensBtn = t.closest<HTMLElement>('[data-wld-lens]');
    if (lensBtn) {
        setDebugLens(lensBtn.dataset.wldLens === 'quality' ? 'quality' : 'doors');
        onLens();
        return true;
    }
    const openBtn = t.closest<HTMLElement>('[data-wld-open-script]');
    if (openBtn && openScript) {
        const [room, key, at] = (openBtn.dataset.wldOpenScript ?? '').split('|');
        document.querySelector<HTMLElement>('.tab[data-tab="scripts"]')?.click();
        openScript(Number(room), key, at);
        return true;
    }
    return false;
}

/** The host's `worldDoors` answer; false when it belongs to another graph (split or raw, a seed's or vanilla). */
export function onDoorsMessage(msg: { doors?: DoorCompatSummary[] | null; measured?: boolean; splitForest?: boolean; seedGraph?: boolean; error?: string }, splitShown: boolean, seedShown = false): boolean {
    if (msg.splitForest !== undefined && msg.splitForest !== splitShown) return false;
    if (msg.seedGraph !== undefined && msg.seedGraph !== seedShown) return false;
    setDoorSummaries(msg.doors ?? null, Boolean(msg.measured), msg.doors ? '' : (msg.error ?? 'No door contracts.'));
    return true;
}
