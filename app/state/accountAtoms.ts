import { atom } from "jotai";
import type { Store } from "jotai";

import { clearFlag, hasFlag, setFlag } from "@/lib/browserFlags";
import {
  announceAccountChange,
  forgetEmailAccount,
  onAccountChange,
  readAccount,
  rememberEmailAccount,
} from "@/session/account";
import type { Account } from "@/session/account";
import { restoreAccountLink, takeAccountLink } from "@/session/accountLink";
import type { AccountLink, LinkWindow } from "@/session/accountLink";
import {
  pickName,
  setPassword,
  signIn,
  signOut,
} from "@/session/accountRequests";
import type { AccountRequestFailure } from "@/session/accountRequests";
import {
  connectionStatusAtom,
  currentTableAtom,
  stoppedStatusAtom,
} from "@/state/blackjackAtoms";
import { gameAtom, heldSeatAtom } from "@/state/game";
import {
  followWalletAtom,
  lobbyStoppedAtom,
  reconnectAtom,
} from "@/state/lobby";
import { balanceCentsAtom, debtCentsAtom } from "@/state/wallet";

import type { LinkPurpose, MeAnswer } from "../../apiContract.ts";

/**
 * Why something you asked of your account didn't happen. `guestFound` is a
 * guest made in another tab, whose credits signing in would lose.
 * `accountFound` is a saved account another tab signed in to, which using a
 * link would sign out. `seated` is a table that still has your credits.
 * `badSaveLink` is a `badLink` that was to save a guest. `banned` is the
 * browser's player, banned by an admin.
 */
export type AccountFailure =
  | AccountRequestFailure
  | "guestFound"
  | "accountFound"
  | "seated"
  | "badSaveLink"
  | "banned";

export type AccountAnswer = "done" | AccountFailure;

/** Who you are, null until the server says, while signed out, and always at a table with no accounts. */
export const accountAtom = atom<Account | null>(null);

/** Whether your account's dialog is open. */
export const accountDialogAtom = atom(false);

/** Whether your account is saved, which hosting a lobby needs. */
export const isSavedAtom = atom(
  (get) => (get(accountAtom)?.email ?? null) !== null,
);

const WANTS_LOBBY_FLAG = "gambaly.wantsLobby";

/** Whether a guest went to save their account so they could host a lobby, and hasn't made one or closed Host a lobby since. */
export function wantsLobby(): boolean {
  return hasFlag(WANTS_LOBBY_FLAG);
}

export function forgetWantedLobby(): void {
  clearFlag(WANTS_LOBBY_FLAG);
}

/** Opens the account's dialog for a guest who wants to host a lobby. The browser keeps that, since the email's link opens in another tab and signing in loads the page again. */
export const saveForLobbyAtom = atom(null, (_get, set) => {
  setFlag(WANTS_LOBBY_FLAG);
  set(accountDialogAtom, true);
});

/** The link from an email this page was opened with, until it's used or left. */
export const accountLinkAtom = atom<AccountLink | null>(null);

/** The token of the last link that set a password. The page can still show that link while it reloads. */
const usedLinkTokenAtom = atom<string | null>(null);

type SentLink = { readonly purpose: LinkPurpose; readonly email: string };

const lastSentLinkAtom = atom<SentLink | null>(null);

/** The last link you asked for, so the dialog still says which inbox to check when it's opened again. */
export const sentLinkAtom = atom(
  (get) => get(lastSentLinkAtom),
  (_get, set, link: SentLink | null) => {
    if (link !== null) {
      // The link signs this browser out if it's opened in another one.
      rememberEmailAccount();
    }
    set(lastSentLinkAtom, link);
  },
);

/** Closes the account's dialog. A guest who asked for no link isn't about to be saved, so Host a lobby won't open once they are. */
export const closeAccountDialogAtom = atom(null, (get, set) => {
  if (
    !get(isSavedAtom) &&
    get(sentLinkAtom) === null &&
    get(accountLinkAtom) === null
  ) {
    forgetWantedLobby();
  }
  set(accountDialogAtom, false);
});

