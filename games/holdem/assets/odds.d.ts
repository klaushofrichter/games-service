export const RANKS: string, SUITS: string, KIND: number, KINDS: string[];
export function toNumber(card: string): number;
export function evaluate(cards: readonly number[], n?: number): number;
export function kindOf(value: number): number;
export function bestFive(cards: number[]): number[];
export function lineUp(cards: string[]): { five: string[]; rest: string[] };
export function highFirst(a: string, b: string): number;
export function gather(outs: number[], have: number[]): { suits: number[]; ranks: number[]; cards: number[] };
export function chances(mine: number[], board: number[], random?: () => number): { now: number; kinds: number[]; outs: number[]; beats: number | null };
