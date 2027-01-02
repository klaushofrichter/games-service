// Shared protocol for the Game Table: envelope, manifest schema, lobby types.
import { z } from "zod";

export const PROTOCOL_VERSION = 1;

// ---------- Game logs ----------

/**
 * The format of a game's log (D-355): every log's `start` record carries it as `logFormat`, and its run.json says
 * `gametable-log/<LOG_FORMAT>`. A log without it, or with an older one, is from before the log change of 30 November
 * 2026: it is still listed and downloaded as a file, but never replayed, verified, opened in the Game Viewer, turned
 * into moves or resumed as a saved game. Games never read it.
 */
export const LOG_FORMAT = 3;
/** What the table says wherever an old log (D-355) would be replayed: the same words for every game. */
export const OLD_LOG_NOTE = "This game was recorded before the log change of 30 November 2026 and can't be replayed.";
/** What the saves list says of a game saved before the log change (D-355). */
export const OLD_SAVE_NOTE = "This game was saved before the log change of 30 November 2026 and can't be resumed.";

/** Whether a log's format number (a start record's `logFormat`) is the current one (D-355). */
export function isCurrentLogFormat(n: unknown): boolean {
  return typeof n === "number" && Number.isInteger(n) && n >= LOG_FORMAT;
}

// ---------- Envelope ----------

type Channel = "system" | "lobby" | "game" | "store";

export interface Envelope<P = unknown> {
  v: number;
  ch: Channel;
  type: string; // e.g. "hello", "welcome", "state", "intent", "view", "error"
  seq?: number;
  stateRev?: number;
  payload?: P;
}

export function envelope<P>(ch: Channel, type: string, payload?: P, extra: Partial<Envelope> = {}): Envelope<P> {
  return { ...extra, v: PROTOCOL_VERSION, ch, type, payload } as Envelope<P>;
}

// ---------- Codes ----------

/**
 * The easy-to-read alphabet of pairing and access codes (D-026, D-113): no 0/O, no 1/I, so a code can be read out loud
 * and typed. The board keeps a copy for its code keypad (board.js, checked by tests/access-codes.test.ts).
 */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/**
 * A remote player's invite code (D-379): 8 letters, no digits, so a phone's letter keyboard types it without switching.
 * The letters of CODE_ALPHABET: 24, without I and O, which read as 1 and 0 (about 36.7 bits).
 */
export const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const INVITE_CODE_LENGTH = 8;
/** The table's local join code (D-379): 4 digits, 0000 to 9999, typed on a phone's number pad. */
export const JOIN_CODE_DIGITS = 4;
/**
 * Joining through the game service (D-405): the board's QR code is a link on the service, `/t/<reference>#<key>`. The
 * reference (10 characters of CODE_ALPHABET, 50 bits) finds the table at the service, which keeps only its hash; the
 * key (16 characters, 80 bits) stays in the link's fragment, which a browser never sends to a server, and is checked by
 * the table alone. Both are new at every start of the table and with *New code*, like the join code (D-066).
 */
export const JOIN_REF_LENGTH = 10;
export const JOIN_KEY_LENGTH = 16;
/** An access code's length (D-113): ABCD-EFGH. */
export const ACCESS_CODE_LENGTH = 8;

/** "abcd-efgh" or "ABCD EFGH" as ABCDEFGH: upper case, without spaces and dashes; null if it can't be an access code. */
export function normalizeAccessCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.toUpperCase().replace(/[\s-]/g, "");
  return s.length === ACCESS_CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c)) ? s : null;
}

/** A STUN or TURN server for a remote player's WebRTC connection, as the service hands them to tables and browsers. */
export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

// ---------- Board geometry ----------

export type Edge = "north" | "east" | "south" | "west";
export const EDGES_CLOCKWISE: Edge[] = ["south", "west", "north", "east"];
export type SeatLayout = 1 | 2 | 4 | 6 | 8;

/** Edge of every seat for a layout. Seats are numbered South first, then North, then East, then West. */
export function seatEdges(layout: SeatLayout): Edge[] {
  switch (layout) {
    case 1:
      // One seat, at the south (D-282): solo games, played by the person at the board.
      return ["south"];
    case 2:
      return ["south", "north"];
    case 4:
      // One on each side, clockwise from south (D-084).
      return ["south", "west", "north", "east"];
    case 6:
      // Two on each long side and one at each end (D-079): the usual six-seat table.
      return ["south", "south", "north", "north", "east", "west"];
    case 8:
      return ["south", "south", "south", "north", "north", "north", "east", "west"];
  }
}

