// The door randomizer's bytecode lives in src/games/evermore/door-randomizer/bytecode.ts (the World tab
// runs it too); this re-exports the build for the tools and tests (npm run build:ts first).

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const {
    MB3, MB4, DEFAULT_EXTENSION_OFFSET, DERIVED_MARKER_OFFSET, BANK_B0_OOB_START, BANK_B0_OOB_END, SAVE_WRAM,
    OPCODE_END, OPCODE_LOAD_MAP, OPCODE_CALL, OPCODE_NOP,
    encodeSaveByte, encodeSaveWord, encodeSaveFlag, encodePlayerControl, encodeMusicVolume, encodeMusicFadeOut, encodeCallAndEnd, encodeNops,
    copyInstructionBytes, isRelocatableInstruction, fileOffsetToScriptBus, parseExtensionOffset, ExtensionAllocator, findSafeNopPreps,
    extendRomTo4Mb, finalizeHiRom, readHiRomChecksum,
} = require('../../dist/games/evermore/door-randomizer');
