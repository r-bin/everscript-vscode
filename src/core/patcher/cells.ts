// Ownership: the Patcher map's cell states, shared by the model (model.ts, host) and the page (webview/).
// A cell's low 3 bits are its state; bit 3 marks a cell past the clean ROM's end (extension memory).
export const CELL = { clean: 0, written: 1, checksum: 2, stale: 3, conflict: 4, ext: 8 } as const;
/** Cells per row; a row is one bank of the ROM's map. */
export const CELLS_PER_ROW = 128;
