import { atom } from "jotai";

import type { HostRefusal } from "@aceface/engine";

import type { GameTypes, LobbyRefusal } from "@/connection/TableConnection";
import { heldSeatAtom } from "@/state/game";
import type { AnyGame } from "@/state/games";
import { connectionAtom, connectionStatusAtom } from "@/state/table";

/** What you've sent the table and are waiting to hear about. */
export type SentMessage<Game extends GameTypes = AnyGame> =
  | { readonly kind: "sit" }
  | {
      readonly kind: "act";
      readonly seat: Game["seat"];
      readonly action: Game["action"];
    };

/** What the table hasn't answered yet. */
export const sentMessageAtom = atom<SentMessage | null>(null);

/** How a request to the wallet stands: `unanswered` can still go through, `sessionEnded` may have before the session ended, and `refused` is over and stays to say so. */
export type WalletRequestStatus =
  "sent" | "unanswered" | "sessionEnded" | "refused";

/** What you've asked to pay back, until the wallet says yes or no. */
export type Repayment = {
  readonly amountCents: number;
  /** Sent with every try, so the wallet pays it once however many arrive. */
  readonly key: string;
  /** What you owed before it. */
  readonly debtCents: number;
  readonly status: WalletRequestStatus;
};

export const repaymentAtom = atom<Repayment | null>(null);

/** How the bankruptcy you've declared stands, or null. */
export const bankruptcyStatusAtom = atom<WalletRequestStatus | null>(null);

/** Whether a repayment or a bankruptcy is waiting for its answer. */
export const isWalletBusyAtom = atom(
  (get) =>
    get(repaymentAtom)?.status === "sent" ||
    get(bankruptcyStatusAtom) === "sent",
);

/** The marker you've asked for, until its credits are here or there won't be any. */
export const askedMarkerAtom = atom<symbol | null>(null);

/** Sent with every try at a marker until that's settled, which can be after `askedMarkerAtom` has given up on it. */
export const markerKeyAtom = atom<string | null>(null);

/** How long to wait for an answer before you can try again. */
export const ANSWER_TIMEOUT_MS = 10_000;

/** Whether everything you've sent has been answered. */
export const isAnsweredAtom = atom(
  (get) =>
    get(sentMessageAtom) === null &&
    !get(isWalletBusyAtom) &&
    get(askedMarkerAtom) === null,
);

/**
 * Whether the table would hear you: the link is up, and the last thing you
 * sent has been answered, so a second click can't act on what the first led
 * to, or sit you down while your wallet is changing.
 */
export const canSendAtom = atom(
  (get) => get(connectionStatusAtom) === "online" && get(isAnsweredAtom),
);

/** How long the bottom bar says why the table refused an action. */
export const REJECTION_MS = 4000;

/**
 * Why the table last refused your action, null once it's been up for
 * REJECTION_MS or you act again. A repeat takes the next id, so it's read
 * out again. An ended session stays up until you act.
 */
export type Rejection = {
  readonly id: number;
  /** `noAnswer` when the table never said, so what you sent may have gone through. `sessionEnded` when the server didn't know who asked for a marker. `switchFailed` when your money didn't come back in time to go to another table, or Back was held for no better reason. `handInTheWay` and `ballRolling` when it was held for your round, and a lobby's refusal when it led to one that won't have you. */
  readonly reason:
    | AnyGame["reason"]
    | HostRefusal
    | LobbyRefusal
    | "noAnswer"
    | "sessionEnded"
    | "switchFailed"
    | "handInTheWay"
    | "ballRolling";
  /** What you'd sent, or null when nothing was waiting on an answer. */
  readonly sent: SentMessage | null;
};

export const rejectionAtom = atom<Rejection | null>(null);

/** Sends an action for your seat, unless the table can't hear you. */
export const sendActionAtom = atom(
  null,
  (get, set, action: AnyGame["action"]) => {
    const held = get(heldSeatAtom);
    if (held === null || !get(canSendAtom)) {
      return;
    }
    const { seat } = held;
    set(rejectionAtom, null);
    set(sentMessageAtom, { kind: "act", seat, action });
    get(connectionAtom)?.send(seat, action);
  },
);
