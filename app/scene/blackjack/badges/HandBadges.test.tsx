import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  createTable,
  createTableRules,
  viewFor,
} from "@aceface/engine/blackjack";
import type {
  HandResult,
  RoundSummary,
  SeatNumber,
} from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { HandBadges } from "@/scene/blackjack/badges/HandBadges";
import {
  displayedViewAtom,
  seatNamesAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

vi.hoisted(() => vi.resetModules());
// The tunnel renders nothing on the server, and there's no canvas to read a
// camera from.
vi.mock("@/scene/ui", () => ({
  ui: { In: ({ children }: { children: ReactNode }) => children },
}));
vi.mock("@react-three/fiber", () => ({
  useFrame: () => undefined,
  useThree: () => undefined,
}));

afterAll(() => vi.resetModules());

const SEAT = 3;
const STACKED = "flex-col";

type SummaryHand = RoundSummary["hands"][number];

const SIXTEEN: SummaryHand = {
  seat: SEAT,
  hand: 0,
  cards: ["S8", "C8"],
  betCents: 1000,
  doubled: false,
  natural: false,
  result: "lose",
  netCents: -1000,
};

/** Each player badge over the last round's hands: its words, and whether they're stacked. */
function badges(
  hands: ReadonlyArray<SummaryHand>,
): ReadonlyArray<{ words: string; isStacked: boolean }> {
  const store = createStore();
  store.set(displayedViewAtom, {
    ...viewFor(createTable(createTableRules()), []),
    lastRound: {
      dealer: ["HT", "D8"],
      hands,
      insurance: [],
      departedSeats: [],
    },
  });
  const markup = renderToStaticMarkup(
    <Provider store={store}>
      <HandBadges />
    </Provider>,
  );
  return [
    ...markup.matchAll(
      /<div class="([^"]*text-total-other[^"]*)">(.*?)<\/div>/gs,
    ),
  ].map(([, classes = "", content = ""]) => ({
    words: content
      .replaceAll(/<[^>]*>/g, " ")
      .replaceAll(/\s+/g, " ")
      .trim(),
    isStacked: classes.split(/\s+/).includes(STACKED),
  }));
}

const words = (hand: SummaryHand) => badges([hand]).map((badge) => badge.words);

describe("HandBadges once a hand settles", () => {
  it("puts the result before the total", () => {
    expect(words(SIXTEEN)).toEqual(["Lose 16"]);
  });

  it.each<[HandResult, Partial<SummaryHand>, string]>([
    ["bust", { cards: ["S8", "C8", "HT"] }, "Bust"],
    ["blackjack", { cards: ["SA", "CK"], natural: true }, "Blackjack"],
    ["evenMoney", { cards: ["SA", "CK"], natural: true }, "Even money"],
  ])("leaves the total out of %s", (result, hand, expected) => {
    expect(words({ ...SIXTEEN, ...hand, result })).toEqual([expected]);
  });

  it("keeps a lone hand's result and total side by side", () => {
    expect(badges([SIXTEEN]).map(({ isStacked }) => isStacked)).toEqual([
      false,
    ]);
  });

  it("stacks them on hands from a split, which lie too close", () => {
    expect(badges([SIXTEEN, { ...SIXTEEN, hand: 1 }])).toEqual([
      { words: "Lose 16", isStacked: true },
      { words: "Lose 16", isStacked: true },
    ]);
  });

  it("stacks nothing on a split hand whose result says it all", () => {
    const busted: SummaryHand = {
      ...SIXTEEN,
      hand: 1,
      cards: ["S8", "C8", "HT"],
      result: "bust",
    };

    expect(badges([SIXTEEN, busted])[1]).toEqual({
      words: "Bust",
      isStacked: false,
    });
  });
});

describe("HandBadges' name plates", () => {
  const NAMES = new Map([[SEAT, "ada lovelace"]]);

  /** The words on the table with these seats taken and no round. */
  function wordsWith(
    taken: ReadonlyArray<SeatNumber>,
    yours: ReadonlyArray<SeatNumber> = [],
  ): string {
    const store = createStore();
    const view = viewFor(seatedTable(taken), yours);
    store.set(tableViewAtom, view);
    store.set(displayedViewAtom, view);
    store.set(seatNamesAtom, NAMES);
    return renderToStaticMarkup(
      <Provider store={store}>
        <HandBadges />
      </Provider>,
    ).replaceAll(/<[^>]*>/g, "");
  }

  it("say whose seat it is, without a hand in a round", () => {
    expect(wordsWith([SEAT])).toBe("Seat 3 ada lovelace");
  });

  it("say which one is yours", () => {
    expect(wordsWith([SEAT], [SEAT])).toBe("Your seat ada lovelace");
  });

  it("wait for a seat to be taken on screen", () => {
    expect(wordsWith([])).toBe("");
  });

  it("leave out a seat with no name yet", () => {
    expect(wordsWith([SEAT, 5])).toBe("Seat 3 ada lovelace");
  });
});
