import type { RoundSummary as BlackjackSummary } from "@aceface/engine/blackjack";
import type { RoundSummary as RouletteSummary } from "@aceface/engine/roulette";
import type { captcha, USERNAME_ERROR_CODES } from "better-auth/plugins";
import { z } from "zod";

export const API_PATHS = {
  me: "/api/me",
  markers: "/api/wallet/markers",
  repayments: "/api/wallet/repayments",
  bankruptcies: "/api/wallet/bankruptcies",
  tables: "/api/tables",
  lobby: "/api/lobby",
  lobbies: "/api/lobbies",
  canvasFailures: "/api/canvas-failures",
} as const;

/** The admin page. Its API is under it, at `/api`. */
export const ADMIN_PATH = "/admin";
/** The player's id, in the page's address and the API's. */
export const ADMIN_PLAYER_PARAM = "player";
/** How many changes, or of a player's credits or rounds, come at once. */
export const ADMIN_PAGE_ROWS = 50;

export const AUTH_BASE_PATH = "/api/auth";

/** Under `AUTH_BASE_PATH`. */
export const AUTH_PATHS = {
  guestSignIn: "/sign-in/anonymous",
  signOut: "/sign-out",
  signIn: "/sign-in/email",
  requestSave: "/request-save",
  requestReset: "/request-password-reset",
  setPassword: "/set-password",
  changePassword: "/change-password",
  /** Better Auth's own route, which would change more than a username. */
  updateUser: "/update-user",
} as const;

export const GAME_NAMES = ["blackjack", "roulette"] as const;
export type GameName = (typeof GAME_NAMES)[number];

export const MAIN_TABLE = "main";
export const ROULETTE_TABLE = "roulette";
/** The tables nobody made, which are always there, in the lobby's order. */
export const PERMANENT_TABLES: ReadonlyArray<string> = [
  MAIN_TABLE,
  ROULETTE_TABLE,
];

/** How many characters a code has after its game's prefix. */
export const CODE_LENGTH = 6;
/** What a code starts with, which with its length says its game. Codes are links players keep, so these never change. */
export const CODE_PREFIXES: Readonly<Record<GameName, string>> = {
  blackjack: "",
  roulette: "R",
};

/** What a lobby table's name says. */
export type LobbyTableName = {
  /** The lobby's code. */
  readonly lobby: string;
  readonly game: GameName;
  /** 1 to 9, counting the lobby's tables of this game. */
  readonly number: number;
};

const GAME_PATTERN = GAME_NAMES.join("|");
const LOBBY_TABLE_NAME = new RegExp(`^(.+)-(${GAME_PATTERN})-([1-9])$`, "i");
// Any text in the code's place, since only the server knows which codes have a
// lobby. It's left as the URL has it: decoding a bad escape throws.
const LOBBY_PATH = new RegExp(
  `^/l/([^/]+)(?:/(${GAME_PATTERN})(?:-([1-9]))?)?/?$`,
  "i",
);

/** Such as `K7M2QX-roulette-1`. */
export function lobbyTableName({
  lobby,
  game,
  number,
}: LobbyTableName): string {
  return `${lobby}-${game}-${number}`;
}

/** Reads a lobby table's name in any case, and gives null for any other name. */
export function parseLobbyTable(name: string): LobbyTableName | null {
  const [, lobby, gameText, number] = LOBBY_TABLE_NAME.exec(name) ?? [];
  const game = gameNamed(gameText);
  return lobby === undefined || game === null
    ? null
    : { lobby: lobby.toUpperCase(), game, number: Number(number) };
}

/** The page of a lobby, by its code, or of a table in it, by the table's name. */
export function lobbyPath(name: string): string {
  const table = parseLobbyTable(name);
  if (table === null) {
    return `/l/${name}`;
  }
  const { lobby, game, number } = table;
  return `/l/${lobby}/${number === 1 ? game : `${game}-${number}`}`;
}

/** The lobby a page's path is for, with the table's name when it's a table's page. Null for a page of anything else. */
export function lobbyPlaceAt(
  pathname: string,
): { readonly lobby: string; readonly table: string | null } | null {
  const [, code, gameText, number = "1"] = LOBBY_PATH.exec(pathname) ?? [];
  if (code === undefined) {
    return null;
  }
  const lobby = code.toUpperCase();
  const game = gameNamed(gameText);
  return {
    lobby,
    table:
      game === null
        ? null
        : lobbyTableName({ lobby, game, number: Number(number) }),
  };
}

function gameNamed(text: string | undefined): GameName | null {
  return GAME_NAMES.find((game) => game === text?.toLowerCase()) ?? null;
}

