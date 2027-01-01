// Who sits at the table: eight ways to bet, each with a man and a woman, six of them with a second one (D-578), once for
// each look (assets/velvet, assets/silver). The state keeps "<character>-m", "-w", "-m2" or "-w2"; the look says which
// of the two pictures that is.
export const CHARACTERS = ["cautious", "colours", "numbers", "sectors", "system", "roller", "follower", "lucky"] as const;
export type CharacterId = (typeof CHARACTERS)[number];
/** The second ones, three men and three women; the phone's list has them, too (deck.js). */
const SECOND = ["cautious-m2", "numbers-m2", "lucky-m2", "system-w2", "roller-w2", "follower-w2"];
export const FACES: readonly string[] = [...CHARACTERS.flatMap((c) => [`${c}-m`, `${c}-w`]), ...SECOND];

/** First names, those the table gives its AI players and many that people have: only for a picture that suits. */
const HERS = new Set("anna ann anne annie bea beate cleo emma ida lena lisa mia mira nora rosa sara sarah zoe eva eve ella clara julia maria marie sofia sophia sophie alice grace alexandra amelia amy andrea angela anja barbara birgit carla carmen caroline charlotte christina christine claudia daniela diana elena elisabeth elizabeth emily erika fay frieda gabi greta hanna hannah heidi helen helga ingrid irene isabella jane jennifer jessica johanna kate katharina katrin kim laura lea leonie linda lucy luisa margaret martha martina melanie monika nadine natalie nicole olivia paula petra rachel rebecca renate rita ruth sabine sandra silvia simone stefanie susan susanne tanja teresa theresa ursula ute vera victoria".split(" "));
const HIS = new Set("ben bob finn jack leo max noah otto paul sam tom theo adam felix hugo karl oscar peter albert alexander andreas andrew anton arthur bernd bernhard bill brian carl charles christian christoph claus daniel dave david dennis dev dieter dirk edgar eli emil eric erik ernst florian francis frank franz frederick fritz georg george gerald gus günter hal hans harald harry heinz helmut henry herbert holger ian ivan jakob james jan jens jim joe johann john jonas jonathan jörg josef joseph julian jürgen kevin klaus konrad kurt lars lukas lutz manfred marc marcus mark markus martin matthew matthias maximilian michael mike moritz nick nils norbert oliver olaf patrick philip philipp ralf ralph rainer richard rob robert roland rolf rudolf sebastian simon stefan stephan stephen steve steven sven thomas thorsten tim tobias ulrich uwe victor walter werner wilhelm will william wolfgang".split(" "));
/** "w", "m", or null: nobody can say. */
function by(name: string): "m" | "w" | null {
  const n = name.replace(/\s*\(AI\)$/, "").trim().toLowerCase().split(/[\s.,-]/)[0]!;
  return HERS.has(n) ? "w" : HIS.has(n) ? "m" : null;
}
/** Whose pictures suit somebody: by the name, and for an unknown one as it falls (by seat). */
export const suits = (name: string, seat: number): "m" | "w" => by(name) ?? (seat % 2 ? "w" : "m");
/** Of a character's two pictures the one for this name: the same name has the same picture, and half of the names the second. */
const two = (name: string, face: string) => (FACES.includes(`${face}2`) ? ([...name].reduce((n, x) => n + x.codePointAt(0)!, 0) % 2 ? [`${face}2`, face] : [face, `${face}2`]) : [face]);
/** A picture for somebody who sits down: the character's own if it is free, else another one that suits the name. */
export function faceFor(name: string, seat: number, taken: readonly string[], character?: CharacterId): string {
  const s = suits(name, seat), from = character ? CHARACTERS.indexOf(character) : seat * 3 + 5;
  const order = CHARACTERS.map((_, i) => CHARACTERS[(from + i) % CHARACTERS.length]!);
  return [...order.flatMap((c) => two(name, `${c}-${s}`)), ...FACES].find((f) => !taken.includes(f)) ?? FACES[seat]!;
}