export function rotateEdge(edge: Edge, degrees: 90 | 180): Edge {
  const i = EDGES_CLOCKWISE.indexOf(edge);
  return EDGES_CLOCKWISE[(i + degrees / 90) % 4];
}

// ---------- Manifest ----------

/** A group of settings (D-436): a heading in every list of the game's settings, with a line between groups. */
export interface SettingGroup {
  /** Names the group; later settings may repeat it as a plain string. */
  id: string;
  /** The heading, e.g. "Solo". */
  title: string;
  /** A short line under the heading, in the windows that set the settings. */
  note?: string;
}

const groupId = z.string().regex(/^[A-Za-z][\w-]{0,39}$/, "a group's id is a word: letters, digits, - and _");
const settingGroupSchema = z.union([
  groupId,
  z.object({ id: groupId, title: z.string().min(1).max(60), note: z.string().max(300).optional() }),
]);

const settingSchema = z.object({
  key: z.string(),
  type: z.enum(["int", "number", "string", "bool", "enum"]),
  min: z.number().optional(),
  max: z.number().optional(),
  values: z.array(z.string()).optional(),
  default: z.unknown().optional(),
  label: z.string().optional(),
  /** How far one tap on − or + moves a number in the board's settings (D-090). */
  step: z.number().positive().optional(),
  /** Applies only when other settings have these values (D-245), e.g. `{ "board": "random" }` or a list of values;
   *  otherwise it is disabled, left out of the settings window and kept at its default. */
  when: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number(), z.boolean()]))])).optional(),
  /** An int that gets a fresh random value, from max(min, 1) to max, whenever it comes to apply (D-245): a seed. */
  random: z.boolean().optional(),
  /** What each value means, shown under the setting for the one chosen (D-246), e.g. a board's description. */
  hints: z.record(z.string(), z.string()).optional(),
  /** How each value reads in forms and the settings window (D-248), e.g. `{ "beginner": "Beginner" }`; the value is
   *  what the game gets. */
  labels: z.record(z.string(), z.string()).optional(),
  /** A choice shown as pictures (D-373): an enum whose values the board offers as cards in a window of their own, each
   *  with an optional picture (a path in the game's `assets/` folder) and a short detail, e.g. a map's size. Values
   *  without an entry are cards too; `{}` gives the window without pictures. */
  pictures: z
    .record(
      z.string(),
      z.object({
        image: z
          .string()
          .regex(/^assets\/[\w./-]+$/, "a picture is a path in the game's assets/ folder")
          .refine((p) => !p.split("/").includes(".."), "a picture's path stays in the game's assets/ folder")
          .optional(),
        detail: z.string().max(80).optional(),
      }),
    )
    .optional(),
  /**
   * The group the setting belongs to (D-436): `{ id, title, note? }` on the first setting of a group starts it, and the
   * group runs to the next one, in the manifest's order. A later setting may name it again, by its id or the same
   * object. Settings before the first group stay ungrouped at the top. After parsing, every setting of a group carries
   * the whole group object.
   */
  group: settingGroupSchema.optional(),
});

/** What can never work is said when the manifest is read (D-489): a choice without values, min above max, a key twice. */
const checkFields = (fields: z.infer<typeof settingSchema>[], ctx: z.RefinementCtx) => {
  const keys = new Set<string>();
  fields.forEach((f, i) => {
    if (f.type === "enum" && !f.values?.length) ctx.addIssue({ code: "custom", path: [i, "values"], message: `${f.key}: a choice (enum) needs values` });
    if (f.min !== undefined && f.max !== undefined && f.min > f.max) ctx.addIssue({ code: "custom", path: [i, "min"], message: `${f.key}: min is larger than max` });
    if (keys.has(f.key)) ctx.addIssue({ code: "custom", path: [i, "key"], message: `${f.key}: the key is used twice` });
    keys.add(f.key);
  });
};

/** A picture choice (D-373) is an enum, and its pictures name its own values. */
const checkPictures = (fields: z.infer<typeof settingSchema>[], ctx: z.RefinementCtx) => {
  fields.forEach((f, i) => {
    if (!f.pictures) return;
    if (f.type !== "enum") ctx.addIssue({ code: "custom", path: [i, "pictures"], message: `${f.key}: only a choice (enum) can be shown as pictures` });
    for (const v of Object.keys(f.pictures))
      if (!(f.values ?? []).includes(v)) ctx.addIssue({ code: "custom", path: [i, "pictures", v], message: `${f.key}: "${v}" is not one of its values` });
  });
};

