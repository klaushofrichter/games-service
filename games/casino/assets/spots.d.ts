export interface Spot { id: string; n: number[]; x: number; y: number; kind: "number" | "split" | "street" | "corner" | "line" | "dozen" | "column" | "even"; name: string }
export const ORDER: number[];
export const RED: Set<number>;
export function colorOf(n: number): "zero" | "red" | "black";
export const ZW: number, CW: number, CH: number, CO: number, DH: number, SIZE: { w: number; h: number };
export const EVEN: [string, string, (n: number) => boolean][];
export function cell(n: number): [number, number, number, number];
export const SPOTS: Map<string, Spot>;
export function pays(id: string): number;
export function spotAt(x: number, y: number): Spot | null;
export function against(has: Set<string>, to: string): string | null;
export function whoBet(id: string, bets: { seat: number; spot: string; amount: number }[], asks?: { seat: number; from: string | null; to: string | null; amount: number }[]): { seat: number; amount: number; on: string; note: string }[];
export function chipsOf(amount: number): number[];
