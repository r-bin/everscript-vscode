// The door randomizer (extraction, 4th-MB relocation, chaos wiring, verification) lives in
// src/games/evermore/door-randomizer/ (the World tab runs it too); this re-exports the build for the
// tools and tests (npm run build:ts first).

import { createRequire } from 'node:module';

export type {
    CallSite, DoorRandoOptions, DoorRandoResult, ExtractedExit, PoolFilter, RelocatedAllocation, SkippedExit,
} from '../../src/games/evermore/door-randomizer/types.ts';

const require = createRequire(import.meta.url);
export const {
    RANDOMISABLE_POOLS, isRandomisableDoor, planArrivalFixes, arrivalScript, runDoorRandomizer, formatReportMarkdown, seedView,
} = require('../../dist/games/evermore/door-randomizer');
