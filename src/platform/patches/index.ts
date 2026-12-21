// Public surface of platform/patches (built to dist/platform/patches): where patches meant for one ROM collide,
// moving extension code apart, merging. Not re-exported from platform/index.ts: its names (Report, Move) are
// generic; callers import this folder.
export * from './collisions';
export * from './relocate';
export * from './files';
