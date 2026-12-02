// The picture choice (D-373): a game's choice setting shown as cards in a window of their own, each with a picture, its
// name and a short detail, instead of a pulldown. What the cards say is worked out here, without the page, so that
// tests can check it; board.js draws the window.

/** The table's edges clockwise from south, as the board kit's ROT turns them. */
export const EDGES = ["south", "west", "north", "east"];

/** How a setting's value reads (D-248): its `labels` entry ("Beginner" for "beginner"), else the value itself. */
export const labelFor = (f, v) => (f.labels && f.labels[String(v)]) || String(v);

/** A choice setting the game asks to show as pictures (D-373): an enum with `pictures`. */
export const isPictureChoice = (f) => !!f && f.type === "enum" && Array.isArray(f.values) && !!f.pictures && typeof f.pictures === "object";

/** An image path a game may give (D-373): inside its own `assets/` folder, as the table serves it. */
export const PICTURE_PATH = /^assets\/[\w./-]+$/;
export const picturePathOk = (path) => typeof path === "string" && PICTURE_PATH.test(path) && !path.split("/").includes("..");

/**
 * Where the board loads a value's picture from: the game's own assets, with its version so a new version's pictures are
 * fetched anew. "" for a value without one, or a path the table would not serve.
 */
export function pictureSrc(game, path) {
  if (!game?.id || !picturePathOk(path)) return "";
  return `/games/${encodeURIComponent(game.id)}/${path}${game.version ? `?v=${encodeURIComponent(game.version)}` : ""}`;
}

/** One card per value, in the manifest's order: { value, label, detail, image, on }. */
export function pictureCards(f, value, game) {
  if (!isPictureChoice(f)) return [];
  return f.values.map((v) => {
    const p = f.pictures[v] ?? {};
    return { value: v, label: labelFor(f, v), detail: typeof p.detail === "string" ? p.detail : "", image: pictureSrc(game, p.image), on: String(value) === v };
  });
}

/** The card of the value chosen now (or the first one, should the value be unknown): for the button that opens the window. */
export function pictureFace(f, value, game) {
  const cards = pictureCards(f, value, game);
  return cards.find((c) => c.on) ?? cards[0] ?? null;
}

/**
 * The window's four turn buttons (D-373): one on each side of the window, each turning it
 * to read from the table's edge on that side. `pos` is the side of the window as it reads (bottom = towards its
 * reader), `edge` the table's edge that side points to while the window faces `edge`.
 */
export function turnButtons(edge) {
  const at = Math.max(0, EDGES.indexOf(edge));
  return ["bottom", "left", "top", "right"].map((pos, k) => ({ pos, edge: EDGES[(at + k) % 4], current: k === 0 }));
}

/** A window facing east or west lies across the screen: its height is the screen's width, its width the screen's height. */
export const sideways = (edge) => edge === "east" || edge === "west";
