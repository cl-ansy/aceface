/** A key at the table, with what its button says. */
export type Shortcut = {
  readonly key: string;
  readonly label: string;
};

/** Takes a marker, at every game's table. */
export const MARKER_KEY = "M";

/** Turns the sound on or off, at every game's table and in Settings. */
export const MUTE_KEY = "Q";

/** The fields of an event target that say whether typing there enters text. */
export type KeyTarget = {
  readonly tagName?: string;
  readonly type?: string;
  readonly isContentEditable?: boolean;
};

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
]);

const TEXT_ENTRY_TAGS: ReadonlySet<string> = new Set(["TEXTAREA", "SELECT"]);

/** True where a key types or picks rather than acting at the table. */
export function isTextEntry(target: KeyTarget | null): boolean {
  if (target === null) {
    return false;
  }
  if (target.isContentEditable === true) {
    return true;
  }
  if (target.tagName === "INPUT") {
    return !NON_TEXT_INPUT_TYPES.has(target.type ?? "text");
  }
  return TEXT_ENTRY_TAGS.has(target.tagName ?? "");
}

const OPEN_OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** Whether a dialog or a menu is open, where a letter isn't the table's. */
export function isOverlayOpen(): boolean {
  return document.querySelector(OPEN_OVERLAY) !== null;
}