/**
 * Setting groups (D-436): a group starts once, with a title no other group has; a setting naming a group names the one
 * running at that point, so a group's settings stay together.
 */
const checkGroups = (fields: z.infer<typeof settingSchema>[], ctx: z.RefinementCtx) => {
  const started = new Map<string, SettingGroup>();
  const titles = new Map<string, string>();
  let open: SettingGroup | null = null;
  fields.forEach((f, i) => {
    const g = f.group;
    if (g === undefined) return;
    const id = typeof g === "string" ? g : g.id;
    if (open?.id === id) {
      // Joining the running group: an object again must be the same group.
      if (typeof g !== "string" && (g.title !== open.title || (g.note ?? "") !== (open.note ?? "")))
        ctx.addIssue({ code: "custom", path: [i, "group"], message: `${f.key}: group "${id}" is started once; later settings name it by its id` });
      return;
    }
    if (started.has(id)) {
      ctx.addIssue({ code: "custom", path: [i, "group"], message: `${f.key}: the settings of group "${id}" must stay together` });
      return;
    }
    if (typeof g === "string") {
      ctx.addIssue({ code: "custom", path: [i, "group"], message: `${f.key}: group "${id}" is not started here; start it with { "id", "title" }` });
      return;
    }
    const other = titles.get(g.title);
    if (other !== undefined) ctx.addIssue({ code: "custom", path: [i, "group", "title"], message: `${f.key}: the title "${g.title}" is group "${other}"'s already` });
    titles.set(g.title, id);
    started.set(id, g);
    open = g;
  });
};

/**
 * Every setting of a group with the whole group (D-436): the boards and phones draw a heading where the group changes.
 * Assumes `checkGroups` passed.
 */
export function resolveSettingGroups<T extends { group?: string | SettingGroup }>(fields: T[]): (Omit<T, "group"> & { group?: SettingGroup })[] {
  let open: SettingGroup | undefined;
  return fields.map((f) => {
    const { group, ...rest } = f;
    if (group && typeof group !== "string" && group.id !== open?.id) open = { id: group.id, title: group.title, ...(group.note ? { note: group.note } : {}) };
    return open ? { ...rest, group: open } : rest;
  });
}

/** An AI player's option (play style, level): a setting that may also be picked at random (D-226). */
const aiOptionSchema = settingSchema.omit({ group: true }).extend({
  /**
   * A new AI player gets one of `values` at random instead of `default` (D-226): the table picks it when the AI player
   * joins a table with the game chosen (or the game is chosen), keeps it, and shows it; it can be changed as any option.
   */
  random: z.boolean().optional(),
});

/** A picture in the game's own `assets/` folder. */
const assetPicture = z.string().max(200).regex(/^assets\/[\w./-]+\.(webp|jpe?g|png)$/i, "a WebP, JPEG or PNG picture in assets/").refine((p) => !p.includes(".."), "no ..");
/**
 * What a game shows of itself in the lobby (D-509). Every part is optional; what is missing the lobby makes itself.
 * The pictures' shapes are the contract, not their pixels: a larger monitor (4K) asks for nothing new.
 */
export const posterSchema = z.object({
  /** 16:9, 1600 × 900: beside the words while the lobby faces north or south. The main thing right of the middle. */
  wide: assetPicture.optional(),
  /** 1:1, 1400 × 1400: behind the words while the lobby faces east or west. The main thing in the upper half. */
  square: assetPicture.optional(),
  /** 16:9, 480 × 270: the game's card on the ribbon; without it, `wide` drawn small. */
  card: assetPicture.optional(),
  /** One line that makes people want to play, instead of the first sentence of the rules for players. */
  tagline: z.string().trim().min(1).max(90).optional(),
});
export type Poster = z.infer<typeof posterSchema>;

