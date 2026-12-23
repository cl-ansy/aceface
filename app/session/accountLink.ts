/** What a link in an email asks the page to do. */
export type AccountLink =
  | { readonly kind: "confirm"; readonly token: string }
  | {
      readonly kind: "reset";
      readonly token: string;
      /** Only for the browser's password manager. Anyone can write a link. */
      readonly email: string;
    };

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
  const confirm = params.get("confirm");
  const reset = params.get("reset");
  if (confirm === null && reset === null) {
    return null;
  }
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  return reset === null
    ? { kind: "confirm", token: confirm ?? "" }
    : { kind: "reset", token: reset, email: params.get("email") ?? "" };
}
