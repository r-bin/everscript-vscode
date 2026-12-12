// Ownership: the backdrop of the Party tab's stage: a strip of one room per act, cut from the room
// as the ROM draws it. Which room and where the party stands is our choice. Pure.

import * as maps from '../maps';
import { getMapName } from '../localizations';
import type { Scene } from './model/pictures';

/** A strip's size, and the vertical pixel offset (`anchorY = 66%`) where the party's feet stand. */
const SCENE = { width: 480, height: 200, anchorY: 132 };
/** In `ACTS` order: the room, and the open walkable spot (picture pixels) the party stands on. */
const SPOTS = [
    { room: 0x32, x: 320, y: 188 },
    { room: 0x25, x: 712, y: 468 },
    { room: 0x08, x: 352, y: 470 },
    { room: 0x62, x: 400, y: 306 },
    { room: 0x46, x: 496, y: 290 },
];

export function sceneOf(rom: Uint8Array, act: number): Scene | null {
    const spot = SPOTS[act];
    try {
        const img = maps.renderRoomComposite(rom, maps.decodeRoom(rom, spot.room));
        const { width, height, anchorY } = SCENE, data = new Uint8Array(width * height * 4);
        const left = spot.x - width / 2, top = spot.y - anchorY;
        // Beyond the room's edge the strip stays transparent.
        for (let y = Math.max(0, -top); y < height && y + top < img.height; y++) {
            const from = Math.max(0, -left), to = Math.min(width, img.width - left);
            const row = (y + top) * img.width + left;
            data.set(img.data.subarray((row + from) * 4, (row + to) * 4), (y * width + from) * 4);
        }
        return { uri: maps.encodePngDataUri({ width, height, data }), room: getMapName(spot.room) };
    } catch { return null; }
}