export const manifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  version: z.string(),
  sdk: z.string(),
  description: z.string().optional(),
  players: z.union([
    z
      .object({ min: z.number().int().min(1).max(8), max: z.number().int().min(1).max(8) })
      .refine((p) => p.min <= p.max, "players.min must not be above players.max"),
    z.array(z.number().int().min(1).max(8)).nonempty(),
  ]),
  turnModel: z.enum(["sequential", "simultaneous"]),
  seatLayouts: z.array(z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(6), z.literal(8)])).nonempty(),
  /** Edges of the table the game can seat players on. Not about which way the board faces: games draw the same
   *  either way, and the lobby faces whichever edge the table is turned to (D-079). */
  edges: z.array(z.enum(["north", "east", "south", "west"])).refine(
    (e) => e.includes("north") && e.includes("south"),
    "every game must support north and south",
  ),
  seatConstraints: z.unknown().nullable().optional(),
  /**
   * Where a single player at the table sits (D-128b): when exactly one human plays at the table (the others remote or
   * AI) and they are on another edge, the table moves them to a seat on this edge when the game starts, swapping with
   * whoever sits there. With two or more people at the table everyone keeps their seat. For games whose board has a
   * front side, e.g. Chess, where the remote players' boards turn to them by themselves (D-059).
   */
  localSeat: z.enum(["north", "east", "south", "west"]).optional(),
  /** People and AI players may take a free seat while the game runs (D-562): the game's `onSeatJoined`. */
  dynamicPlayers: z.boolean().default(false),
  /**
   * AI players may be taken out of the running game on the board (D-586): the game's `onSeatLeft` says what becomes of
   * what they have, and the game goes on with one seat fewer, but never with a number of players that
   * `players` doesn't allow. A choice of its
   * own, apart from `dynamicPlayers`: in many games a seat can't simply go (its cards, its pieces, a fixed number).
   */
  removablePlayers: z.boolean().default(false),
  saveGame: z.boolean().default(false),
  settings: z.array(settingSchema).superRefine(checkFields).superRefine(checkPictures).superRefine(checkGroups).transform(resolveSettingGroups).default([]),
  ai: z
    .object({
      supported: z.boolean(),
      options: z.array(aiOptionSchema).superRefine(checkFields).superRefine(checkPictures).default([]),
      hostConfig: z.array(z.unknown()).default([]),
      /**
       * Time an AI player may think about one move before the game pauses and the board offers "Play now" (D-112).
       * Only an AI that answers asynchronously can take that long; a synchronous one answers at once.
       */
      timeoutSeconds: z.number().int().min(1).max(600).default(20),
      /** Run the AI in a worker thread, so a long search never blocks the table (D-112). */
      worker: z.boolean().default(false),
      /**
       * A short text the board shows under an AI player's options (D-224), e.g. the licence of an engine the game's AI
       * uses. Plain text; https:// links become links.
       */
      notice: z.string().max(600).optional(),
    })
    .default({ supported: false, options: [], hostConfig: [], timeoutSeconds: 20, worker: false }),
  simulation: z.object({ supported: z.boolean(), headless: z.boolean() }).default({ supported: false, headless: false }),
  remoteBoardControl: z.boolean().default(true),
  /**
   * Intents a player may also send by touching the board (D-102), e.g. Pachisi's "move": tapping a token on the table's
   * screen instead of the phone. The table's board may send them for players sitting at the table, a remote board
   * only for its own player. Anything else still comes from the phones only.
   */
  boardIntents: z.array(z.string().regex(/^[A-Za-z][\w-]{0,39}$/)).max(10).default([]),
  /**
   * Timers the board may fire early (D-136), e.g. Hold'em's "next", which ends the pause on a hand's result. The
   * table's board may, and remote boards with board control. The firing is logged like any timer, so replay is exact.
   */
  skipTimers: z.array(z.string().regex(/^[A-Za-z][\w-]{0,39}$/)).max(10).default([]),
  /**
   * Quiet intents (D-403): intent names that are not moves. A phone (or the board, with `boardIntents`, or an AI player)
   * tells the game what its player is doing, a fitting picked and turned, a lamp lit, without making a move. The rules
   * get them in `onIntent` like any intent and may accept (and change the state) or refuse; accepted ones are logged
   * and replayed exactly. But they are not moves: the statistics don't count or time them, AI players and the board's
   * pacing don't wait for them, and the Game Viewer shows them faintly, unnumbered.
   */
  quietIntents: z.array(z.string().regex(/^[A-Za-z][\w-]{0,39}$/)).max(10).default([]),
  lobbyButton: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).default("bottom-right"),
  /**
   * Which way a running game may face on the table's board (D-227): `north-south` (the turn button flips between the
   * two, D-101) or `any`, for games played from all four edges: the lobby's corner arrows stay during the game and face
   * it toward any edge, without the turn button, and the Lobby button moves beside its corner to make room.
   */
  facing: z.enum(["north-south", "any"]).default("north-south"),
  deck: z.object({ minWidth: z.number().optional(), orientation: z.string().optional() }).optional(),
  permissions: z.array(z.string()).default([]),
  /**
   * The game keeps data on the table between games (D-302), such as favourites: its board and its players' phones get
   * `ctx.store`. JSON only, 64 entries and 256 KB per game, on the table's own computer; never part of the rules or log.
   */
  storage: z.boolean().default(false),
  /**
   * The Game Viewer's extra columns (D-120), filled from the `columns` of the game's `describe`. Besides these it always
   * shows the move number, time, player and the step's text.
   */
  viewer: z
    .object({ columns: z.array(z.object({ key: z.string().regex(/^[A-Za-z][\w-]{0,30}$/), label: z.string().max(24) })).max(4).default([]) })
    .default({ columns: [] }),
  /** Test games are hidden on the board unless the table is configured to show them. */
  test: z.boolean().default(false),
  /**
   * Where the lobby lists the game (D-425): `featured` games first, with a brass mark, then `standard` ones, then
   * `example` games (mostly of interest to developers, such as Coin Flip), marked *Developer example*; by name within
   * each. Without the field the platform's own list decides (`LOBBY_DEFAULTS`), else `standard`. `preview` (D-426) is an
   * experiment: listed last, after test games, marked *Local Preview*, and only on tables started with
   * `scripts/local-table.sh` (`SHOW_PREVIEW_GAMES=1`); every other table hides it, even with its folder installed.
   */
  lobby: z.enum(["featured", "standard", "example", "preview"]).optional(),
  /** The game's pictures and line in the lobby (D-509). A wrong one is left out, never the game (games.ts says so). */
  poster: posterSchema.optional().catch(undefined),
});

