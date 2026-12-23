// Emulator, Party tab: the bosses of acts 3 and 4, player 2 striking the last blow, against vanilla (bosses-bench.mts).
import { playBosses } from './bosses-bench.mts';

playBosses([
    { name: 'Timberdrake', act: 3, room: 0x20, from: [27, 36], free: [180, 230] },
    { name: 'the Faces', act: 4, room: 0x45, from: [24, 66], at: [192, 480], free: [192, 400], won: [0x22e6, 0x80] },
]);
