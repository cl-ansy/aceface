import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { MAX_USERNAME_LENGTH, MIN_USERNAME_LENGTH } from "../../apiContract.ts";
import { withClient } from "../postgres.ts";
import { interceptQuery } from "../testing/queries.ts";
import {
  createGuest,
  ORIGIN,
  saveGuest,
  stubTurnstile,
  updateUser,
} from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";

let player: Guest;

beforeEach(async () => {
  stubTurnstile(true);
  player = await createSaved();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function createSaved(): Promise<Guest> {
  const guest = await createGuest();
  await saveGuest(guest, `${guest.id.toLowerCase()}@example.com`);
  return guest;
}

type Me = { readonly name: string; readonly canPickName: boolean };

/** What `/api/me` gives, with the cookie from before any pick. */
async function me({ cookie }: Guest): Promise<Me> {
  const response = await exports.default.fetch(`${ORIGIN}/api/me`, {
    headers: { cookie },
  });
  const { user } = await response.json<{ user: Me }>();
  return user;
}

async function myName(guest: Guest): Promise<string> {
  return (await me(guest)).name;
}

async function refusal(response: Response) {
  const { code } = await response.json<{ code?: string }>();
  return { status: response.status, code };
}

describe("a username", () => {
  test("is the player's name at once", async () => {
    await updateUser(player, { username: "  Night   Owl " });

    expect(await myName(player)).toBe("night owl");
  });

  test("can't be picked twice", async () => {
    await updateUser(player, { username: "first pick" });

    const response = await updateUser(player, { username: "second pick" });

    expect(await refusal(response)).toEqual({
      status: 403,
      code: "NAME_ALREADY_PICKED",
    });
  });

  test("claimed by another player at the same instant is logged without the name", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const other = await createSaved();
    interceptQuery(/^update "user"/i, async (claim) => {
      await updateUser(other, { username: "same instant" });
      return claim();
    });

    const response = await updateUser(player, { username: "same instant" });

    expect(response.status).toBe(500);
    // With everything on the error, as Workers Logs shows it.
    const logged = log.mock.calls
      .flat()
      .map((part) =>
        part instanceof Error
          ? JSON.stringify([part.message, Object.entries(part)])
          : String(part),
      )
      .join();
    expect(logged).toContain("user_username_key");
    expect(logged).not.toContain("same instant");
  });

  test("is still the first one after a second pick", async () => {
    await updateUser(player, { username: "kept pick" });

    await updateUser(player, { username: "late pick" });

    expect(await myName(player)).toBe("kept pick");
  });

  test.each([
    ["not allowed", "crap", "after refused"],
    ["taken", "Early Bird", "after taken"],
  ])("can be picked after one that's %s", async (_, refused, next) => {
    await updateUser(await createSaved(), { username: "Early Bird" });
    await updateUser(player, { username: refused });

    const response = await updateUser(player, { username: next });

    expect(response.status).toBe(200);
  });

  test("is refused when another player has it in another case", async () => {
    await updateUser(await createSaved(), { username: "High Roller" });

    const response = await updateUser(player, { username: "HIGH ROLLER" });

    expect(await refusal(response)).toEqual({
      status: 400,
      code: "USERNAME_IS_ALREADY_TAKEN",
    });
  });

  test.each([
    ["short", MIN_USERNAME_LENGTH],
    ["long", MAX_USERNAME_LENGTH],
  ])("can be as %s as %i characters", async (_, length) => {
    const response = await updateUser(player, { username: "n".repeat(length) });

    expect(response.status).toBe(200);
  });

  test.each(["Badminton", "Dealership"])(
    "can be %j, which only has a staff word inside it",
    async (username) => {
      const response = await updateUser(player, { username });

      expect(response.status).toBe(200);
    },
  );

  test.each([
    ["USERNAME_TOO_SHORT", ""],
    ["USERNAME_TOO_SHORT", ` ${"n".repeat(MIN_USERNAME_LENGTH - 1)} `],
    ["USERNAME_TOO_LONG", "n".repeat(MAX_USERNAME_LENGTH + 1)],
    ["INVALID_USERNAME", "night_owl"],
    ["INVALID_USERNAME", "Total Crap"],
    ["INVALID_USERNAME", "c-r-a-p"],
    ["INVALID_USERNAME", "---"],
    ["INVALID_USERNAME", "!!!"],
    ["INVALID_USERNAME", "- - -"],
    ["INVALID_USERNAME", "Guest 1234"],
    ["INVALID_USERNAME", "guest12"],
    ["INVALID_USERNAME", "GUEST - 48 21!"],
    ["INVALID_USERNAME", "Guest 482O"],
    ["INVALID_USERNAME", "Guests 4821"],
    ["INVALID_USERNAME", "A Guest 4821"],
    ["INVALID_USERNAME", "Anonymous"],
    ["INVALID_USERNAME", "Gambaly Support"],
    ["INVALID_USERNAME", "Gam-baly"],
    ["INVALID_USERNAME", "Admin1"],
    ["INVALID_USERNAME", "The Dealer"],
    ["INVALID_USERNAME", "Support 24"],
    ["INVALID_USERNAME", "Moderator"],
    ["INVALID_USERNAME", "A-D-M-I-N"],
  ])("is refused as %s when it's %j", async (code, username) => {
    const response = await updateUser(player, { username });

    expect(await refusal(response)).toEqual({ status: 400, code });
  });

  test("isn't for guests", async () => {
    const response = await updateUser(await createGuest(), {
      username: "sneaky",
    });

    expect(await refusal(response)).toEqual({ status: 403, code: "NOT_SAVED" });
  });

  test("needs a session that hasn't ended", async () => {
    await withClient((client) =>
      client.query(`DELETE FROM "session" WHERE "userId" = $1`, [player.id]),
    );

    const response = await updateUser(player, { username: "signed out" });

    expect(await refusal(response)).toEqual({
      status: 401,
      code: "UNAUTHORIZED",
    });
  });
});

describe("canPickName", () => {
  test("is true for a saved player with no username", async () => {
    expect((await me(player)).canPickName).toBe(true);
  });

  test("is false for a guest", async () => {
    expect((await me(await createGuest())).canPickName).toBe(false);
  });

  test("is false once they've picked", async () => {
    await updateUser(player, { username: "only pick" });

    expect((await me(player)).canPickName).toBe(false);
  });
});

test.each([
  { name: "Ada" },
  { image: "https://example.com/ada.png" },
  { username: "ada", name: "Ada" },
  { username: "ada", isAnonymous: true },
  { username: null },
  {},
])("an update of %j is refused", async (body) => {
  const response = await updateUser(player, body);

  expect(await refusal(response)).toEqual({
    status: 400,
    code: "INVALID_BODY",
  });
});
