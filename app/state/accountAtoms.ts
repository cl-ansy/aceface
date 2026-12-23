import { atom } from "jotai";
import type { Store } from "jotai";

import { hasFlag, setFlag } from "@/lib/browserFlags";
import {
  announceAccountChange,
  forgetEmailAccount,
  onAccountChange,
  readAccount,
  rememberEmailAccount,
} from "@/session/account";
import type { Account } from "@/session/account";
import {
  connectionStatusAtom,
  displayedViewAtom,
  reconnectAtom,
  seatStatsAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

/** Who you are, null until the server says, while signed out, and always at a table with no accounts. */
export const accountAtom = atom<Account | null>(null);

/** Whether your account's dialog is open. */
export const accountDialogAtom = atom(false);

/**
 * Takes who the server says you are. A page belongs to one player, down to
 * its socket, so it starts again when that's no longer you.
 */
export const followAccountAtom = atom(
  null,
  (get, set, account: Account | null) => {
    const before = get(accountAtom);
    if (before !== null && before.id !== account?.id) {
      location.reload();
      return;
    }
    set(accountAtom, account);
  },
);

/** Your guest account has this email now, and is otherwise as it was. */
export const emailAddedAtom = atom(null, (get, set, email: string) => {
  const account = get(accountAtom);
  if (account === null) {
    return;
  }
  rememberEmailAccount();
  set(accountAtom, { ...account, email });
  announceAccountChange();
});

/** Starts every tab again as whoever the cookie now says. It never settles, since the page is on its way out. */
export function restartAsNewAccount(): Promise<never> {
  announceAccountChange();
  location.reload();
  return new Promise<never>(() => {});
}

/** Lets a signed-out player go on as a new guest. */
export const playAsGuestAtom = atom(null, (_get, set) => {
  forgetEmailAccount();
  set(reconnectAtom);
});

/** Asks the server who you are, after another tab changed it. */
export const checkAccountAtom = atom(null, async (get, set) => {
  const found = await readAccount();
  if (found === "unreachable") {
    // The next connection asks again.
    return;
  }
  const account = found === "signedOut" ? null : found;
  if (get(accountAtom) === null && account !== null) {
    location.reload();
    return;
  }
  set(followAccountAtom, account);
});

export function bindAccountChanges(store: Store): () => void {
  return onAccountChange(() => void store.set(checkAccountAtom));
}

const PROMPT_DISMISSED_FLAG = "gambaly.savePromptDismissed";
/** How many rounds a guest plays before it's suggested they add an email. */
export const SAVE_PROMPT_ROUNDS = 3;

const promptDismissedAtom = atom(false);

/** Whether to suggest that a guest adds an email: between rounds, once they've played a few, until they say no. */
export const savePromptAtom = atom(
  (get) =>
    get(accountAtom)?.email === null &&
    get(seatStatsAtom).rounds >= SAVE_PROMPT_ROUNDS &&
    get(connectionStatusAtom) === "online" &&
    get(tableViewAtom)?.round === null &&
    get(displayedViewAtom)?.round === null &&
    !get(accountDialogAtom) &&
    !get(promptDismissedAtom) &&
    !hasFlag(PROMPT_DISMISSED_FLAG),
);

export const dismissSavePromptAtom = atom(null, (_get, set) => {
  setFlag(PROMPT_DISMISSED_FLAG);
  set(promptDismissedAtom, true);
});
