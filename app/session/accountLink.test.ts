import { describe, expect, it, vi } from "vitest";

import { restoreAccountLink, takeAccountLink } from "@/session/accountLink";
import type { AccountLink } from "@/session/accountLink";

/** What the router keeps with the address. */
const ENTRY_STATE = { __TSR_index: 2 };

function open(hash: string) {
  const replaceState = vi.fn<History["replaceState"]>();
  const link = takeAccountLink({
    location: { hash, pathname: "/", search: "?x=1" },
    history: { replaceState, state: ENTRY_STATE },
  });
  return { link, replaceState };
}

describe("a link from an email", () => {
  it.each(["save", "reset"])("can %s", (purpose) => {
    const { link } = open(
      `#${purpose}=a-b_c&email=ada%2Bbob%40example.com&player=p1`,
    );

    expect(link).toEqual({
      purpose,
      token: "a-b_c",
      email: "ada+bob@example.com",
      playerId: "p1",
    });
  });

  it("leaves the address bar without its token", () => {
    expect(open("#reset=abc").replaceState).toHaveBeenCalledWith(
      ENTRY_STATE,
      "",
      "/?x=1",
    );
  });
});

describe("a link put back in the address", () => {
  const LINK: AccountLink = {
    purpose: "reset",
    token: "a-b_c",
    email: "ada+bob&co@example.com",
    playerId: "p1",
  };

  function restored() {
    const replaceState = vi.fn<History["replaceState"]>();
    restoreAccountLink(LINK, {
      location: { hash: "", pathname: "/t/abc", search: "?x=1" },
      history: { replaceState, state: ENTRY_STATE },
    });
    const [state, , address] = replaceState.mock.lastCall ?? [];
    return { state, address: new URL(String(address), "https://gambaly.com") };
  }

  it("reads back the same", () => {
    expect(open(restored().address.hash).link).toEqual(LINK);
  });

  it("keeps the page's own address", () => {
    const { pathname, search } = restored().address;

    expect(`${pathname}${search}`).toBe("/t/abc?x=1");
  });

  it("keeps the entry's place in the tab's history", () => {
    expect(restored().state).toBe(ENTRY_STATE);
  });
});

it.each(["", "#", "#seat-3"])("%j isn't a link from an email", (hash) => {
  const { link, replaceState } = open(hash);

  expect({ link, changes: replaceState.mock.calls }).toEqual({
    link: null,
    changes: [],
  });
});