/** The game a table plays, by its name with a code in upper case. A name no table can have gives blackjack. */
export function gameAt(table: string): GameName {
  const lobbyTable = parseLobbyTable(table);
  if (lobbyTable !== null) {
    return lobbyTable.game;
  }
  const { roulette } = CODE_PREFIXES;
  const isRouletteCode =
    table.startsWith(roulette) &&
    table.length === roulette.length + CODE_LENGTH;
  return table === ROULETTE_TABLE || isRouletteCode ? "roulette" : "blackjack";
}

export function tableSocketPath(name: string): string {
  return `/table/${name}/socket`;
}

/** A lobby's socket. With no code the server picks the lobby, and its first message says which. */
export function lobbySocketPath(code: string | null): string {
  return code === null ? "/lobby/socket" : `/lobby/${code}/socket`;
}

/** How a lobby closes a socket. A page can't read why one was refused, so a lobby that won't have the player opens theirs and closes it at once. */
export const LOBBY_CLOSE_CODES = {
  /** The player opened another socket, and this was their oldest. A client that reconnects on it closes another of its own. */
  replaced: 4002,
  /** No lobby has the code, or none has it any more. */
  closed: 4003,
  /** The lobby has all the people it takes. */
  full: 4004,
} as const;

/** How a table closes the sockets of a player an admin took out of their seat. */
export const REMOVED_CLOSE_CODE = 4005;

export const IDEMPOTENCY_KEY_HEADER = "idempotency-key";

/** What a new player starts with, and what a bankruptcy gives again. */
export const STARTING_GRANT_CENTS = 100_000;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
/** How long a link in an email works. */
export const LINK_SECONDS = 60 * 60;
/** How long a wrong password counts against the limits. */
export const GUESS_WINDOW_SECONDS = 15 * 60;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 16;
export const MAX_TABLE_NAME_LENGTH = 24;
/** How many tables a hosted lobby can have, of every game together. */
export const MAX_LOBBY_TABLES = 4;
export const MAX_FAILURE_TEXT_LENGTH = 2000;
export const MAX_REASON_LENGTH = 500;
/** The most credits an admin can give or take in one change, so a slip of a few digits is refused. */
export const MAX_ADJUSTMENT_CENTS = 100_000_000;

/** In words, for a whole number of minutes. */
export function durationText(seconds: number): string {
  const minutes = seconds / 60;
  return minutes === 60 ? "an hour" : `${minutes} minutes`;
}

export const meSchema = z.object({
  user: z.object({
    id: z.string(),
    /** Null for a guest. */
    email: z.string().nullable(),
    /** What others at a table see. */
    name: z.string(),
    /** Whether you can pick a username, which is once and never as a guest. */
    canPickName: z.boolean(),
  }),
  /** The table that has your money, by its name, or null. Its socket can still turn you away, since previews share wallets and not tables. */
  tableId: z.string().nullable(),
  /** What your wallet holds, which leaves out what's at a table. */
  balanceCents: z.number(),
});
export type MeAnswer = z.infer<typeof meSchema>;

export const tableSchema = z.object({ code: z.string() });
export type TableAnswer = z.infer<typeof tableSchema>;

const lobbyTableSchema = z.object({
  code: z.string(),
  name: z.string().nullable(),
  game: z.string(),
  minBetCents: z.number(),
  seats: z.number(),
  seatsTaken: z.number(),
});
/** A table a player can join from the lobby. Its name is null when its creator gave it none. */
export type LobbyTable = Readonly<z.infer<typeof lobbyTableSchema>>;

export const lobbySchema = z.object({
  tables: z.array(lobbyTableSchema).readonly(),
});
export type LobbyTables = z.infer<typeof lobbySchema>;

export const newLobbySchema = z.object({ code: z.string() });
export type NewLobbyAnswer = z.infer<typeof newLobbySchema>;

/** A lobby in the list of them, which says nothing about who's there or what any one table has. */
const openLobbySchema = z.object({
  code: z.string(),
  /** Null for a public lobby, or when its host gave it none. */
  name: z.string().nullable(),
  /** One for each table, so two blackjack tables are two. */
  games: z.array(z.string()).readonly(),
  people: z.number(),
  freeSeats: z.number(),
  /** Whether it has all the people it takes, whatever its tables have free. */
  isFull: z.boolean(),
});
export type OpenLobby = Readonly<z.infer<typeof openLobbySchema>>;

export const lobbyListSchema = z.object({
  lobbies: z.array(openLobbySchema).readonly(),
});
export type LobbyList = z.infer<typeof lobbyListSchema>;

