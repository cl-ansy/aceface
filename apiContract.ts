import type { captcha, USERNAME_ERROR_CODES } from "better-auth/plugins";
import { z } from "zod";

export const API_PATHS = {
  me: "/api/me",
  markers: "/api/wallet/markers",
  repayments: "/api/wallet/repayments",
  bankruptcies: "/api/wallet/bankruptcies",
  tables: "/api/tables",
  lobby: "/api/lobby",
  canvasFailures: "/api/canvas-failures",
} as const;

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

/** The game a table plays, by its name with a code in upper case. A name no table can have gives blackjack. */
export function gameAt(table: string): GameName {
  const { roulette } = CODE_PREFIXES;
  const isRouletteCode =
    table.startsWith(roulette) &&
    table.length === roulette.length + CODE_LENGTH;
  return table === ROULETTE_TABLE || isRouletteCode ? "roulette" : "blackjack";
}

export function tableSocketPath(name: string): string {
  return `/table/${name}/socket`;
}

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
export const MAX_FAILURE_TEXT_LENGTH = 2000;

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
/** A table a player can join from the lobby. Its name is null when its creator gave it none, and for the main table. */
export type LobbyTable = Readonly<z.infer<typeof lobbyTableSchema>>;

export const lobbySchema = z.object({
  tables: z.array(lobbyTableSchema).readonly(),
});
export type LobbyTables = z.infer<typeof lobbySchema>;

/** Why one of our own routes refused. The account routes have codes instead. */
export const ROUTE_ERRORS = [
  "idempotencyKeyRequired",
  "bodyTooLarge",
  "invalidAmount",
  "invalidTable",
  "invalidFailure",
  "nameNotAllowed",
  "tooManyTables",
  "tooManyRequests",
  "tableNotFound",
  "notBroke",
  "moreThanDebt",
  "insufficientFunds",
  "keyReused",
  "noDebt",
  "alreadyBankruptToday",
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

export type NewTableRequest = {
  readonly name: string | null;
  /** Blackjack when it's left out, as by a page from before there was a choice. */
  readonly game?: GameName;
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
