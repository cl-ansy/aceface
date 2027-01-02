import { describe, expect, test } from "vitest";

import { freeSeats, tablesOf, tableViews } from "./lobbyView.ts";
import type { TableTelling, Tellings } from "./lobbyView.ts";

const LOBBY = "K7M2QX";
const BLACKJACK = "K7M2QX-blackjack-1";
const ROULETTE = "K7M2QX-roulette-1";
const SECOND_ROULETTE = "K7M2QX-roulette-2";
const SEATS = 5;
const PLAYER = "player-id";

const NAMES = new Map([[PLAYER, "night owl"]]);
const SEATED: TableTelling = {
  phase: "betting",
  taken: [{ seat: 3, userId: PLAYER, betCents: 500 }],
};
const VACATED: TableTelling = { phase: "waiting", taken: [] };
const CLOSING: TableTelling = { ...SEATED, closing: "closing" };
const CLOSED: TableTelling = { ...VACATED, closing: "closed" };

function factsAt() {
  return { minBetCents: 100, seatCount: SEATS };
}

function viewsOf(listed: ReadonlyArray<string>, tellings: Tellings) {
  return tableViews(listed, tellings, NAMES, factsAt);
}

describe("a lobby's tables", () => {
  test("are numbered within their game", () => {
    expect(tablesOf(LOBBY, ["roulette", "blackjack", "roulette"])).toEqual([
      ROULETTE,
      BLACKJACK,
      SECOND_ROULETTE,
    ]);
  });

  test("have no phase before anyone has been there", () => {
    expect(viewsOf([ROULETTE], new Map())).toEqual([
      {
        name: ROULETTE,
        game: "roulette",
        minBetCents: 100,
        seats: SEATS,
        phase: null,
        isClosing: false,
        taken: [],
      },
    ]);
  });

  test("show who's seated by name", () => {
    const [table] = viewsOf([ROULETTE], new Map([[ROULETTE, SEATED]]));

    expect(table?.taken).toEqual([
      { seat: 3, name: "night owl", betCents: 500 },
    ]);
  });

  test("leave out a player whose name isn't known yet", () => {
    const stranger = {
      ...SEATED,
      taken: [{ seat: 1, userId: "stranger", betCents: 0 }],
    };

    const [table] = viewsOf([ROULETTE], new Map([[ROULETTE, stranger]]));

    expect(table?.taken).toEqual([]);
  });

  test("include one added since the lobby opened", () => {
    const views = viewsOf(
      [ROULETTE, SECOND_ROULETTE],
      new Map([[ROULETTE, SEATED]]),
    );

    expect(views.map(({ name }) => name)).toEqual([ROULETTE, SECOND_ROULETTE]);
  });

  test("keep one that's taken out, as closing, while someone is seated", () => {
    const views = viewsOf([BLACKJACK], new Map([[ROULETTE, SEATED]]));

    expect(views.map(({ name, isClosing }) => ({ name, isClosing }))).toEqual([
      { name: BLACKJACK, isClosing: false },
      { name: ROULETTE, isClosing: true },
    ]);
  });

  test("drop one that's taken out once nobody is seated", () => {
    const views = viewsOf([BLACKJACK], new Map([[ROULETTE, VACATED]]));

    expect(views.map(({ name }) => name)).toEqual([BLACKJACK]);
  });

  test("show one that's closed by hand as closing", () => {
    const [table] = viewsOf([ROULETTE], new Map([[ROULETTE, CLOSING]]));

    expect(table?.isClosing).toBe(true);
  });

  test("leave out one that has closed", () => {
    const views = viewsOf([BLACKJACK, ROULETTE], new Map([[ROULETTE, CLOSED]]));

    expect(views.map(({ name }) => name)).toEqual([BLACKJACK]);
  });
});

describe("the free seats", () => {
  test("are every seat but the taken ones", () => {
    expect(
      freeSeats([BLACKJACK, ROULETTE], new Map([[ROULETTE, SEATED]]), factsAt),
    ).toBe(2 * SEATS - 1);
  });

  test("leave out a table that's taken out", () => {
    expect(freeSeats([BLACKJACK], new Map([[ROULETTE, SEATED]]), factsAt)).toBe(
      SEATS,
    );
  });

  test.each([CLOSING, CLOSED])(
    "leave out a table that's $closing",
    (telling) => {
      expect(
        freeSeats(
          [BLACKJACK, ROULETTE],
          new Map([[ROULETTE, telling]]),
          factsAt,
        ),
      ).toBe(SEATS);
    },
  );
});