export type Manifest = z.infer<typeof manifestSchema>;

export function allowedPlayerCounts(m: Manifest): number[] {
  if (Array.isArray(m.players)) return [...m.players];
  const out: number[] = [];
  for (let n = m.players.min; n <= m.players.max; n++) out.push(n);
  return out;
}

export type LobbyPlace = "featured" | "standard" | "example" | "preview";

/**
 * The lobby's place of public games whose manifest doesn't say yet (D-425): the showcase games of the public example
 * repository, until their manifests carry `lobby`. A manifest's own `lobby` always wins.
 */
export const LOBBY_DEFAULTS: Readonly<Record<string, LobbyPlace>> = { "copper-pipes": "featured", "nebula-express": "featured" };

/** Where the lobby lists a game (D-425): its manifest's `lobby`, else the platform's default for its id, else standard. */
export function lobbyPlace(m: Pick<Manifest, "id" | "lobby">): LobbyPlace {
  return m.lobby ?? LOBBY_DEFAULTS[m.id] ?? "standard";
}

/** The most players the game takes. */
export function maxPlayers(m: Manifest): number {
  return Array.isArray(m.players) ? Math.max(...m.players) : m.players.max;
}

// ---------- Lobby ----------

export type Phase = "idle" | "ready" | "active" | "paused" | "terminating" | "finished";

/**
 * Player colours (D-106): one per player, chosen in the board's settings and the same in every game. By default a player
 * takes their seat's colour, `PLAYER_COLORS[seat % 8]`. The classic set (D-147): yellow, sky, red, green, purple, pearl,
 * orange, pink; distinct on the felt, and as distinct as eight colours can be for red-green colour blindness.
 */
export const PLAYER_COLORS = ["#f2d24b", "#5fb7e8", "#e5484d", "#7fd18b", "#9d6bf0", "#dde3ea", "#f08a3c", "#ef8fcf"] as const;

export interface PlayerInfo {
  id: string;
  name: string;
  kind: "human" | "ai";
  location: "local" | "remote";
  seat: number | null;
  connected: boolean;
  /** Left the running game on their phone (D-158, D-588); the seat waits for them or for somebody else. */
  left?: true;
  ready: boolean;
  /** AI players: options chosen on the board (e.g. play style); manifest defaults fill the rest at start. */
  aiOptions?: Record<string, unknown>;
  /** This player's colour while seated (D-106): their own choice, else their seat's; null without a seat. */
  color?: string | null;
}

export interface GameSummary {
  text: string;
  highlights: Record<string, unknown>;
  /** Optional statistics the result screen shows as a table (D-091), e.g. per player: correct guesses, heads %. */
  table?: { columns: string[]; rows: (string | number)[][] };
  /**
   * Optional awards for the statistics window (D-140): a title for the players who stood out, e.g. "The Killer" for
   * the most captures. The host drops awards that nobody or every player holds.
   */
  awards?: GameAward[];
  /** Filled in by the host (D-140): each seat's player at the end, for the awards; `changed`: another player took the seat over during the game (D-159). */
  players?: { seat: number; name: string; ai: boolean; changed?: boolean }[];
  /** Filled in by the host from the game log (D-140): moves and thinking time per player. */
  play?: { columns: string[]; rows: (string | number)[][] };
}

