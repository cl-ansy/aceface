import type { PlayerAction, LegalAction } from "@aceface/engine/blackjack";

import {
  OFFER_KEYS,
  offerFor,
  PLAY_ACTION_KEYS,
  PLAY_ACTION_LABELS,
  PLAY_ACTIONS,
} from "@/scene/blackjack/actions/actionSlots";
import type { PlayAction } from "@/scene/blackjack/actions/actionSlots";

export const BET_KEY = "B";
export const WITHDRAW_KEY = "W";
export const MARKER_KEY = "M";
export const LEAVE_KEY = "L";
export const SHORTCUTS_KEY = "?";

export type Shortcut = {
  readonly key: string;
  readonly label: string;
};

/** Every key at the table, with what its button says. */
export const SHORTCUTS: ReadonlyArray<Shortcut> = [
  ...PLAY_ACTIONS.map((action) => ({
    key: PLAY_ACTION_KEYS[action],
    label: PLAY_ACTION_LABELS[action],
  })),
  { key: OFFER_KEYS.take, label: "Take insurance or even money" },
  { key: OFFER_KEYS.decline, label: "Decline insurance or even money" },
  { key: BET_KEY, label: "Place the bet" },
  { key: WITHDRAW_KEY, label: "Withdraw the bet" },
  { key: MARKER_KEY, label: "Take a marker" },
  { key: LEAVE_KEY, label: "Leave your seat" },
  { key: SHORTCUTS_KEY, label: "Show these shortcuts" },
];

const PLAY_ACTION_BY_KEY: ReadonlyMap<string, PlayAction> = new Map(
  PLAY_ACTIONS.map((action) => [PLAY_ACTION_KEYS[action], action]),
);

/** What a key does now: its action if that's legal, else nothing. */
export function shortcutAction(
  key: string,
  actions: ReadonlyArray<LegalAction>,
): PlayerAction | null {
  const playAction = PLAY_ACTION_BY_KEY.get(key);
  if (playAction !== undefined) {
    return actions.includes(playAction) ? { type: playAction } : null;
  }
  if (key === WITHDRAW_KEY) {
    return actions.includes("withdrawBet") ? { type: "withdrawBet" } : null;
  }
  if (key === OFFER_KEYS.take || key === OFFER_KEYS.decline) {
    const offer = offerFor(actions);
    return offer === null
      ? null
      : { type: offer, take: key === OFFER_KEYS.take };
  }
  return null;
}

/** What a key does at the table: an action to send, a marker to take, or your seat to leave, which can ask first. */
export type KeyAction =
  | { readonly kind: "send"; readonly action: PlayerAction }
  | { readonly kind: "takeMarker" }
  | { readonly kind: "leave" };

/** What the table's buttons could do now, which is all a key can do. */
export type KeyContext = {
  readonly actions: ReadonlyArray<LegalAction>;
  /** What B places, null while there's no bet to place. */
  readonly betCents: number | null;
  readonly canTakeMarker: boolean;
};

/** What a key does now, as its button would, or nothing when its button couldn't. */
export function keyAction(key: string, context: KeyContext): KeyAction | null {
  if (key === MARKER_KEY) {
    return context.canTakeMarker ? { kind: "takeMarker" } : null;
  }
  if (key === LEAVE_KEY) {
    return context.actions.includes("leave") ? { kind: "leave" } : null;
  }
  if (key === BET_KEY) {
    return context.betCents === null
      ? null
      : {
          kind: "send",
          action: { type: "bet", amountCents: context.betCents },
        };
  }
  const action = shortcutAction(key, context.actions);
  return action === null ? null : { kind: "send", action };
}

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
