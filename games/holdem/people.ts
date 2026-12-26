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

/** First names, those the table gives its AI players (table.ts AI_NAMES) and many that people have: only for a picture that suits. */
const HERS = new Set("anna ann anne annie bea beate cleo emma ida lena lisa mia nora rosa sara sarah zoe eva eve ella clara julia maria marie sofia sophia sophie alice grace alexandra amelia amy andrea angela anja barbara birgit carla carmen caroline charlotte christina christine claudia daniela diana elena elisabeth elizabeth emily erika fay frieda gabi greta hanna hannah heidi helen helga ingrid irene isabella jane jennifer jessica johanna kate katharina katrin kim laura lea leonie linda lucy luisa margaret martha martina melanie mira monika nadine natalie nicole olivia paula petra rachel rebecca renate rita ruth sabine sandra silvia simone stefanie susan susanne tanja teresa theresa ursula ute vera victoria".split(" "));
const HIS = new Set("ben bob finn jack leo max noah otto paul sam tom theo adam felix hugo karl oscar peter albert alexander andreas andrew anton arthur bernd bernhard bill brian carl charles christian christoph claus daniel dave david dennis dev dieter dirk edgar eli emil eric erik ernst florian francis frank franz frederick fritz georg george gerald gus günter hal hans harald harry heinz helmut henry herbert holger ian ivan jakob james jan jens jim joe johann john jonas jonathan jörg josef joseph julian jürgen kevin klaus konrad kurt lars lukas lutz manfred marc marcus mark markus martin matthew matthias maximilian michael mike moritz nick nils norbert oliver olaf patrick philip philipp ralf ralph rainer richard rob robert roland rolf rudolf sebastian simon stefan stephan stephen steve steven sven thomas thorsten tim tobias ulrich uwe victor walter werner wilhelm will william wolfgang".split(" "));
/** Whether a name is a woman's, by its first word; null: nobody can say. */
export function womans(name: string): boolean | null {
  const n = name.replace(/\s*\(AI\)$/, "").trim().toLowerCase().split(/[\s.,-]/)[0];
  return HERS.has(n) ? true : HIS.has(n) ? false : null;
}
/** The same for an AI player, who always gets one of the two; for an unknown name, as it falls (by seat). */
export const hers = (name: string, seat: number): boolean => womans(name) ?? seat % 2 === 1;

/** The picture of an AI player who sits down: its character's, or if somebody has it, another one that suits the name. */
export function pictureFor(character: CharacterId, name: string, seat: number, taken: readonly string[]): string {
  const w = hers(name, seat), own = CAST[character][w ? 1 : 0];
  return [own, ...(w ? WOMEN : MEN), ...FACES].find((f) => !taken.includes(f)) ?? own;
}

const CHARACTERS = new Set(Object.values(CAST).flat());
/**
 * The picture a person begins with: any portrait that is free and suits the name, if the name tells (Klaus: "you show Anna, but
 * the image is a male"); otherwise any. They may choose another one. The characters are left to the AI players.
 */
export function portraitFor(taken: readonly string[], random: () => number, name = ""): string {
  const w = womans(name), free = FACES.filter((f) => !CHARACTERS.has(f) && !taken.includes(f)), suit = w === null ? free : free.filter((f) => (w ? WOMEN : MEN).includes(f)), from = suit.length ? suit : free;
  return from[Math.floor(random() * from.length)];
}
