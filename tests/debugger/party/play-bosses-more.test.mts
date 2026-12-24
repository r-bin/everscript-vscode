// Emulator, Party tab: more bosses of acts 1 and 2, player 2 striking the last blow, against vanilla (bosses-bench.mts). Magmar's end is the
// start of act 2: the Boy is alone there, and player 2 waits.
import { playBosses } from './bosses-bench.mts';

playBosses([
    { name: 'Magmar', act: 1, room: 0x3f, from: [24, 54] },
    { name: 'Rimsala', act: 2, room: 0x58, from: [33, 58], free: [264, 420], won: [0x22d8, 0x40] },
    { name: 'Aquagoth', act: 2, room: 0x6d, from: [27, 70], ends: 0x6c },
]);