const lobbyTableViewSchema = z.object({
  /** As its socket and its address have it. */
  name: z.string(),
  game: z.string(),
  minBetCents: z.number(),
  seats: z.number(),
  /** The game's own word, or null before anyone has been to the table. */
  phase: z.string().nullable(),
  /** Whether it's on its way out, so nobody new can open it. */
  isClosing: z.boolean(),
  taken: z
    .array(
      z.object({
        seat: z.number(),
        name: z.string(),
        /** What the seat has bet on this round, or 0. */
        betCents: z.number(),
      }),
    )
    .readonly(),
});
export type LobbyTableView = Readonly<z.infer<typeof lobbyTableViewSchema>>;

/** All a lobby's socket ever sends: the whole lobby, first as it opens and again after each change. */
export const lobbyMessageSchema = z.object({
  kind: z.literal("lobby"),
  code: z.string(),
  /** Everyone with the lobby open, once each, in the order they arrived. Two guests can have one name. */
  people: z.array(z.string()).readonly(),
  tables: z.array(lobbyTableViewSchema).readonly(),
});
export type LobbyView = Readonly<z.infer<typeof lobbyMessageSchema>>;

/** Whether a table takes bets and players. A closing one pays everyone out, and is closed once Postgres has it all. */
export type TableStanding = "open" | "paused" | "closing" | "closed";

/** How a table is, by its own object. It never has a card or the shoe's order. */
export type TableReport = {
  readonly standing: TableStanding;
  /** The game's own word. */
  readonly phase: string;
  readonly seatsTaken: number;
  readonly viewers: number;
  /** How many payouts, debts and rounds Postgres doesn't have yet. */
  readonly owed: number;
  /** The most times one of those has been sent. */
  readonly attempts: number;
};

export type AdminTable = {
  readonly name: string;
  readonly game: GameName;
  /** When the last round Postgres has from it ended, or null. */
  readonly lastRoundAt: string | null;
  /** Null when the table didn't answer. */
  readonly report: (TableReport & { readonly seats: number }) | null;
};

export type AdminLobby = {
  readonly code: string;
  /** Null for a public lobby, or when its host gave it none. */
  readonly name: string | null;
  readonly isHosted: boolean;
  readonly people: number;
  readonly freeSeats: number;
  readonly openedAt: string;
  /** Whether it's being closed by hand. Null when the lobby didn't answer. */
  readonly isClosing: boolean | null;
  /** Those someone has been to. */
  readonly tables: ReadonlyArray<AdminTable>;
};

/** Since midnight UTC. */
export type AdminTotals = {
  readonly players: number;
  readonly rounds: number;
  readonly newGuests: number;
  readonly markers: number;
  readonly markerCents: number;
};

export type AdminAnswer = {
  readonly totals: AdminTotals;
  readonly lobbies: ReadonlyArray<AdminLobby>;
  /** The newest, newest first. */
  readonly changes: ReadonlyArray<AdminChange>;
};

const changedSchema = z.object({
  /** A table's name or a lobby's code. */
  target: z.string(),
  reason: z.string().trim().min(1).max(MAX_REASON_LENGTH),
});
const changedPlayerSchema = changedSchema.extend({
  /** The player's id, in lower case as the tables know it. */
  target: z.uuid().toLowerCase(),
});
/** A change an admin asks for. */
export const adminChangeSchema = z.discriminatedUnion("action", [
  changedSchema.extend({
    action: z.enum(["pauseTable", "resumeTable", "closeTable", "closeLobby"]),
  }),
  changedSchema.extend({
    action: z.literal("renameLobby"),
    /** Null or empty takes the name away. */
    name: z.string().nullable(),
  }),
  changedPlayerSchema.extend({
    action: z.enum([
      "removePlayer",
      "signOutPlayer",
      "banPlayer",
      "unbanPlayer",
    ]),
  }),
  changedPlayerSchema.extend({
    action: z.literal("adjustCredits"),
    /** Negative to take them. */
    cents: z
      .int()
      .min(-MAX_ADJUSTMENT_CENTS)
      .max(MAX_ADJUSTMENT_CENTS)
      .refine((cents) => cents !== 0),
    /** A change sent again has the same one, so it's made once. */
    key: z.uuid(),
  }),
]);
export type AdminChangeRequest = Readonly<z.infer<typeof adminChangeSchema>>;

/** A change an admin made, or tried to. */
export type AdminChange = {
  readonly id: number;
  readonly at: string;
  /** The admin's name. */
  readonly admin: string;
  readonly action: string;
  readonly target: string;
  readonly reason: string;
  /** What a rename changed, or null. */
  readonly detail: string | null;
  /** What a change of credits gave, or took when it's negative. Null for any other. */
  readonly cents: number | null;
};

export type AdminFound = { readonly playerId: string | null };

