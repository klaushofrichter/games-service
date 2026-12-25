// Who is on the train (D-468): thirty-two pictures, each used once in a game. Sixteen are characters with six poses
// (assets/cast): a man and a woman for each of the eight ways AI players play, so that the picture suits the player's
// name. The others are portraits (assets/people). People choose any picture that is free.
import type { CharacterId } from "./ai/characters.ts";

/** [a man, a woman] for each way of playing. */
export const CAST: Record<CharacterId, readonly [string, string]> = {
  colonel: ["colonel", "headmistress"], singer: ["tenor", "singer"], inventor: ["inventor", "mathematician"], grandmother: ["grandfather", "grandmother"],
  sharp: ["sharp", "adventuress"], detective: ["detective", "reporter"], cook: ["cook", "baker"], countess: ["magician", "countess"],
};
const MEN = [...Object.values(CAST).map(([m]) => m), "botanist", "conductor", "explorer", "professor", "clockmaker", "driver", "poet", "captain"];
const WOMEN = [...Object.values(CAST).map(([, w]) => w), "author", "aviator", "dancer", "painter", "violinist", "surgeon", "mountaineer", "lady"];
export const FACES: readonly string[] = [...MEN, ...WOMEN];

/** Women's names among those the table gives its AI players (table.ts AI_NAMES), and a few more. */
const HERS = new Set(["anna", "bea", "cleo", "emma", "ida", "lena", "lisa", "mia", "nora", "rosa", "sara", "zoe", "eva", "ella", "clara", "julia", "maria", "sofia", "alice", "grace"]);
const HIS = new Set(["ben", "bob", "finn", "jack", "leo", "max", "noah", "otto", "paul", "sam", "tom", "theo", "adam", "felix", "hugo", "karl", "oscar", "peter"]);
/** Whether an AI player's name is a woman's; for any other name, as it falls (by seat). */
export function hers(name: string, seat: number): boolean {
  const n = name.replace(/\s*\(AI\)$/, "").trim().toLowerCase();
  return HERS.has(n) || (!HIS.has(n) && seat % 2 === 1);
}

/** The picture of an AI player who sits down: its character's, or if somebody has it, another one that suits the name. */
export function pictureFor(character: CharacterId, name: string, seat: number, taken: readonly string[]): string {
  const w = hers(name, seat), own = CAST[character][w ? 1 : 0];
  return [own, ...(w ? WOMEN : MEN), ...FACES].find((f) => !taken.includes(f)) ?? own;
}

const CHARACTERS = new Set(Object.values(CAST).flat());
/** The picture a person begins with: any portrait that is free. The characters are left to the AI players. */
export function portraitFor(taken: readonly string[], random: () => number): string {
  const free = FACES.filter((f) => !CHARACTERS.has(f) && !taken.includes(f));
  return free[Math.floor(random() * free.length)];
}