/** One award in the statistics window (D-140). */
export interface GameAward {
  /** Stable id, e.g. "killer". */
  id: string;
  /** One emoji. */
  icon: string;
  title: string;
  /** One short line, e.g. "Sent the most marbles home." */
  blurb?: string;
  /** The seats holding it (ties share it). */
  seats: number[];
  /** The value that won it, e.g. "5 captures". */
  value?: string;
}

export interface LobbyState {
  stateRev: number;
  tableName: string;
  layout: SeatLayout;
  seatEdges: Edge[];
  frontEdge: Edge;
  /**
   * The edge a game faces on the table's board (D-151): north or south (D-101), the last of the two the table faced;
   * turning the lobby east or west leaves it. For a game with `facing: "any"` (D-227) it is the table's facing, any of
   * the four. Phones use it to show the board the way their player sees it.
   */
  gameFacing: Edge;
  players: PlayerInfo[];
  phase: Phase;
  game: {
    id: string;
    name: string;
    version: string;
    settings: Record<string, unknown>;
    lobbyButton: string;
    /** The manifest's `facing` (D-227): `any` keeps the corner arrows during the game. */
    facing: "north-south" | "any";
    edges: Edge[];
    /** Player counts the game accepts. */
    players: number[];
    /** What the game still needs before it can start, in plain words (empty when only Ready is missing). */
    needs: string[];
    /**
     * Display choices made in the board's settings for this game (D-088), e.g. Pachisi's player colours.
     * Kept per game on this table, shared with the board and every deck; never part of the game's rules or log.
     */
    prefs: Record<string, unknown>;
    /** Whether the game keeps data on the table (its manifest's `storage`, D-302): its board and decks get `ctx.store`. */
    storage: boolean;
    /**
     * The manifest's `quietIntents` (D-403): intent names that are not moves. The phone's `ctx.send` sends them at most
     * one at a time per name, the newest winning.
     */
    quietIntents: string[];
    /** Where the game's rules for players are (`/games/<id>/how-to-play.md`), or null if it ships none (D-099). */
    howToPlay: string | null;
    /**
     * The chosen settings as the rules page lists them: label and value, in the manifest's order; for a choice also
     * `text`, its value as it reads (the manifest's `labels`, D-436); and the title of the setting's group (D-436), if
     * it has one.
     */
    settingsShown: { label: string; value: unknown; text?: string; group?: string }[];
  } | null;
  /** Seat layouts that may be chosen now: the selected game's, or, with none selected, any visible game's. */
  layouts: SeatLayout[];
  /**
   * Changes whenever the games list (`GET /api/v1/games`, GameAvailability) may have changed (D-347): games installed or
   * updated, a game running or not, the seated players, the seat layout, the developer setting, the table offline. A
   * board fetches the list again only when it changes. Opaque; compare it, don't read it.
   */
  gamesKey: string;
  summary: GameSummary | null;
  joinUrl: string;
  /**
   * Joining through the game service (D-405), on a table that has been connected to it since it started: `url` is what
   * the board's QR code holds then (a link on the service that brings a phone to the table from the Wi-Fi or from
   * outside), instead of `joinUrl`, which stays the address to type on the table's own network. Null on a table
   * without the service, one the service has not taken yet (or no longer takes), or with the joining switched off
   * (JOIN_ANYWHERE=0): the QR code holds `joinUrl`, and the board says "Local network only". Part of the lobby state
   * the table's own board and the phones on its network share, as `joinUrl` is (they can scan the QR code anyway);
   * never sent to remote boards, remote players or phones that came through the service.
   */
  joinAnywhere?: { url: string } | null;
  cloud: CloudStatus;
  /**
   * Why the running game is paused and what the board may offer. "ai": an AI player is past its time for a move
   * (D-112); the board offers "Play now" for it (`ai`), and the game goes on by itself if the AI answers first.
   * "exchange" (D-352): a board has its exchange window open; the game holds until it is closed (`exchange`: whose seat).
   */
  pause: {
    reason: "ai" | "player" | "exchange";
    since: number;
    ai?: { playerId: string; name: string; seat: number; since: number };
    /** "player" (D-119): the players the game can't go on without, whose phones are away, and the game's reason. */
    players?: { playerId: string; name: string; seat: number; since: number; text: string; left?: boolean }[];
    /** "exchange" (D-352): the seat being exchanged and its player's name. */
    exchange?: { seat: number; name: string | null };
  } | null;
  /**
   * During a game (D-119): players the game can't go on without, with the game's reason. Removing one ends the game;
   * the board says so before it asks.
   */
  needed: Record<string, string>;
  /**
   * Seat → colour for empty seats whose player left during the game (D-125), read by `playerColor(info, seat)` in the
   * board kit. A player who leaves keeps the seat now (it waits, D-144), so the host sends it empty; it stays in the
   * game contract for games that read it.
   */
  seatColors: Record<number, string>;
  /**
   * AI players thinking about a move for more than a moment (D-112): their seat, since when, and the time they may
   * take (host clock, `deadline`). Games may show it; the board shows "Play now" once a deadline has passed.
   */
  aiThinking: { playerId: string; seat: number; since: number; deadline: number }[];
  /**
   * Remote play: whether remote boards may act (for a remote board, as the host decides it for that browser, D-277),
   * and how many remote players fit. `joined`: invites (codes) that brought a player, newest last, with that player's
   * name (D-164). `watching`: only in the state a remote board gets whose browser has no player at the table (D-167,
   * D-168). `mayJoin`: only for remote boards, whether their page shows the deck (a player, or one let in to play).
   * `watcherId`: only in a watcher's own state, their id in `watchers` (D-221).
   */
  remote: { boardControl: boolean; maxPlayers: number; players: number; joined: { invite: string; name: string }[]; watching?: boolean; mayJoin?: boolean; watcherId?: string };
  /** The table's display choices from the board's settings (D-092), followed by every board, remote ones too. */
  display: { sound: boolean };
  /**
   * The table's rules for games with AI players, set in the board's settings outside a game: `awayToAi`, the minutes a
   * player of a running game may be away before an AI player takes their seat (0: never, D-159, D-236);
   * `distinctAiStyles`, a random AI option avoids values other AI players have (D-237).
   */
  rules: { awayToAi: 0 | 3 | 5; distinctAiStyles: boolean };
  /**
   * Players away during the game, whose seat waits (D-144); the board offers to exchange them (D-159). `left`: they
   * left the game from their phone (D-158) and won't come back to it.
   */
  away: { playerId: string; name: string; seat: number; since: number; left?: boolean }[];
  /**
   * The seat exchange the board has open (D-159): seat `seat` (now `name`'s) waits for a person to join with `url`, at
   * the table (`local`, a QR code) or remotely (an invite). Null when none is open. `watcher`: the exchange is for
   * that watcher, who takes the seat from their own page (D-168).
   */
  exchange: { seat: number; kind: "local" | "remote"; url: string; since: number; playerId: string | null; name: string | null; watcher?: { id: string; name: string } | null } | null;
  /** Remote watchers (D-168): browsers that see the board without a player, by an id of their own and a name. */
  watchers: { id: string; name: string }[];
  /**
   * The developer settings (D-118, D-175): games without a player at the table; play from the board.
   * `protectedPlayer`: the one player the board may not remove while the first is off (the last one at the table,
   * while a game is chosen or running).
   */
  developer: { allowNoLocalPlayer: boolean; boardDeck: boolean; protectedPlayer: string | null };
  /** The table may be quit from its own board (D-315): a table on a computer of its own, started with TABLE_QUIT=1. */
  canQuit?: boolean;
  /** A page of the table's computer (TABLE_COMPUTER_PAGE, D-414), the table's own board only: its address and button text. */
  computerPage?: { url: string; label: string };
  /** Private games with a game key on this computer (D-417), the table's own board only: the key's start and expiry, never the key. */
  privateGames?: { key: { prefix: string; expiresAt: string | null } | null; packages: { repository: string; games: { name: string; version: string }[] }[] };
  /** The computer has no address on a network (D-415): the board shows no QR code, but how to connect it. */
  noNetwork?: boolean;
  /**
   * The computer's time zone as a page of it says (TABLE_TIME_ZONE_URL, the USB stick, D-420), the table's own boards
   * only: an IANA name and where it came from (a phone at the table, chosen on that page, or not set). The board's
   * clock and screensaver use it; without it, the browser's own.
   */
  timeZone?: { name: string; source: "phone" | "manual" | "none" };
  /**
   * What this start asks of the table's own screen (--screensaver minutes, --pointer, --sound percent; D-319). Not
   * saved: it wins over what the board's browser keeps until the setting is changed on the board. `start` tells one
   * start of the table from the next.
   */
  screen?: { start: number; screensaver?: number; pointer?: boolean; sound?: number; kiosk?: boolean };
  /** Why nobody can take a seat now (every seat taken, or the chosen game is full), or null (D-129). */
  noSeat: string | null;
  /** Free seats of the running game that a newcomer may take now (D-562); empty between games and in games with fixed players. */
  openSeats: number[];
  /** AI players that may be taken out of the running game now (D-586), by id; empty unless the game allows it. */
  removable: string[];
  /** "Player N" for someone joining without a name (D-244): the deck's name field and the invite start with it. */
  suggestedName: string;
  /**
   * Request to join (D-379): the phone asking the board now, if any, as the table's own board shows it ("Let <name>
   * join the board?"), with how many more wait behind it. Never sent to remote boards.
   */
  joinRequest?: { id: string; name: string; expiresAt: number; waiting: number } | null;
  /**
   * The git checkouts on this computer the games run from (D-251): a table of scripts/local-table.sh plays local
   * clones at their branches, not what the service delivers. Empty on a table whose games aren't in a checkout.
   */
  checkouts: { name: string; path?: string; branch: string; commit: string; changed: boolean; games: string[]; platform?: boolean }[];
  /** A table of scripts/local-table.sh (LOCAL_TABLE=1, D-251): the board says once that it is local. */
  localTable: boolean;
  /** The table's own board shows its screensaver (D-328): phones at the table rest too. */
  boardResting?: boolean;
}

