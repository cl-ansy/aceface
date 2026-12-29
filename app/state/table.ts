import { atom } from "jotai";

import type {
  ConnectionStatus,
  SeatNames,
  StoppedStatus,
  TableConnection,
} from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";
import type { AnyGame } from "@/state/games";

/** The table the page is at: `main`, `roulette` or a code. */
export const currentTableAtom = atom(MAIN_TABLE);

export const NO_SEAT_NAMES: SeatNames = new Map();

/** Who's in each seat, as the table last said. A seat just taken has no name for a moment. */
export const seatNamesAtom = atom(NO_SEAT_NAMES);

/**
 * Whether the round's `opensAt` has passed, so the table takes actions on
 * it. The scene can be ahead of it, as it is with reduced motion.
 */
export const roundOpenAtom = atom(true);

/** The last event your controls wait for, or null to wait for the latest view. */
export const awaitedSeqAtom = atom<number | null>(null);

/** How your link to the table stands, as the connection last said. */
export const connectionStatusAtom = atom<ConnectionStatus>("connecting");

/** Why you're not at the table, held while you try again, or null. */
export const stoppedStatusAtom = atom<StoppedStatus | null>(null);

/** How long you can be without a link before the screen says so. */
export const LINK_NOTICE_DELAY_MS = 1500;

/** What the screen says about a link that's been missing for LINK_NOTICE_DELAY_MS. */
export type LinkNotice = Extract<
  ConnectionStatus,
  "connecting" | "reconnecting"
>;

export const linkNoticeAtom = atom<LinkNotice | null>(null);

/**
 * What the status region says about the events that last landed. Each has
 * its own id, so a line that repeats the one before is still read out.
 */
export type Announcement = { readonly id: number; readonly text: string };

export const announcementAtom = atom<Announcement | null>(null);

/** The seat the table took from you for not betting, with what you had there. It's up until you act or sit again. */
export const lostSeatAtom = atom<{ readonly balanceCents: number } | null>(
  null,
);

export const connectionAtom = atom<TableConnection<AnyGame> | null>(null);

/** Tries again after a status that waits for you to. */
export const reconnectAtom = atom(null, (get) => {
  get(connectionAtom)?.reconnect();
});

/**
 * The seat you left mid-round, until that round is over on screen. A screen
 * reader still hears how its hands turn out, and you can't sit until then.
 */
export const leftSeatAtom = atom<AnyGame["seat"] | null>(null);