/** Starts the page again, with a link that's open and not used yet. */
const reloadWithLinkAtom = atom(null, (get) => {
  const link = get(accountLinkAtom);
  if (link !== null && link.token !== get(usedLinkTokenAtom)) {
    restoreAccountLink(link, { location, history });
  }
  location.reload();
});

/**
 * Takes who the server says you are. A page belongs to one player, down to
 * its socket, so it starts again when that's no longer you.
 */
export const followAccountAtom = atom(null, (get, set, me: MeAnswer | null) => {
  const account = me?.user ?? null;
  set(followWalletAtom, me);
  const before = get(accountAtom);
  if (before !== null && before.id !== account?.id) {
    set(reloadWithLinkAtom);
    return;
  }
  set(accountAtom, account);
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
  set(sentLinkAtom, null);
  set(reconnectAtom);
});

/** Asks the server who you are, after this page or another tab may have changed it. */
export const checkAccountAtom = atom(null, async (get, set) => {
  const found = await readAccount();
  if (found === "unreachable" || found === "banned") {
    // The next connection asks again.
    return;
  }
  const me = found === "signedOut" ? null : found;
  if (
    get(accountAtom) === null &&
    me !== null &&
    (get(stoppedStatusAtom) ?? get(lobbyStoppedAtom)) !== null
  ) {
    // A tab that's still connecting needs none: its sign-in hears the same change and asks again.
    // A reload would lose a password typed for an open link, and using the link asks who you are first.
    if (get(accountLinkAtom) === null) {
      location.reload();
    }
    return;
  }
  set(followAccountAtom, me);
});

/**
 * Makes sure the cookie is still for the player this page shows, or the one a
 * link is for, since signing in or out replaces it, and a guest's is the only
 * key to their wallet. This page may not have heard of a change in another tab.
 * Answers `seated` when the player has to leave their seat first, which the
 * player whose id it's given never does.
 */
const confirmAccountAtom = atom(
  null,
  async (
    get,
    set,
    linkPlayerId?: string,
  ): Promise<
    "same" | "guestFound" | "accountFound" | "seated" | "banned" | "noAnswer"
  > => {
    const found = await readAccount();
    if (found === "unreachable") {
      return "noAnswer";
    }
    if (found === "banned") {
      return "banned";
    }
    const account = found === "signedOut" ? null : found.user;
    // The open page only knows of a seat at its own table, and not once it has stopped.
    const hasSeat =
      (get(stoppedStatusAtom) === null && get(heldSeatAtom) !== null) ||
      (found !== "signedOut" && found.tableId !== null);
    const before = get(accountAtom);
    if (
      before?.id === account?.id ||
      (linkPlayerId !== undefined && account?.id === linkPlayerId)
    ) {
      const isOtherGuest =
        account?.email === null && account.id !== linkPlayerId;
      const isSeatInTheWay = linkPlayerId === undefined || isOtherGuest;
      return isSeatInTheWay && hasSeat ? "seated" : "same";
    }
    if (
      before === null &&
      account !== null &&
      (account.email === null || linkPlayerId !== undefined)
    ) {
      set(accountAtom, account);
      // Shows their seat, if they have one. A guest's holds up a sign-in.
      set(reconnectAtom);
      return account.email === null ? "guestFound" : "accountFound";
    }
    set(reloadWithLinkAtom);
    return new Promise<never>(() => {});
  },
);

/** Signs in, unless that would lose a guest the player hasn't been warned about. */
export const signInAtom = atom(
  null,
  async (
    _get,
    set,
    email: string,
    password: string,
    token: string,
  ): Promise<AccountAnswer> => {
    const confirmed = await set(confirmAccountAtom);
    return confirmed === "same" ? signIn(email, password, token) : confirmed;
  },
);

/** Sets the password a link is for and signs in, with the same care for a guest the link isn't for. */
export const setPasswordAtom = atom(
  null,
  async (
    _get,
    set,
    link: AccountLink,
    newPassword: string,
  ): Promise<AccountAnswer> => {
    const confirmed = await set(confirmAccountAtom, link.playerId);
    if (confirmed !== "same") {
      return confirmed;
    }
    const answer = await setPassword(link.token, newPassword);
    if (answer === "done") {
      set(usedLinkTokenAtom, link.token);
    }
    return answer === "badLink" && link.purpose === "save"
      ? "badSaveLink"
      : answer;
  },
);

