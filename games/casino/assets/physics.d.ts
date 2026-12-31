export interface Wheel { track: number; lip: number; stud: number; rotor: number; pocketOut: number; pocketIn: number; fret: number; hop: number; again: number }
export const WHEELS: Record<string, Wheel>;
export interface Run { samples: number[]; hops: number; hits: [number, string, number][]; pocket: number; seconds: number }
export function run(seed: number, rotor0: number, wheel?: string, from?: { th: number; w: number } | null): Run;
export function runTo(number: number, seed: number, rotor0: number, wheel?: string, longest?: number, from?: { th: number; w: number } | null): (Run & { tried: number }) | null;
export function slower(turn: number, dt: number, byHand?: boolean): number;
export const PUSHED: number;
export function rollSpeed(t: number): number;
export function rollAngle(t: number): number;