export interface CloudStatus {
  status: "disabled" | "pending" | "online" | "offline" | "revoked";
  pairingCode?: string;
  /**
   * While pending: the service had removed this table after `days` without contact (D-353), so it pairs again; the
   * board says so beside the new pairing code. Absent otherwise.
   */
  removed?: { days: number };
  /**
   * The table's pre-approved access code (D-113), if it has one: never the code, only its first two characters, where
   * it came from (TABLE_CODE/--code at start, or typed on the board) and what the service said about it ("waiting"
   * until it has answered).
   */
  code?: AccessCodeStatus | null;
}

export interface AccessCodeStatus {
  hint: string;
  source: "start" | "board";
  status: "waiting" | "accepted" | "unknown" | "expired" | "revoked" | "in-use";
  /**
   * While accepted: when the code's validity ends, on the table's clock (ms), or null for forever; absent while the
   * service has not said. Past it, the table keeps working (validity counts only for the first use) and the board
   * shows the code as expired.
   */
  expiresAt?: number | null;
}

export interface GameAvailability {
  id: string;
  name: string;
  version: string;
  description?: string;
  /** The game can be chosen now (the table then adapts its seats to it). */
  selectable: boolean;
  /** Why it cannot be chosen now. */
  reasons: string[];
  /** What it would still need before it could start, in plain words (e.g. "needs two more players"). */
  needs: string[];
  /**
   * Seats to free before it can be chosen (D-282), when only the players block it: `remove` players beyond its maximum
   * `max`, and `ai` when it has no AI players but some are seated. The board offers to remove them.
   */
  room?: { remove: number; ai: boolean; max: number };
  seatLayouts: SeatLayout[];
  ai: boolean;
  simulation: boolean;
  players: number[];
  settings: Manifest["settings"];
  aiOptions: Manifest["ai"]["options"];
  /**
   * How the table's new AI players of this game start (D-392), per AI option: the value the table chose in the window
   * that chooses the game, or `{ random: true }` (a draw for each new AI player); else the manifest's `random` or
   * `default`. Kept per game with the table's game data.
   */
  newAiOptions: Record<string, unknown>;
  /** The game's text for its AI players' options window (D-224), if it has one. */
  aiNotice?: string;
  /** The game came from an extra-game repository (D-097), not with the table. */
  extra?: boolean;
  /** That repository's name, e.g. "synth-game" (D-287), when the table knows it. */
  repo?: string;
  /** That repository is private on GitHub (D-287). */
  private?: boolean;
  /**
   * How the game reached the table (D-289): "service" for a bundle from the Game Table service, "download" for the
   * packages' starter; with the repository's branch and short commit when known. Absent for built-in games and clones.
   * "package": a package the starter installed with a game key (D-362), as released then, not GitHub as it is now.
   */
  via?: "service" | "download" | "package";
  branch?: string;
  commit?: string;
  /** Where the game's rules for players are, or null (D-099). */
  howToPlay: string | null;
  /**
   * Where the lobby lists it (D-425): the list comes featured first, then standard, then examples, then test games, then
   * previews (D-426, only on local-table.sh tables), by name in each.
   */
  lobby: LobbyPlace;
  /** The game's own pictures (addresses) and line for the lobby (D-509), from its manifest; only what it has. */
  poster?: Poster;
  /** A test game (manifest `test`, D-437): only on tables that show test games, marked *Test game* in the lobby. */
  test?: boolean;
}
