import { describe, expect, it, vi } from "vitest";

import { takeAccountLink } from "@/session/accountLink";

function open(hash: string) {
  const replaceState = vi.fn<History["replaceState"]>();
  const link = takeAccountLink({
    location: { hash, pathname: "/", search: "?x=1" },
    history: { replaceState },
  });
  return { link, replaceState };
}

describe("a link from an email", () => {
  it("can confirm an email", () => {
    expect(open("#confirm=a.b-c_d").link).toEqual({
      kind: "confirm",
      token: "a.b-c_d",
    });
  });

  it("can reset a password", () => {
    expect(open("#reset=abc&email=ada%2Bbob%40example.com").link).toEqual({
      kind: "reset",
      token: "abc",
      email: "ada+bob@example.com",
    });
  });

  it("leaves the address bar without its token", () => {
    expect(open("#reset=abc").replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/?x=1",
    );
  });
});

it.each(["", "#", "#seat-3"])("%j isn't a link from an email", (hash) => {
  const { link, replaceState } = open(hash);

  expect({ link, changes: replaceState.mock.calls }).toEqual({
    link: null,
    changes: [],
  });
});
