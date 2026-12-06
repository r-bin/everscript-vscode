// Ownership: public API of the script VM decoder, written from the game's interpreter at
// $8C:D0A6 (docs/scripts/). Pure: takes the user's ROM, returns data.

export { SCRIPT_BANK, SCRIPT_HEADER, pack, unpack, advance, distance, ScriptRom } from './address';
export { OPCODES, SUB_OPS, smallConstant } from './spec';
export type { OpcodeSpec, SubOpSpec, SubOpKind, Flow, OperandToken } from './spec';
export { readExpression, tree, constantValue, ExpressionError } from './expression';
export type { Expression, Term, Node } from './expression';
export { decodeAt, successors, callee, DecodeError } from './decode';
export type { Instruction, Operand } from './decode';
export { walk, scriptInstructions } from './walk';
export { roomScripts, roomCount, allEntries } from './rooms';
export { facts, SAVE_AREA, TEMP_AREA } from './facts';
export { parameters, isEntity, baseType, ownEnum } from './parameters';
export type { Parameter, ParameterType, BaseType } from './parameters';
export type { Fact, Area } from './facts';
export { text, printed, expressionText, nodeExpressionText, everscript, constText } from './print';
export { highlightScript } from './highlight';
export type { Names, Mark } from './print';
export type { RoomScripts, Trigger, TriggerTable } from './rooms';
export type { Walk } from './walk';
