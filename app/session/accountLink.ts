/** What an email's link sets a password for: a guest being saved, or an account that has one. */
export type LinkPurpose = "save" | "reset";

/** A link from an email. Only its token counts to the server, since anyone can write a link. */
export type AccountLink = {
  readonly purpose: LinkPurpose;
  readonly token: string;
  readonly email: string;
  readonly playerId: string;
};

const PURPOSES: ReadonlyArray<LinkPurpose> = ["save", "reset"];

/** The parts of a window this reads, so tests can pass a stub. */
export type LinkWindow = {
  readonly location: Pick<Location, "hash" | "pathname" | "search">;
  readonly history: Pick<History, "replaceState">;
};

/** Reads the link the page was opened with, and takes its token out of the address bar. */
export function takeAccountLink({
  location,
  history,
}: LinkWindow): AccountLink | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const purpose = PURPOSES.find((name) => params.has(name));
  if (purpose === undefined) {
    return null;
  }
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  return {
    purpose,
    token: params.get(purpose) ?? "",
    email: params.get("email") ?? "",
    playerId: params.get("player") ?? "",
  };
}
