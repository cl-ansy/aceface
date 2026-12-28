import { describe, expect, test } from "vitest";

import {
  gameAt,
  lobbyPath,
  lobbyPlaceAt,
  lobbySocketPath,
  lobbyTableName,
  parseLobbyTable,
} from "./apiContract.ts";

const LOBBY = "K7M2QX";
const FIRST_ROULETTE = "K7M2QX-roulette-1";
const SECOND_ROULETTE = "K7M2QX-roulette-2";

describe("a lobby table's name", () => {
  test("holds its lobby, its game and its number", () => {
    expect(lobbyTableName({ lobby: LOBBY, game: "roulette", number: 2 })).toBe(
      SECOND_ROULETTE,
    );
  });

  test.each([SECOND_ROULETTE, "k7m2qx-ROULETTE-2"])("is read in %s", (name) => {
    expect(parseLobbyTable(name)).toEqual({
      lobby: LOBBY,
      game: "roulette",
      number: 2,
    });
  });

  test.each([
    "main",
    "roulette",
    LOBBY,
    "RK7M2QX",
    "K7M2QX-roulette",
    "K7M2QX-roulette-0",
    "K7M2QX-roulette-10",
    "K7M2QX-poker-1",
    "-roulette-1",
  ])("isn't %s", (name) => {
    expect(parseLobbyTable(name)).toBeNull();
  });

  test("gives a page the game, even in a lobby no code can have", () => {
    expect(gameAt("NOWHERE-roulette-1")).toBe("roulette");
  });
});

describe("the page at", () => {
  test.each(["/l/K7M2QX", "/l/k7m2qx", "/l/K7M2QX/"])("%s", (pathname) => {
    expect(lobbyPlaceAt(pathname)).toEqual({ lobby: LOBBY, table: null });
  });

  test.each([
    ["/l/K7M2QX/roulette", FIRST_ROULETTE],
    ["/l/k7m2qx/ROULETTE/", FIRST_ROULETTE],
    ["/l/K7M2QX/roulette-2", SECOND_ROULETTE],
    ["/l/K7M2QX/blackjack", "K7M2QX-blackjack-1"],
  ])("%s is %s", (pathname, table) => {
    expect(lobbyPlaceAt(pathname)).toEqual({ lobby: LOBBY, table });
  });

  test.each([
    ["/l/K7M2QX.", "K7M2QX."],
    ["/l/%E0%A4%A", "%E0%A4%A"],
  ])("%s has a code for the server to refuse", (pathname, lobby) => {
    expect(lobbyPlaceAt(pathname)).toEqual({ lobby, table: null });
  });

  test.each([
    "/",
    "/l",
    "/l/",
    "/t/K7M2QX",
    "/l/K7M2QX/poker",
    "/l/K7M2QX/roulette-10",
    "/l/K7M2QX/roulette/socket",
  ])("%s is no lobby's", (pathname) => {
    expect(lobbyPlaceAt(pathname)).toBeNull();
  });
});

describe("the address of", () => {
  test.each([
    [LOBBY, "/l/K7M2QX"],
    [FIRST_ROULETTE, "/l/K7M2QX/roulette"],
    [SECOND_ROULETTE, "/l/K7M2QX/roulette-2"],
  ])("%s is %s", (name, pathname) => {
    expect(lobbyPath(name)).toBe(pathname);
  });

  test("a socket names the lobby that was asked for", () => {
    expect(lobbySocketPath(LOBBY)).toBe("/lobby/K7M2QX/socket");
  });

  test("a socket for any lobby names none", () => {
    expect(lobbySocketPath(null)).toBe("/lobby/socket");
  });
});
