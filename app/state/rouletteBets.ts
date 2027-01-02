import { atom } from "jotai";
import type { Getter, Setter } from "jotai";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import type { Bets, Spot, TableRules } from "@aceface/engine/roulette";

import { soundPlayer } from "@/audio/soundPlayer";
import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";
import { rejectionText } from "@/scene/common/hud/rejectionText";
import { SOUND_GAP_MS } from "@/scene/common/timeline/soundCues";
import { spokenChip, spokenStake } from "@/scene/roulette/announce";
import { isTableShownAtom } from "@/state/lobbyScene";
import {
  areBetsLockedAtom,
  displayedRouletteViewAtom,
  latestRouletteViewAtom,
  seatStakeCents,
  stakeCents,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import { canSendAtom, sentMessageAtom } from "@/state/sending";
import { announcementAtom, connectionStatusAtom } from "@/state/table";
import { balanceCentsAtom } from "@/state/wallet";

const NO_BETS: Bets = {};
const FIRST_CHIP: ChipDenomination = 10;
const YOUR_CHIPS_GAIN = 1;

/** The layout you want while the table hasn't shown it yet, or null. */
export const draftBetsAtom = atom<Bets | null>(null);

/** The layouts Undo goes back through, the latest last. */
export const betHistoryAtom = atom<ReadonlyArray<Bets>>([]);

/** Whether you've pressed Spin and the table hasn't been told yet. It hears your whole layout first. */
export const wantsSpinAtom = atom(false);

/** Whether you've pressed Leave and the table hasn't been told yet. */
export const wantsLeaveAtom = atom(false);

/** Whether bets locked before the table was sent your last chips. */
export const isDraftLateAtom = atom(false);

/** The spot under your finger or your mouse. */
export const pointerSpotAtom = atom<Spot | null>(null);

/** The spot the keyboard is on. */
export const focusedSpotAtom = atom<Spot | null>(null);

/** The spot you're aiming at. A pointer goes first, and the keyboard's spot is still there once it leaves. */
export const aimedSpotAtom = atom(
  (get) => get(pointerSpotAtom) ?? get(focusedSpotAtom),
);

/** Whether the spot you're aiming at is the keyboard's. */
export const isKeyboardAimingAtom = atom(
  (get) => get(pointerSpotAtom) === null && get(focusedSpotAtom) !== null,
);

const askedChipAtom = atom<ChipDenomination>(FIRST_CHIP);

export function isSameBets(a: Bets, b: Bets): boolean {
  const spots = Object.keys(a);
  return (
    spots.length === Object.keys(b).length &&
    spots.every((spotId) => a[spotId] === b[spotId])
  );
}

/** The chips worth a bet of their own at this table, smallest first. */
export function chipValues({
  minBetCents,
  maxBetCents,
}: TableRules): ReadonlyArray<ChipDenomination> {
  return CHIP_DENOMINATIONS.filter((credits) => {
    const cents = credits * CENTS_PER_CREDIT;
    return (
      cents >= minBetCents && (maxBetCents === null || cents <= maxBetCents)
    );
  }).toReversed();
}

/** The chip a tap puts down: the one you picked, or the nearest to it this table takes. */
export const pickedChipAtom = atom(
  (get): ChipDenomination => {
    const asked = get(askedChipAtom);
    const rules = get(displayedRouletteViewAtom)?.rules;
    const [nearest = asked] =
      rules === undefined
        ? []
        : chipValues(rules).toSorted(
            (a, b) => Math.abs(a - asked) - Math.abs(b - asked),
          );
    return nearest;
  },
  (_get, set, credits: ChipDenomination) => set(askedChipAtom, credits),
);

/** What the table last said you have down. */
export const tableBetsAtom = atom((get): Bets => {
  const seat = get(yourSeatAtom);
  const view = get(latestRouletteViewAtom);
  return (seat !== null && view?.seats[seat]?.bets) || NO_BETS;
});

/** What the scene has shown of your bets at the table. */
export const displayedBetsAtom = atom((get): Bets => {
  const seat = get(yourSeatAtom);
  const view = get(displayedRouletteViewAtom);
  return (seat !== null && view?.seats[seat]?.bets) || NO_BETS;
});

/** Your chips as they stand on the felt, with what the table hasn't answered yet. */
export const layoutBetsAtom = atom(
  (get) => get(draftBetsAtom) ?? get(displayedBetsAtom),
);

/** Whether the table still has to be sent your layout. */
export const isLayoutUnsentAtom = atom((get) => {
  const draft = get(draftBetsAtom);
  return draft !== null && !isSameBets(draft, get(tableBetsAtom));
});

/** Whether a chip can go down: you have a seat, the link is up, the table is drawn and no spin is on its way or on screen. */
export const isBettingOpenAtom = atom(
  (get) =>
    get(connectionStatusAtom) === "online" &&
    get(yourSeatAtom) !== null &&
    get(displayedRouletteViewAtom) !== null &&
    get(isTableShownAtom) &&
    !get(areBetsLockedAtom),
);

/** What you have left to bet with, from what the scene shows. */
export const creditsLeftAtom = atom((get) => {
  const seat = get(yourSeatAtom);
  const downCents =
    seat === null ? 0 : seatStakeCents(get(displayedRouletteViewAtom), seat);
  return (
    (get(balanceCentsAtom) ?? 0) + downCents - stakeCents(get(layoutBetsAtom))
  );
});

export type PlacementRefusal = "betOutOfRange" | "insufficientBalance";

/** Why the picked chip can't go on a spot, or null when it can. */
function placementRefusal(
  get: Getter,
  spotId: string,
): PlacementRefusal | null {
  const chipCents = get(pickedChipAtom) * CENTS_PER_CREDIT;
  const maxBetCents = get(displayedRouletteViewAtom)?.rules.maxBetCents ?? null;
  const amountCents = (get(layoutBetsAtom)[spotId] ?? 0) + chipCents;
  if (maxBetCents !== null && amountCents > maxBetCents) {
    return "betOutOfRange";
  }
  return chipCents > get(creditsLeftAtom) ? "insufficientBalance" : null;
}

/** Why the picked chip can't go on the spot you're aiming at, or null. */
export const aimRefusalAtom = atom((get) => {
  const spot = get(aimedSpotAtom);
  return spot === null ? null : placementRefusal(get, spot.id);
});

/** The spot whose numbers are lit: the one you're aiming at, while a chip can go there. */
export const litSpotAtom = atom((get) =>
  get(isBettingOpenAtom) && get(aimRefusalAtom) === null
    ? get(aimedSpotAtom)
    : null,
);

/** Has a screen reader say this. */
function say(get: Getter, set: Setter, text: string): void {
  set(announcementAtom, { id: (get(announcementAtom)?.id ?? 0) + 1, text });
}

/** The last chip heard, or what covers one, so those close together make one sound. */
export const lastChipSoundAtom = atom<{
  readonly at: number;
  readonly gain: number;
} | null>(null);

/** Sounds a chip, unless one at least as loud has only just sounded. */
export const soundChipAtom = atom(null, (get, set, gain: number) => {
  const last = get(lastChipSoundAtom);
  const at = performance.now();
  if (last !== null && at - last.at < SOUND_GAP_MS && gain <= last.gain) {
    return;
  }
  set(lastChipSoundAtom, { at, gain });
  soundPlayer.play("chip-land", { gain });
});

/** Puts a new layout on the felt. Any change takes back a Spin the table hasn't heard. */
function putDown(get: Getter, set: Setter, bets: Bets): void {
  set(betHistoryAtom, (history) => [...history, get(layoutBetsAtom)]);
  set(draftBetsAtom, bets);
  set(wantsSpinAtom, false);
  set(soundChipAtom, YOUR_CHIPS_GAIN);
}

/** Adds the picked chip to a spot, unless it can't go there. */
export const placeChipAtom = atom(null, (get, set, spotId: string) => {
  if (!get(isBettingOpenAtom)) {
    return;
  }
  const refusal = placementRefusal(get, spotId);
  if (refusal !== null) {
    say(get, set, rejectionText({ reason: refusal, sent: null }));
    return;
  }
  const down = get(layoutBetsAtom);
  const chipCents = get(pickedChipAtom) * CENTS_PER_CREDIT;
  const bets = { ...down, [spotId]: (down[spotId] ?? 0) + chipCents };
  putDown(get, set, bets);
  say(get, set, spokenChip(bets, spotId));
});

/** Takes the picked chip's worth off a spot, or the whole bet when what's left would be under the table's minimum. */
export const takeChipBackAtom = atom(null, (get, set, spotId: string) => {
  const { [spotId]: downCents = 0, ...others } = get(layoutBetsAtom);
  const rules = get(displayedRouletteViewAtom)?.rules;
  if (!get(isBettingOpenAtom) || rules === undefined || downCents === 0) {
    return;
  }
  const leftCents = downCents - get(pickedChipAtom) * CENTS_PER_CREDIT;
  const bets =
    leftCents > 0 && leftCents >= rules.minBetCents
      ? { ...others, [spotId]: leftCents }
      : others;
  putDown(get, set, bets);
  say(get, set, spokenChip(bets, spotId));
});

export const canUndoAtom = atom(
  (get) => get(isBettingOpenAtom) && get(betHistoryAtom).length > 0,
);

/** Goes back one layout, whether a chip, Clear or Repeat made it. */
export const undoBetAtom = atom(null, (get, set) => {
  const history = get(betHistoryAtom);
  const before = history.at(-1);
  if (!get(canUndoAtom) || before === undefined) {
    return;
  }
  set(betHistoryAtom, history.slice(0, -1));
  set(draftBetsAtom, before);
  set(wantsSpinAtom, false);
  set(soundChipAtom, YOUR_CHIPS_GAIN);
  say(get, set, spokenStake(before));
});

const hasLayoutAtom = atom((get) => stakeCents(get(layoutBetsAtom)) > 0);

export const canClearAtom = atom(
  (get) => get(isBettingOpenAtom) && get(hasLayoutAtom),
);

export const clearBetsAtom = atom(null, (get, set) => {
  if (get(canClearAtom)) {
    putDown(get, set, NO_BETS);
    say(get, set, spokenStake(NO_BETS));
  }
});

const lastBetsAtom = atom(
  (get): Bets =>
    get(latestRouletteViewAtom)?.you?.seats[0]?.lastBets ?? NO_BETS,
);

/** Repeat is all or nothing, on a layout with nothing down. */
export const canRepeatAtom = atom((get) => {
  const lastCents = stakeCents(get(lastBetsAtom));
  return (
    get(isBettingOpenAtom) &&
    !get(hasLayoutAtom) &&
    lastCents > 0 &&
    lastCents <= get(creditsLeftAtom)
  );
});

export const repeatBetsAtom = atom(null, (get, set) => {
  if (get(canRepeatAtom)) {
    const bets = get(lastBetsAtom);
    putDown(get, set, bets);
    say(get, set, spokenStake(bets));
  }
});

/** Whether anyone else has a bet down, so you can skip the spin with none. */
const hasOthersBetsAtom = atom((get) => {
  const yours = get(yourSeatAtom);
  return Object.entries(get(latestRouletteViewAtom)?.seats ?? {}).some(
    ([seat, { bets }]) => Number(seat) !== yours && stakeCents(bets) > 0,
  );
});

/** Whether the table would take `ready` from you now. */
export const canSendReadyAtom = atom(
  (get) =>
    get(canSendAtom) &&
    (get(latestRouletteViewAtom)?.you?.seats[0]?.actions.includes("ready") ??
      false),
);

export const canSpinAtom = atom((get) => {
  if (!get(isBettingOpenAtom) || get(wantsSpinAtom)) {
    return false;
  }
  return get(isLayoutUnsentAtom)
    ? get(hasLayoutAtom) || get(hasOthersBetsAtom)
    : get(canSendReadyAtom);
});

/** Says you're done betting, once the table has every chip you see on the felt. */
export const spinAtom = atom(null, (get, set) => {
  if (get(canSpinAtom)) {
    set(wantsSpinAtom, true);
  }
});

/** Whether you can leave your seat: not once bets lock, when what you have down is in the spin. */
export const canLeaveAtom = atom((get) => {
  const sent = get(sentMessageAtom);
  const isLeaving = sent?.kind === "act" && sent.action.type === "leave";
  return get(isBettingOpenAtom) && !get(wantsLeaveAtom) && !isLeaving;
});

/** Leaves your seat, with what you have down, once the table has answered what you last sent. */
export const leaveAtom = atom(null, (get, set) => {
  if (get(canLeaveAtom)) {
    set(wantsLeaveAtom, true);
  }
});
