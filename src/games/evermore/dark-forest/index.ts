// Ownership: public entry point of the dark-forest domain (the radar panel's Dark Forest tab).
export { buildDarkForestTabHtml } from './render-dark-forest-tab';
export { handlesForestMessage, handleForestMessage } from './host';
export type { ForestDeps } from './host';
export { findCompiler } from './evs-compile';
