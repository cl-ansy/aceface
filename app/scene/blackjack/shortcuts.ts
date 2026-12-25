import type { PlayerAction, LegalAction } from "@aceface/engine/blackjack";

import {
  offerFor,
  PLAY_ACTION_LABELS,
  PLAY_ACTIONS,
} from "@/scene/blackjack/actions/actionSlots";

type TableAction = LegalAction | "bet" | "sit" | "takeMarker" | "showShortcuts";

type ActionKeys =
  string | { readonly take: string; readonly decline: string } | null;

/** Each table action's key, null for one that has none. */
export const TABLE_KEYS = {
  hit: "H",
  stand: "S",
  double: "D",
  split: "P",
  surrender: "R",
  insurance: { take: "I", decline: "N" },
  evenMoney: { take: "I", decline: "N" },
  bet: "B",
  withdrawBet: "W",
  sitOut: "O",
  takeMarker: "M",
  leave: "L",
  // The box is the target, and a key couldn't say which one.
  sit: null,
  showShortcuts: "?",
} as const satisfies Readonly<Record<TableAction, ActionKeys>>;

export type Shortcut = {
  readonly key: string;
  readonly label: string;
};

/** Every key at the table, with what its button says. */
export const SHORTCUTS: ReadonlyArray<Shortcut> = [
  ...PLAY_ACTIONS.map((action) => ({
    key: TABLE_KEYS[action],
    label: PLAY_ACTION_LABELS[action],
  })),
  { key: TABLE_KEYS.insurance.take, label: "Take insurance or even money" },
  {
    key: TABLE_KEYS.insurance.decline,
    label: "Decline insurance or even money",
  },
  { key: TABLE_KEYS.bet, label: "Place the bet" },
  { key: TABLE_KEYS.withdrawBet, label: "Withdraw the bet" },
  { key: TABLE_KEYS.sitOut, label: "Sit out the round" },
  { key: TABLE_KEYS.takeMarker, label: "Take a marker" },
  { key: TABLE_KEYS.leave, label: "Leave your seat" },
  { key: TABLE_KEYS.showShortcuts, label: "Show these shortcuts" },
];

/** What a key does now: its action if that's legal, else nothing. */
export function shortcutAction(
  key: string,
  actions: ReadonlyArray<LegalAction>,
): PlayerAction | null {
  const offer = offerFor(actions);
  if (offer !== null) {
    const { take, decline } = TABLE_KEYS[offer];
    if (key === take || key === decline) {
      return { type: offer, take: key === take };
    }
  }
  for (const action of actions) {
    if (
      action !== "insurance" &&
      action !== "evenMoney" &&
      key === TABLE_KEYS[action]
    ) {
      return { type: action };
    }
  }
  return null;
}

/** What a key does at the table: an action to send, or a marker to take. */
export type KeyAction =
  | { readonly kind: "send"; readonly action: PlayerAction }
  | { readonly kind: "takeMarker" };

/** What the table's buttons could do now, which is all a key can do. */
export type KeyContext = {
  readonly actions: ReadonlyArray<LegalAction>;
  /** What B places, null while there's no bet to place. */
  readonly betCents: number | null;
  readonly canTakeMarker: boolean;
};

/** What a key does now, as its button would, or nothing when its button couldn't. */
export function keyAction(key: string, context: KeyContext): KeyAction | null {
  if (key === TABLE_KEYS.takeMarker) {
    return context.canTakeMarker ? { kind: "takeMarker" } : null;
  }
  if (key === TABLE_KEYS.bet) {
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
