import type { GameName } from "../../apiContract.ts";
import type { LobbyLimits } from "./lobbies.ts";

/** Every public lobby's tables, in order. A game that's here twice has a second table, with the number 2. */
export const LOBBY_GAMES: ReadonlyArray<GameName> = ["blackjack", "roulette"];

/** How many people one lobby takes, however many tabs each has. Someone with a seat in it gets in past that. */
export const LOBBY_CAP = 30;

export const LOBBY_LIMITS: LobbyLimits = {
  // 80% of the cap, which leaves room for friends who arrive by link.
  fill: 24,
  lowSeats: 5,
};

/** How long a lobby has to be empty before it closes. Longer than a page ever waits to connect again, so a deploy doesn't scatter a group. */
export const EMPTY_MS = 2 * 60 * 1000;
/** How often a lobby checks that what it has and what Postgres has are still so. */
export const LOOK_AGAIN_MS = 5 * 60 * 1000;
/** How long a page can go without a ping before its socket is taken for dead. Long enough for a hidden tab, whose timers can run as rarely as once a minute. */
export const SILENT_MS = 2 * 60 * 1000;
/** How long a lobby can say nothing to Postgres before its object is taken for lost. */
export const LOST_MS = 3 * LOOK_AGAIN_MS;
