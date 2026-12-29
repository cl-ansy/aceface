import { describe, expect, test } from "vitest";

import {
  isLobbyNameAllowed,
  isUsernameAllowed,
  normalizeUsername,
} from "./playerNames.ts";

function isAllowed(typed: string): boolean {
  return isUsernameAllowed(normalizeUsername(typed));
}

describe("a username is allowed", () => {
  test.each(["Night Owl", "Badminton", "Dealership"])(
    "when it's %j",
    (typed) => {
      expect(isAllowed(typed)).toBe(true);
    },
  );
});

describe("a username is refused", () => {
  test.each(["night_owl", "Total Crap", "c-r-a-p"])(
    "for what strangers can't be shown in %j",
    (typed) => {
      expect(isAllowed(typed)).toBe(false);
    },
  );

  test.each(["---", "!!!", "- - -"])("for naming no one in %j", (typed) => {
    expect(isAllowed(typed)).toBe(false);
  });

  test.each([
    "Guest 1234",
    "guest12",
    "GUEST - 48 21!",
    "Guest 482O",
    "Guests 4821",
    "A Guest 4821",
    "Anonymous",
  ])("for passing for a guest with %j", (typed) => {
    expect(isAllowed(typed)).toBe(false);
  });

  test.each([
    "Gambaly Support",
    "Gam-baly",
    "Admin1",
    "The Dealer",
    "Support 24",
    "Moderator",
    "A-D-M-I-N",
  ])("for passing for staff with %j", (typed) => {
    expect(isAllowed(typed)).toBe(false);
  });
});

describe("a lobby's name", () => {
  test.each(["Night Owls", "Dealer's Choice", "Guest House"])(
    "can be %j",
    (name) => {
      expect(isLobbyNameAllowed(name)).toBe(true);
    },
  );

  test.each([
    "Gambaly Official",
    "The GAMBALY Room",
    "Gam-baly",
    "g a m b a l y",
  ])("can't pass for one of ours with %j", (name) => {
    expect(isLobbyNameAllowed(name)).toBe(false);
  });

  test("can't be one a table's name can't", () => {
    expect(isLobbyNameAllowed("Total Crap")).toBe(false);
  });
});
