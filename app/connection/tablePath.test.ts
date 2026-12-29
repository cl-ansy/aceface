import { describe, expect, it } from "vitest";

import {
  isSamePlace,
  MAIN_TABLE,
  placeAt,
  placePath,
  ROULETTE_TABLE,
} from "@/connection/tablePath";

import { gameAt } from "../../apiContract.ts";

const LOBBY = "K7M2QX";

describe("placeAt", () => {
  it.each(["/", "/t", "/t/", "/l", "/l/", "/t/ABC234/socket", "/x/ABC234"])(
    "is any lobby at %s",
    (pathname) => {
      expect(placeAt(pathname)).toEqual({ lobby: null, table: null });
    },
  );

  it.each(["/l/K7M2QX", "/l/k7m2qx", "/l/K7M2QX/"])(
    "is the lobby at %s",
    (pathname) => {
      expect(placeAt(pathname)).toEqual({ lobby: LOBBY, table: null });
    },
  );

  it.each([
    ["/l/K7M2QX/blackjack", "K7M2QX-blackjack-1"],
    ["/l/k7m2qx/ROULETTE", "K7M2QX-roulette-1"],
    ["/l/K7M2QX/roulette-2", "K7M2QX-roulette-2"],
  ])("is the lobby's table at %s", (pathname, table) => {
    expect(placeAt(pathname)).toEqual({ lobby: LOBBY, table });
  });

  it.each(["/t/ABC234", "/t/abc234", "/t/aBc234/"])(
    "reads the code in %s",
    (pathname) => {
      expect(placeAt(pathname)).toEqual({ lobby: null, table: "ABC234" });
    },
  );

  it.each([
    ["/t/ABC234.", "ABC234."],
    ["/t/ABC%20234", "ABC%20234"],
    ["/t/%E0%A4%A", "%E0%A4%A"],
  ])("leaves %s for the server to refuse", (pathname, code) => {
    expect(placeAt(pathname).table).toBe(code);
  });

  it.each(["/t/roulette", "/t/ROULETTE", "/t/roulette/"])(
    "is the old roulette table at %s",
    (pathname) => {
      expect(placeAt(pathname).table).toBe(ROULETTE_TABLE);
    },
  );

  it.each(["/t/blackjack", "/t/BLACKJACK", "/t/blackjack/"])(
    "is main at %s",
    (pathname) => {
      expect(placeAt(pathname).table).toBe(MAIN_TABLE);
    },
  );

  it("leaves main's stored name for the server to refuse", () => {
    expect(placeAt("/t/main").table).toBe("MAIN");
  });
});

describe("the game a table's page plays", () => {
  it.each([
    ["/t/blackjack", "blackjack"],
    ["/t/abc234", "blackjack"],
    ["/t/roulette", "roulette"],
    ["/t/rabc234", "roulette"],
    ["/t/RABC23", "blackjack"],
    ["/l/k7m2qx/roulette-2", "roulette"],
  ])("at %s is %s", (pathname, game) => {
    expect(gameAt(placeAt(pathname).table ?? "")).toBe(game);
  });
});

describe("placePath", () => {
  it.each([
    "/",
    "/l/K7M2QX",
    "/l/K7M2QX/blackjack",
    "/l/K7M2QX/roulette-2",
    "/t/blackjack",
    "/t/roulette",
    "/t/ABC234",
    "/t/RABC234",
  ])("writes %s as it was read", (pathname) => {
    expect(placePath(placeAt(pathname))).toBe(pathname);
  });
});

describe("isSamePlace", () => {
  it("tells a lobby from its table", () => {
    expect(
      isSamePlace(placeAt("/l/K7M2QX"), placeAt("/l/K7M2QX/blackjack")),
    ).toBe(false);
  });

  it("goes by neither case nor a last slash", () => {
    expect(isSamePlace(placeAt("/l/K7M2QX"), placeAt("/l/k7m2qx/"))).toBe(true);
  });
});
