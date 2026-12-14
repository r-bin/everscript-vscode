// Ownership: the backdrop of the Party tab's stage: each act's room from the `soe://` VFS
// (`animation.gif`, falling back to `render.png` or a local render) anchored on its clearing. Pure.

import * as maps from '../maps';
import { getMapName } from '../localizations';
import type { Scene } from './model/pictures';

export type VfsReader = (uri: string) => Uint8Array | null | Promise<Uint8Array | null>;

/** In `ACTS` order: the room, and the open walkable spot (picture pixels) the party stands on. */
const SPOTS = [
    { room: 0x32, x: 320, y: 188 },
    { room: 0x25, x: 712, y: 468 },
    { room: 0x08, x: 352, y: 470 },
    { room: 0x62, x: 400, y: 306 },
    { room: 0x46, x: 496, y: 290 },
];

const dataUri = (mime: string, bytes: Uint8Array): string =>
    `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;

export function sceneOf(rom: Uint8Array, act: number, readVfs?: VfsReader): Scene | null | Promise<Scene | null> {
    const spot = SPOTS[act];
    try {
        const decoded = maps.decodeRoom(rom, spot.room);
        const width = decoded.header.widthTiles * 16;
        const height = decoded.header.heightTiles * 16;
        const room = getMapName(spot.room);
        const build = (uri: string): Scene => ({ uri, room, width, height, spotX: spot.x, spotY: spot.y });
        const fallback = () => build(maps.encodePngDataUri(maps.renderRoomComposite(rom, decoded)));
        if (!readVfs) return fallback();

        const hex = spot.room.toString(16).padStart(2, '0');
        const gifUri = `soe://rom/assets/maps/${hex}/animation.gif`;
        const pngUri = `soe://rom/assets/maps/${hex}/render.png`;
        const gifRes = readVfs(gifUri);
        if (gifRes instanceof Promise) {
            return gifRes.then(async (gif) => {
                if (gif?.length) return build(dataUri('image/gif', gif));
                const png = await readVfs(pngUri);
                return png?.length ? build(dataUri('image/png', png)) : fallback();
            });
        }
        if (gifRes?.length) return build(dataUri('image/gif', gifRes));
        const pngRes = readVfs(pngUri);
        if (pngRes instanceof Promise) {
            return pngRes.then((png) => (png?.length ? build(dataUri('image/png', png)) : fallback()));
        }
        return pngRes?.length ? build(dataUri('image/png', pngRes)) : fallback();
    } catch { return null; }
}
