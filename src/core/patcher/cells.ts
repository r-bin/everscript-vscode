// Ownership: the Patcher map's cell states, shared by the model (model.ts, host) and the page (webview/).
// A cell's low 3 bits are its state; bit 3 marks a cell past the clean ROM's end (extension memory).
// shared: two patches write the same values there; conflict: different values (or one writes the clean value back).
export const CELL = { clean: 0, written: 1, checksum: 2, stale: 3, shared: 4, conflict: 5, ext: 8 } as const;
/** Patch colors the page defines (--pt-c0 … --pt-c9 in patcher.css). */
export const PALETTE_SIZE = 10;
/** Cells per row; a row is one bank of the ROM's map. */
export const CELLS_PER_ROW = 128;
