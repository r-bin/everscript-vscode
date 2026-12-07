// Chaos mode lives in src/games/evermore/door-randomizer/chaos.ts (the World tab runs it too); this
// re-exports the build for the tools and tests (npm run build:ts first).

import { createRequire } from 'node:module';

export type { ChaosWiring, CoupledPairWiring, OneWayWiring, SpoilerEntry } from '../../src/games/evermore/door-randomizer/types.ts';
export type { ExistingPrepWrites } from '../../src/games/evermore/door-randomizer/chaos.ts';

const require = createRequire(import.meta.url);
export const { hashSeed, mulberry32, buildCrossActHygiene, encodeArrivalOps, buildChaosWiring, detourFollowers, formatSpoilerMarkdown } = require('../../dist/games/evermore/door-randomizer');
/** Dog form and currency per act: the door contract owns them (src/games/evermore/script-model/door-contract.ts). */
export const { ACT_DOG_FORM, ACT_CURRENCY } = require('../../dist/games/evermore/script-model');
