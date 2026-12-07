// Ownership: public API of the script model — rooms' scripts as the editor shows them (listings,
// loot, doors, spawns, arrivals) and the names behind them, built on script-vm. Pure.

export { buildRoomScriptModel, scriptModel } from './room-model';
export type { RoomScriptModel, RoomScriptMeta, RoomScript, RoomTrigger, ScriptRow, SpawnFacts, StopReason } from './room-model';
export { mergedScript, mergedEnterScript, mergedRoomScript, roleOf } from './merged';
export type { MergedScript, MergedLine, MergedBlock, Role } from './merged';
export { lootOf, lootToEverscript, LOOT_CELLS } from './loot';
export type { LootFacts, LootValue, ValueEncoding } from './loot';
export { doorsOf } from './doors';
export type { TransitionFacts } from './doors';
export { paths } from './paths';
export type { Step, Paths } from './paths';
export { buildArrivalIndex, mergeArrivals } from './arrivals';
export type { Arrival, ArrivalIndex } from './arrivals';
export {
    memoryName, flagName, valueName, scriptName, globalScriptName, mapName, lootRewardName, enemyName, identifier, printNames,
} from './names';
export type { EnemyName } from './names';
export { slicesOf } from './slices';
export type { Slice, SliceArea, SliceKind } from './slices';
export type { IconRef } from './icons';
export { iconRefs, liveCells, liveObjectKey } from './icons';
export {
    HANDSHAKE_CELLS, HANDSHAKE_FLAGS, INVARIANT_CELLS, MARKET_ITEM_ID,
    SNIFF_GLOBAL, CONTAINER_GLOBALS, SHOP_GLOBALS, SAVE_GLOBALS, TEXTBOX_GLOBALS,
    OPCODE_TAGS, isSourcePreambleOpcode, isDebugBranch,
    defaultClassifyNames, detectCharacterGate, classifyInstructions, classifyRomScript,
} from './classify';
export type {
    ScriptKind, ScriptReason, ScriptTriggerMeta, MemoryWriteRole, SaveAccess,
    MemoryProfile, GuardProfile, OpcodeSummary, ScriptProfile,
} from './classify';
export {
    inspectTransitionGlobals, decomposeExitPaths, groupWideDoorways, extractEntrances, auditEnterScript,
} from './transition-audit';
export type {
    TransitionGlobalInfo, SelectorWrite, DoorPhase, ExitLinePhase,
    DecomposedExit, ExitGroup, EntranceCandidate, EnterInvariantAudit,
} from './transition-audit';
export { REASON_LABELS, reasonToRole, classifyInstruction, classifyScriptLines } from './line-usage';
export type { LineCategory, LineUsage } from './line-usage';
export { segmentMergedScript, segmentInstructions, sectionsAtLine, extractExitLogic } from './blocks';
export type { SectionKind, ScriptSection, SegmentOptions, ExitLogicExtraction, ExitSectionMeta, ExtractedExitBlock } from './blocks';
export { buildWorldGraph, normalizeSelectorWrites } from './world-graph';
export {
    DARK_FOREST_ROOM, DARK_FOREST_PART1_ID, DARK_FOREST_PART2_ID, DARK_FOREST_CELL_TILES,
    DARK_FOREST_TEMPLATES, DARK_FOREST_AREAS, DARK_FOREST_OBJECT_STATES,
    readDarkForestLayout, splitDarkForestGraph,
} from './world-graph-forest';
export type { DarkForestExit, DarkForestPartBounds, DarkForestLayout, ForestSide } from './world-graph-forest';
export { PSEUDO_ROOMS, pseudoRoomId, pseudoRoomPart, pseudoRoomPlaceOps, realMapOf } from './pseudo-rooms';
export type { PseudoRoomPart, PseudoRoomSpec } from './pseudo-rooms';
export { splitPseudoRooms, worldRoom } from './world-graph-split';
export { evaluateExitBlockQuality, annotateExitBlockAudits, extractEdgeExitScript } from './exit-block-audit';
export { classifyConnectionKind, findCutsceneDetourEdgeIds, traceCutsceneChains } from './world-graph-pairing';
export type {
    WorldAct, RoomRole, ConnectionKind, ShufflePool, EdgeSourceKind, SvgRect,
    ExitBlockQuality, ExitBlockAudit, ExitScriptLineRole, ExitScriptLine, EdgeExitScript,
    WorldEdge, WorldEntrance, WorldDoorPair, CutsceneChain, WorldNode, WorldGraphStats, WorldGraph, EdgeConditionText,
} from './world-graph-types';
export {
    ARRIVAL_CELL, ACT_DOG_FORM, ACT_CURRENCY, noArrivalWrites, noteArrivalWrite, arrivalHygieneOps, musicContinueOps, buildDoorContract, doorCompat,
} from './door-contract';
export type { ArrivalWrites, ArrivalOp } from './door-contract';
export type {
    ContractKey, ContractStatus, ContractItem, ContractLine, DoorCompat, DoorCompatSummary, DoorContract,
    DoorVerdict, WalkDecision, WalkGroup, DoorFix, LandingFix, FixTest,
} from './door-contract-types';
export { planDoorFix, vanillaCarry, landingFix, vanillaReason, hasFix, SHORT_TO_LONG } from './door-fixes';
export type { FixContext, PrepState } from './door-fixes';
export { DEFAULT_DOOR_EXCLUSIONS, doorExclusion, doorExclusions } from './door-exclusions';
export { connectionMusic, departureFades, roomSong } from './door-music';
export type { MusicPlan } from './door-music';
export type { DoorExclusion, DoorExclusionKind, DoorExclusionOptions } from './door-exclusions';
export { doorKey, doorKeys, doorVerdicts, packDoorWalk } from './door-walk';
export type { DoorWalkFile } from './door-walk';
export { edgeConditions, arrivalReads, pathCache } from './edge-conditions';
export type { EdgeConditions, EdgePrecondition, PreconditionWrite, RoomSelectorWrite, CharacterRequirement, PreconditionKind } from './edge-conditions';