export type AdminPlayer = {
  readonly id: string;
  readonly name: string;
  /** Null for a guest. */
  readonly email: string | null;
  readonly joinedAt: string;
  readonly isBanned: boolean;
  readonly balanceCents: number;
  readonly debtCents: number;
  /** The tables that have their money, by name. */
  readonly seatedAt: ReadonlyArray<string>;
};

/** A row of the ledger, with the wallet after it. */
export type AdminCredit = {
  readonly id: number;
  readonly at: string;
  readonly kind: string;
  readonly ref: string;
  /** `wallet` when no table moved it. */
  readonly table: string;
  readonly balanceChangeCents: number;
  readonly debtChangeCents: number;
  readonly balanceAfterCents: number;
  readonly debtAfterCents: number;
};

/** A seat of the player's in a round that's over. */
export type AdminRound = {
  readonly roundId: number;
  readonly endedAt: string;
  readonly table: string;
  readonly game: GameName;
  /** The result in a word, as the game puts it. */
  readonly outcome: string;
  readonly seat: number;
  readonly wageredCents: number;
  readonly netCents: number;
};

/** A whole round. Its summary is null when it was saved without its details. */
export type AdminFullRound = {
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly playerId: string;
    readonly name: string;
    readonly wageredCents: number;
    readonly netCents: number;
  }>;
} & (
  | { readonly game: "blackjack"; readonly summary: BlackjackSummary | null }
  | { readonly game: "roulette"; readonly summary: RouletteSummary | null }
);

/** Why one of our own routes refused. The account routes have codes instead. */
export const ROUTE_ERRORS = [
  "idempotencyKeyRequired",
  "bodyTooLarge",
  "invalidAmount",
  "invalidLobby",
  "invalidFailure",
  "invalidChange",
  "nameNotAllowed",
  "notSaved",
  "tooManyLobbies",
  "tooManyRequests",
  "tableNotFound",
  "notBroke",
  "moreThanDebt",
  "insufficientFunds",
  "keyReused",
  "noDebt",
  "alreadyBankruptToday",
  "atTable",
  "banned",
] as const;
export type RouteError = (typeof ROUTE_ERRORS)[number];

export const refusalSchema = z.object({ error: z.enum(ROUTE_ERRORS) });
export type RouteRefusal = z.infer<typeof refusalSchema>;

/** The account routes' codes that the Worker sends itself. */
export type OwnAccountErrorCode =
  | "ALREADY_SAVED"
  | "BODY_TOO_LARGE"
  | "EMAIL_IN_USE"
  | "EMAIL_NOT_SENT"
  | "INVALID_BODY"
  | "INVALID_EMAIL"
  | "INVALID_EMAIL_OR_PASSWORD"
  | "INVALID_PASSWORD"
  | "INVALID_TOKEN"
  | "NAME_ALREADY_PICKED"
  | "NOT_SAVED"
  | "TOO_MANY_EMAILS"
  | "TOO_MANY_GUESSES"
  | "UNAUTHORIZED";

/** Those and Better Auth's own. */
export type AccountErrorCode =
  | OwnAccountErrorCode
  | keyof typeof USERNAME_ERROR_CODES
  | keyof ReturnType<typeof captcha>["$ERROR_CODES"];

export type RepaymentRequest = { readonly amountCents: number };

export type NewLobbyRequest = {
  readonly name: string | null;
  /** One for each table, 1 to `MAX_LOBBY_TABLES` of them. */
  readonly games: ReadonlyArray<GameName>;
};

/** What each account route takes, by its key in `AUTH_PATHS`. */
export type AccountBodies = {
  readonly signOut: Readonly<Record<string, never>>;
  readonly signIn: { readonly email: string; readonly password: string };
  readonly requestSave: { readonly email: string };
  readonly requestReset: { readonly email: string };
  readonly setPassword: {
    readonly token: string;
    readonly newPassword: string;
  };
  readonly changePassword: {
    readonly currentPassword: string;
    readonly newPassword: string;
  };
  readonly updateUser: { readonly username: string };
};

export const CANVAS_FAILURE_KINDS = ["noWebGL", "crashed"] as const;
export type CanvasFailure = {
  readonly kind: (typeof CANVAS_FAILURE_KINDS)[number];
  readonly message: string;
  readonly stack: string | null;
  readonly reason: string | null;
};

/** What an email's link sets a password for: a guest being saved, or an account that has one. In the link it names the token. */
export const LINK_PURPOSES = ["save", "reset"] as const;
export type LinkPurpose = (typeof LINK_PURPOSES)[number];
export const LINK_EMAIL_PARAM = "email";
export const LINK_PLAYER_PARAM = "player";
