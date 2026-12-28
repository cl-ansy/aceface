import {
  LINK_EMAIL_PARAM,
  LINK_PLAYER_PARAM,
  LINK_PURPOSES,
} from "../../apiContract.ts";
import type { LinkPurpose } from "../../apiContract.ts";

/** A link from an email. Only its token counts to the server, since anyone can write a link. */
export type AccountLink = {
  readonly purpose: LinkPurpose;
  readonly token: string;
  readonly email: string;
  readonly playerId: string;
};

/** The parts of a window this reads, so tests can pass a stub. */
export type LinkWindow = {
  readonly location: Pick<Location, "hash" | "pathname" | "search">;
  readonly history: Pick<History, "replaceState" | "state">;
};

/** Reads the link the page was opened with, and takes its token out of the address bar. */
export function takeAccountLink({
  location,
  history,
}: LinkWindow): AccountLink | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const purpose = LINK_PURPOSES.find((name) => params.has(name));
  if (purpose === undefined) {
    return null;
  }
  // The router keeps the entry's place in the tab's history in its state.
  history.replaceState(
    history.state,
    "",
    `${location.pathname}${location.search}`,
  );
  return {
    purpose,
    token: params.get(purpose) ?? "",
    email: params.get(LINK_EMAIL_PARAM) ?? "",
    playerId: params.get(LINK_PLAYER_PARAM) ?? "",
  };
}

/** Puts a link back in the address bar, for the page a reload opens. */
export function restoreAccountLink(
  link: AccountLink,
  { location, history }: LinkWindow,
): void {
  const params = new URLSearchParams({
    [link.purpose]: link.token,
    [LINK_EMAIL_PARAM]: link.email,
    [LINK_PLAYER_PARAM]: link.playerId,
  });
  // Setting location.hash would fire hashchange, and this page would take the link out again.
  history.replaceState(
    history.state,
    "",
    `${location.pathname}${location.search}#${params}`,
  );
}