/** Picks the name of the account this page shows, and never of another tab's, since a pick is for good. */
export const pickNameAtom = atom(
  null,
  async (get, set, name: string): Promise<AccountAnswer> => {
    const confirmed = await set(confirmAccountAtom, get(accountAtom)?.id);
    return confirmed === "same" ? pickName(name) : confirmed;
  },
);

/** Signs out of the account this page shows, and never of another tab's guest. */
export const signOutAtom = atom(
  null,
  async (_get, set): Promise<AccountAnswer> => {
    const confirmed = await set(confirmAccountAtom);
    return confirmed === "same" ? signOut() : confirmed;
  },
);

export function bindAccountChanges(store: Store): () => void {
  return onAccountChange(() => void store.set(checkAccountAtom));
}

type HashWindow = LinkWindow & {
  addEventListener(type: "hashchange", listener: () => void): void;
  removeEventListener(type: "hashchange", listener: () => void): void;
};

/** Opens the account's dialog for a link from an email, in a page that's already open too. */
export function bindAccountLinks(store: Store, win: HashWindow): () => void {
  function takeLink(): void {
    const link = takeAccountLink(win);
    if (link !== null) {
      // A visitor with no session is here for an account, not to be a new guest.
      rememberEmailAccount();
      store.set(accountLinkAtom, link);
      store.set(accountDialogAtom, true);
      // Ends a wait for Turnstile, whose box would cover the dialog. A page that
      // shows an account has no such wait, and could reload on hearing it.
      if (store.get(accountAtom) === null) {
        announceAccountChange();
      }
    }
  }
  takeLink();
  win.addEventListener("hashchange", takeLink);
  return () => win.removeEventListener("hashchange", takeLink);
}

const PROMPT_DISMISSED_FLAG = "gambaly.savePromptDismissed";
/** What a guest has, less any debt, once it's suggested they save their account. */
export const SAVE_PROMPT_CENTS = 150_000;

const promptDismissedAtom = atom(false);

/** Whether no round is on, at the table or still on screen, and no bet of yours is out, which your balance leaves out. */
const isBetweenBetsAtom = atom((get) => {
  const { latestView, displayedView, hasBetOut, isSpinOnScreen } =
    get(gameAtom);
  return (
    get(latestView)?.round === null &&
    get(displayedView)?.round === null &&
    !get(hasBetOut) &&
    !(isSpinOnScreen !== undefined && get(isSpinOnScreen))
  );
});

/** Whether a dialog that opens by itself would cover no hand of yours: in the lobby, at a table you've been turned away from, or at one that says you have no bet out. */
export const isHandFreeAtom = atom((get) => {
  if (get(currentTableAtom) === null || get(stoppedStatusAtom) !== null) {
    return true;
  }
  const { latestView, hasBetOut } = get(gameAtom);
  return get(latestView) !== null && !get(hasBetOut);
});

/** Whether to suggest that a guest saves their account: between rounds, while they have enough to lose, until they say no. */
export const savePromptAtom = atom(
  (get) =>
    get(accountAtom)?.email === null &&
    get(sentLinkAtom) === null &&
    (get(balanceCentsAtom) ?? 0) - (get(debtCentsAtom) ?? 0) >=
      SAVE_PROMPT_CENTS &&
    get(connectionStatusAtom) === "online" &&
    get(isBetweenBetsAtom) &&
    !get(accountDialogAtom) &&
    !get(promptDismissedAtom) &&
    !hasFlag(PROMPT_DISMISSED_FLAG, "sessionStorage"),
);

/** Kept for the tab's session, since a new version loads the page again. */
export const dismissSavePromptAtom = atom(null, (_get, set) => {
  setFlag(PROMPT_DISMISSED_FLAG, "sessionStorage");
  set(promptDismissedAtom, true);
});
