import { describe, expect, it } from "vitest";

import {
  MAIN_TABLE,
  ROULETTE_TABLE,
  tableAt,
  tablePath,
} from "@/connection/tablePath";

import { gameAt } from "../../apiContract.ts";

describe("the game a page plays", () => {
  it.each([
    ["/", "blackjack"],
    ["/t/blackjack", "blackjack"],
    ["/t/abc234", "blackjack"],
    ["/t/roulette", "roulette"],
    ["/t/rabc234", "roulette"],
    ["/t/RABC23", "blackjack"],
  ])("at %s is %s", (pathname, game) => {
    expect(gameAt(tableAt(pathname))).toBe(game);
  });
});

describe("tableAt", () => {
  it.each(["/t/ABC234", "/t/abc234", "/t/aBc234/"])(
    "reads the code in %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe("ABC234");
    },
  );

  it.each([
    ["/t/ABC234.", "ABC234."],
    ["/t/ABC%20234", "ABC%20234"],
    ["/t/%E0%A4%A", "%E0%A4%A"],
  ])("leaves %s for the server to refuse", (pathname, code) => {
    expect(tableAt(pathname)).toBe(code);
  });

  it.each(["/t/roulette", "/t/ROULETTE", "/t/roulette/"])(
    "is the roulette table at %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe(ROULETTE_TABLE);
    },
  );

  it.each(["/t/blackjack", "/t/BLACKJACK", "/t/blackjack/"])(
    "is main at %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe(MAIN_TABLE);
    },
  );

  it("leaves main's stored name for the server to refuse", () => {
    expect(tableAt("/t/main")).toBe("MAIN");
  });

  it.each(["/", "/t", "/t/", "/t/ABC234/socket", "/x/ABC234"])(
    "is main at %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe(MAIN_TABLE);
    },
  );
});

describe("tablePath", () => {
  it.each([MAIN_TABLE, ROULETTE_TABLE, "ABC234", "RABC234"])(
    "leads back to %s",
    (table) => {
      expect(tableAt(tablePath(table))).toBe(table);
    },
  );

  it("calls the main table blackjack", () => {
    expect(tablePath(MAIN_TABLE)).toBe("/t/blackjack");
  });

  it("writes the roulette table's name in lower case", () => {
    expect(tablePath(ROULETTE_TABLE)).toBe("/t/roulette");
  });
});
