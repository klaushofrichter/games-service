// Types for picture-choice.js (a browser module, plain JavaScript like the rest of public/), so the tests are typechecked.
export type Edge = "south" | "west" | "north" | "east";
export interface PictureSetting {
  key: string;
  type: string;
  values?: string[];
  labels?: Record<string, string>;
  pictures?: Record<string, { image?: string; detail?: string }>;
}
export interface PictureCard { value: string; label: string; detail: string; image: string; on: boolean }
export interface TurnButton { pos: "bottom" | "left" | "top" | "right"; edge: Edge; current: boolean }
export const EDGES: Edge[];
export function labelFor(f: PictureSetting, v: unknown): string;
export function isPictureChoice(f: unknown): boolean;
export const PICTURE_PATH: RegExp;
export function picturePathOk(path: unknown): boolean;
export function pictureSrc(game: { id: string; version?: string } | null | undefined, path: unknown): string;
export function pictureCards(f: PictureSetting, value: unknown, game: { id: string; version?: string } | null | undefined): PictureCard[];
export function pictureFace(f: PictureSetting, value: unknown, game: { id: string; version?: string } | null | undefined): PictureCard | null;
export function turnButtons(edge: Edge): TurnButton[];
export function sideways(edge: string): boolean;
