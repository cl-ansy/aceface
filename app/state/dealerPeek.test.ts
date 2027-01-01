import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hand, SeatNumber, TableIntent } from "@aceface/engine/blackjack";

import { soundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import { roundTitle } from "@/scene/blackjack/bar/roundTitle";
import {
  announcementAtom,
  balanceCentsAtom,
  canSendAtom,
  countdownAtom,
  isBrokeAtom,
  hasBetOutAtom,
  isWalletKnownAtom,
  leftSeatAtom,
  legalActionsAtom,
  offeredActionsAtom,
  openSeatsAtom,
  roundOpenAtom,
  seatStatsAtom,
  secondsLeftAtom,
  displayedViewAtom,
  timeWarningAtom,
  walletAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { hintAtom, strategyPanelAtom } from "@/state/strategyAtoms";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  fakeClock,
  HALFWAY_MS,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

let sounds: ReadonlyArray<SoundName> = [];
beforeEach(() => {
  sounds = [];
  vi.spyOn(soundPlayer, "play").mockImplementation((name) => {
    sounds = [...sounds, name];
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

// Seat 3 gets 10-9 and seat 5 gets 10-8, against an ace with a 7 or a king
// under it.
const ACE_NO_BLACKJACK: Hand = ["ST", "HT", "HA", "S9", "H8", "C7"];
const ACE_BLACKJACK: Hand = ["ST", "HT", "HA", "S9", "H8", "CK"];
const EITHER_HOLE_CARD = [
  ["a blackjack", ACE_BLACKJACK],
  ["no blackjack", ACE_NO_BLACKJACK],
] as const;
const FRAME_MS = 20;
/** Well into the peek, and well before it lands. */
const MID_PEEK_MS = 200;
const OTHER = 5;

type SharedTable = ReturnType<typeof sharedTable>;

function insurance(seat: SeatNumber, take = false): TableIntent {
  return { type: "insurance", seat, take };
}

/** An ace is up, the deal has landed and insurance is open. */
function insuranceOpen(shoeTop: Hand): SharedTable {
  const table = sharedTable({ seats: [YOU, OTHER], shoeTop });
  table.play(bet(YOU), bet(OTHER));
  for (let ms = 0; ms < LANDED_SOON_MS * 2; ms += FRAME_MS) {
    table.wait(FRAME_MS);
  }
  return table;
}

/** Everyone has turned insurance down, and the dealer has just started to peek. */
function asTheyPeek(shoeTop: Hand): SharedTable {
  const table = insuranceOpen(shoeTop);
  table.play(insurance(YOU));
  table.wait(HALFWAY_MS);
  table.play(insurance(OTHER));
  table.wait(MID_PEEK_MS);
  return table;
}

/** Everything about your seat that the screen shows outside the canvas, and every sound so far. */
function hud({ store }: SharedTable) {
  const view = store.get(displayedViewAtom);
  const you = store.get(youAtom);
  return {
    hasBetOut: store.get(hasBetOutAtom),
    offered: store.get(offeredActionsAtom),
    legal: store.get(legalActionsAtom),
    title: view && you && roundTitle(view, you.seat, store.get(roundOpenAtom)),
    countdown: store.get(countdownAtom),
    secondsLeft: store.get(secondsLeftAtom),
    warning: store.get(timeWarningAtom),
    balanceCents: store.get(balanceCentsAtom),
    wallet: store.get(walletAtom),
    isWalletKnown: store.get(isWalletKnownAtom),
    hint: store.get(hintAtom),
    leftSeat: store.get(leftSeatAtom),
    openSeats: store.get(openSeatsAtom),
    isBroke: store.get(isBrokeAtom),
    canSend: store.get(canSendAtom),
    stats: store.get(seatStatsAtom),
    said: store.get(announcementAtom)?.text,
    sounds,
  };
}

/** The HUD in every frame of a peek, until it lands. Throws if the scene showed no peek. */
function hudThroughPeek(
  shoeTop: Hand,
  play: (table: SharedTable) => void,
): ReadonlyArray<ReturnType<typeof hud>> {
  vi.setSystemTime(0);
  sounds = [];
  const table = insuranceOpen(shoeTop);
  table.store.set(strategyPanelAtom, "open");
  play(table);
  const frames = [];
  while (!hasPeeked(table)) {
    frames.push(hud(table));
    table.wait(FRAME_MS);
  }
  if (frames.length * FRAME_MS < MID_PEEK_MS) {
    throw new Error(`The peek landed after ${frames.length} frames`);
  }
  return frames;
}

function hasPeeked({ store }: SharedTable): boolean {
  const view = store.get(displayedViewAtom);
  return view?.phase !== "insurance" || view.round?.holeCardRevealed !== false;
}

describe("the dealer's peek", () => {
  it.each(EITHER_HOLE_CARD)("keeps your bet out, with %s", (_, shoeTop) => {
    const { store } = asTheyPeek(shoeTop);

    expect(store.get(hasBetOutAtom)).toBe(true);
  });

  it("offers Leave once a blackjack has settled your hand on screen", () => {
    const { store, wait } = asTheyPeek(ACE_BLACKJACK);

    wait(LANDED_MS);

    expect(store.get(legalActionsAtom)).toContain("leave");
  });

  it.each<[string, (table: SharedTable) => void]>([
    [
      "insurance is turned down",
      ({ play }) => play(insurance(YOU), insurance(OTHER)),
    ],
    [
      "you take insurance",
      ({ play }) => play(insurance(OTHER), insurance(YOU, true)),
    ],
    [
      "another seat takes insurance",
      ({ play }) => play(insurance(YOU), insurance(OTHER, true)),
    ],
    ["time runs out", ({ expire }) => expire()],
    [
      "you've left your hand",
      ({ play, report }) => {
        play({ type: "leave", seat: YOU }, insurance(OTHER));
        report(BALANCE_CENTS - BET_CENTS);
      },
    ],
  ])("shows nothing of a blackjack when %s", (_, play) => {
    const without = hudThroughPeek(ACE_NO_BLACKJACK, play);
    const blackjack = hudThroughPeek(ACE_BLACKJACK, play);

    expect(blackjack.slice(0, without.length)).toEqual(without);
  });

  it("sounds your loss to a blackjack only once it has settled on screen", () => {
    const { wait } = asTheyPeek(ACE_BLACKJACK);
    const before = sounds;

    wait(LANDED_MS);

    expect([before, sounds]).toEqual([[], ["result-lose"]]);
  });

  it("gives you what your seat held when you leave during a blackjack's", () => {
    const { store, play, report, wait } = asTheyPeek(ACE_BLACKJACK);
    play({ type: "leave", seat: YOU });
    report(BALANCE_CENTS - BET_CENTS);

    wait(LANDED_MS);

    expect([
      store.get(youAtom),
      store.get(leftSeatAtom),
      store.get(balanceCentsAtom),
    ]).toEqual([null, null, BALANCE_CENTS - BET_CENTS]);
  });
});
