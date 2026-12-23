// Emulator, Party tab: the bosses of acts 1 and 2, player 2 striking the last blow, against vanilla (bosses-bench.mts).
import { playBosses } from './bosses-bench.mts';

playBosses([
    { name: 'Salabog', act: 1, room: 0x01, from: [28, 60], at: [240, 330] },
    { name: 'Megataur', act: 2, room: 0x2a, from: [63, 77] },
]);
