// Ownership: public API of the Evermore door randomizer (README.md). Pure: takes the user's ROM bytes,
// returns a new image, the wiring and what the World tab shows of a seed.

export * from './bytecode';
export { hashSeed, mulberry32, buildCrossActHygiene, encodeArrivalOps, buildChaosWiring, detourFollowers, planArrivalMusic } from './chaos';
export type { ExistingPrepWrites } from './chaos';
export { RANDOMISABLE_POOLS, isRandomisableDoor, planArrivalFixes, arrivalScript } from './extract';
export { runDoorRandomizer } from './randomize';
export { parseEvermizerSpoilerLog, readEvermizerRomHeader, spoilerLogMismatches } from './evermizer';
export type { EvermizerRomHeader, EvermizerSpoilerLog, SpoilerFormula, SpoilerIngredient, SpoilerRow, SpoilerSection } from './evermizer';
export { formatReportMarkdown, formatSpoilerMarkdown } from './report';
export { seedView, proveConnection } from './seed';
export type * from './types';
export type * from './seed-types';
