import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { MAIN_TABLE, ROULETTE_TABLE } from "@/connection/tablePath";
import { lobbyTable, lobbyView } from "@/connection/testing/fakeLobby";
import {
  copyOutcomeText,
  gamesText,
  moneyElsewhereText,
  NEW_TABLE_FAILURE_TEXT,
} from "@/scene/common/panels/tableText";
import TableScreens from "@/scene/common/panels/TableScreens";
import {
  currentTableAtom,
  tableSwitchAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import type { TableRequestFailure } from "@/session/tableRequests";
import { lobbyViewAtom, seatTableAtom } from "@/state/lobby";
import { lobbiesAtom, newTableAtom } from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

import type { OpenLobby } from "../../../../apiContract.ts";

const CODE = "ABC234";
const SEAT = 3;
const BET_CENTS = 1000;
const MAKING = /<button([^>]*)>Making…<\/button>/;
const GO = /<button([^>]*)>Go to table<\/button>/;
const JOIN = /<button([^>]*)>Join<\/button>/;
const NIGHT_OWLS: OpenLobby = {
  code: CODE,
  name: "Night Owls",
  games: ["blackjack", "roulette"],
  people: 4,
  freeSeats: 11,
  isFull: false,
};

let store: Store;

beforeEach(() => {
  vi.stubGlobal("location", { origin: "https://gambaly.com" });
  store = createStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function screen(dialog: TableDialog): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <TableScreens dialog={dialog} />
    </Provider>,
  );
}

function placeBet(): void {
  const { state } = applied(seatedTable([SEAT, 5]), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  store.set(tableViewAtom, viewFor(state, [SEAT]));
}

/** The text a screen reader has for the name field besides its label. */
function nameDescription(html: string): string {
  const input = /<input[^>]*name="name"[^>]*>/.exec(html)?.[0] ?? "";
  const ids = /aria-describedby="([^"]*)"/.exec(input)?.[1]?.split(" ") ?? [];
  return ids
    .map((id) => html.split(` id="${id}"`)[1]?.match(/>([^<]*)</)?.[1] ?? "")
    .join(" ");
}

/** The game picked in New table. */
function pickedGame(html: string): string | undefined {
  const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
  const picked = radios.filter((radio) => radio.includes('checked=""'));
  return picked.map((radio) => /value="([^"]*)"/.exec(radio)?.[1]).join(" ");
}

describe("New table's games", () => {
  it.each([
    [MAIN_TABLE, "blackjack"],
    [ROULETTE_TABLE, "roulette"],
  ])("start on this one's at %s", (table, game) => {
    store.set(currentTableAtom, table);

    expect(pickedGame(screen("new"))).toBe(game);
  });

  it("can't be changed while the table is being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(screen("new")).toMatch(/<fieldset[^>]*disabled=""/);
  });
});

/** The server turned down a new table named Night Owls. */
function refused(reason: TableRequestFailure): void {
  store.set(newTableAtom, { kind: "failed", reason, name: "Night Owls" });
}

describe("New table", () => {
  it("starts with no name", () => {
    expect(screen("new")).toMatch(/<input(?=[^>]*name="name")[^>]*value=""/);
  });

  it("says who can join", () => {
    expect(screen("new")).toContain("Anyone with the link can join.");
  });

  it("can't be sent again while it's being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(MAKING.exec(screen("new"))?.[1]).toContain('disabled=""');
  });

  it("says which punctuation a name can have", () => {
    expect(NEW_TABLE_FAILURE_TEXT.nameNotAllowed).toContain(
      "'\u00a0&\u00a0!\u00a0?\u00a0-",
    );
  });

  it("marks the field of a refused name", () => {
    refused("nameNotAllowed");

    expect(screen("new")).toMatch(
      /<input(?=[^>]*value="Night Owls")[^>]*aria-invalid="true"/,
    );
  });

  it("describes the field of a refused name with the reason", () => {
    refused("nameNotAllowed");

    expect(nameDescription(screen("new"))).toContain(
      "That name isn’t allowed.",
    );
  });

  it("keeps the help in a refused name's description", () => {
    refused("nameNotAllowed");

    expect(nameDescription(screen("new"))).toContain(
      "Anyone with the link can join.",
    );
  });

  it("doesn't mark the field for a failure that isn't the name's", () => {
    refused("noAnswer");

    expect(screen("new")).toMatch(
      /<input(?=[^>]*name="name")[^>]*aria-invalid="false"/,
    );
  });

  it("tells a screen reader it's being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(statusText(screen("new"))).toBe("Making your table…");
  });

  it("tells a screen reader once it's made", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });

    expect(statusText(screen("new"))).toBe("Table made");
  });

  it("shows that it's made", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });

    expect(screen("new")).not.toContain('<p role="status" class="sr-only"');
  });

  it("leaves it to the key to show it's being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(screen("new")).toContain('<p role="status" class="sr-only"');
  });

  it("shows the table's link", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });

    expect(screen("new")).toContain('value="https://gambaly.com/t/ABC234"');
  });

  it("lets you go there", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });

    expect(GO.exec(screen("new"))?.[1]).not.toContain('disabled=""');
  });

  it("keeps you here during a hand", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });
    placeBet();

    expect(GO.exec(screen("new"))?.[1]).toContain('disabled=""');
  });

  it("says to finish your hand first", () => {
    store.set(newTableAtom, { kind: "made", code: CODE });
    placeBet();

    expect(screen("new")).toContain("Finish your round first.");
  });

  it("says when you can make more tables", () => {
    refused("tooManyTables");

    expect(screen("new")).toContain("Try again in 24 hours.");
  });

  it("says when the session has ended", () => {
    refused("sessionEnded");

    expect(screen("new")).toContain("Your session has ended.");
  });

  it("offers no other try past the limit", () => {
    refused("tooManyTables");

    expect(screen("new")).not.toContain("<button");
  });

  it("offers another try when there was no answer", () => {
    refused("noAnswer");

    expect(screen("new")).toMatch(/No answer\..*Make table<\/button>/s);
  });
});

/** What the screen's first live region says. */
function statusText(markup: string): string | undefined {
  return /<p role="status"[^>]*>(.*?)<\/p>/.exec(markup)?.[1];
}

/** Find a lobby with these in it. */
function listWith(...lobbies: ReadonlyArray<OpenLobby>): string {
  store.set(lobbiesAtom, { lobbies, status: "loaded" });
  return screen("lobbies");
}

/** The text of the only row's line of facts. */
function factsOf(lobby: OpenLobby): ReadonlyArray<string> {
  const row = /<li.*?<\/li>/s.exec(listWith(lobby))?.[0] ?? "";
  const facts = row.split("mt-1 flex")[1] ?? "";
  return ["people", "person", "free", "Full"].filter((word) =>
    facts.includes(word),
  );
}

/** What's on the key that joins the lobby of this name. */
function joinKey(markup: string, name: string): string | undefined {
  return new RegExp(`<button([^>]*aria-label="Join ${name}"[^>]*)>`).exec(
    markup,
  )?.[1];
}

describe("gamesText", () => {
  it.each([
    [["blackjack"], "Blackjack"],
    [["blackjack", "roulette", "roulette"], "Blackjack, 2 roulette"],
    [["roulette", "blackjack", "roulette"], "2 roulette, blackjack"],
    [["baccarat", "roulette"], "Baccarat, roulette"],
  ])("says %j as %s", (games, text) => {
    expect(gamesText(games)).toBe(text);
  });
});

describe("the rows in Find a lobby", () => {
  it("have the lobby's name and its code once", () => {
    const markup = listWith(NIGHT_OWLS);

    expect([
      markup.match(/>Night Owls</g)?.length,
      markup.match(/>ABC234</g)?.length,
    ]).toEqual([1, 1]);
  });

  it("have the code once for a lobby with no name", () => {
    const markup = listWith({ ...NIGHT_OWLS, name: null });

    expect(markup.match(/>ABC234</g)).toHaveLength(1);
  });

  it("have the free seats, the people and the games", () => {
    const text = listWith(NIGHT_OWLS).replaceAll(/<[^>]*>/g, " ");

    expect(text.replaceAll(/\s+/g, " ")).toContain(
      "11 seats free 4 people Blackjack, roulette",
    );
  });

  it("have a key that says which lobby it joins, by name and code", () => {
    expect(joinKey(listWith(NIGHT_OWLS), "Night Owls ABC234")).not.toContain(
      'disabled=""',
    );
  });

  it("say a lobby is full in place of its free seats", () => {
    expect(factsOf({ ...NIGHT_OWLS, isFull: true })).toEqual([
      "people",
      "Full",
    ]);
  });

  it("can't join a full lobby", () => {
    const markup = listWith({ ...NIGHT_OWLS, isFull: true });

    expect(joinKey(markup, "Night Owls ABC234")).toContain('disabled=""');
  });

  it("can join a full lobby that has your credits", () => {
    store.set(seatTableAtom, `${CODE}-roulette-1`);
    const markup = listWith({ ...NIGHT_OWLS, isFull: true });

    expect(joinKey(markup, "Night Owls ABC234")).not.toContain('disabled=""');
  });

  it("can join a lobby with no free seats, to watch", () => {
    const markup = listWith({ ...NIGHT_OWLS, freeSeats: 0 });

    expect(joinKey(markup, "Night Owls ABC234")).not.toContain('disabled=""');
  });

  it.each([
    ["in it", null],
    ["at one of its tables", `${CODE}-blackjack-1`],
  ])("say you're here in place of a key when you're %s", (_, table) => {
    store.set(lobbyViewAtom, lobbyView(CODE));
    store.set(currentTableAtom, table);
    const markup = listWith(NIGHT_OWLS);

    expect([
      markup.includes("You’re here"),
      joinKey(markup, "Night Owls ABC234"),
    ]).toEqual([true, undefined]);
  });

  it("have a key back to your lobby from a table outside it", () => {
    store.set(lobbyViewAtom, lobbyView(CODE));
    store.set(currentTableAtom, "XYZ789");

    expect(joinKey(listWith(NIGHT_OWLS), "Night Owls ABC234")).toBeDefined();
  });

  it("keep you here during a hand", () => {
    placeBet();

    expect(joinKey(listWith(NIGHT_OWLS), "Night Owls ABC234")).toContain(
      'disabled=""',
    );
  });

  it("say you're leaving only for the one you picked", () => {
    store.set(tableSwitchAtom, {
      lobby: CODE,
      table: null,
      status: "leaving",
      move: "push",
    });
    const markup = listWith(NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" });

    expect(markup.match(/Leaving…/g)).toHaveLength(1);
  });
});

describe("the open lobbies", () => {
  it("say they're loading before the first list", () => {
    store.set(lobbiesAtom, { lobbies: null, status: "loading" });

    expect(statusText(screen("lobbies"))).toBe("Loading…");
  });

  it.each([
    ["1 lobby", [NIGHT_OWLS]],
    ["2 lobbies", [NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" }]],
  ])("tell a screen reader that %s came", (text, lobbies) => {
    expect(statusText(listWith(...lobbies))).toBe(text);
  });

  it("tell a screen reader they're being refreshed", () => {
    store.set(lobbiesAtom, { lobbies: [NIGHT_OWLS], status: "loading" });

    expect(statusText(screen("lobbies"))).toBe("Refreshing…");
  });

  it("say when there are none", () => {
    expect(listWith()).toMatch(
      /<p role="status" class="text-text-muted">No lobbies are open\./,
    );
  });

  it("can be refreshed when there are none", () => {
    expect(listWith()).toContain("Refresh</button>");
  });

  it.each([
    ["noAnswer", "No answer."],
    ["sessionEnded", "Your session has ended."],
  ] as const)("say why they didn't come on %s", (status, text) => {
    store.set(lobbiesAtom, { lobbies: null, status });

    expect(screen("lobbies")).toContain(text);
  });

  it("stay beside a failed refresh", () => {
    store.set(lobbiesAtom, { lobbies: [NIGHT_OWLS], status: "failed" });

    expect(screen("lobbies")).toMatch(/Night Owls.*Something went wrong\./s);
  });

  it("say why you can't go once, whatever is listed", () => {
    placeBet();
    const markup = listWith(NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" });

    expect(markup.match(/Finish your round first\./g)).toHaveLength(1);
  });

  it("say when you couldn't leave", () => {
    store.set(tableSwitchAtom, {
      lobby: CODE,
      table: null,
      status: "failed",
      move: "push",
    });

    expect(listWith(NIGHT_OWLS)).toContain("couldn’t switch tables");
  });
});

describe("the code's key", () => {
  it("is off during a hand", () => {
    placeBet();

    expect(JOIN.exec(listWith())?.[1]).toContain('disabled=""');
  });

  it("says you're leaving for a lobby that has no row", () => {
    store.set(tableSwitchAtom, {
      lobby: "XYZ789",
      table: null,
      status: "leaving",
      move: "push",
    });

    expect(listWith(NIGHT_OWLS).match(/Leaving…/g)).toHaveLength(1);
  });
});

/** What Invite has to copy, top down. */
function invited(): ReadonlyArray<string | undefined> {
  return [...screen("invite").matchAll(/value="([^"]*)"/g)].map(
    ([, value]) => value,
  );
}

describe("Invite", () => {
  it("shows only the link of a table outside a lobby", () => {
    store.set(currentTableAtom, CODE);

    expect(invited()).toEqual(["https://gambaly.com/t/ABC234"]);
  });

  it("shows the lobby's code and link at one of its tables", () => {
    store.set(lobbyViewAtom, lobbyView(CODE));
    store.set(currentTableAtom, `${CODE}-roulette-1`);

    expect(invited()).toEqual([CODE, "https://gambaly.com/l/ABC234"]);
  });

  it("shows a one-table lobby's code and its table's link", () => {
    store.set(currentTableAtom, null);
    store.set(
      lobbyViewAtom,
      lobbyView(CODE, { tables: [lobbyTable(`${CODE}-roulette-1`)] }),
    );

    expect(invited()).toEqual([CODE, "https://gambaly.com/l/ABC234/roulette"]);
  });
});

describe("moneyElsewhereText", () => {
  it.each([
    [MAIN_TABLE, "Your credits are at the old blackjack table."],
    [ROULETTE_TABLE, "Your credits are at the old roulette table."],
    [CODE, "Your credits are at table ABC234."],
    ["K7M2QX-blackjack-1", "Your credits are at the blackjack table."],
    ["K7M2QX-roulette-2", "Your credits are at roulette table 2."],
    [
      "ABC234-blackjack-1",
      "Your credits are at the blackjack table in another lobby.",
    ],
  ])("says where %s is", (table, text) => {
    expect(moneyElsewhereText(table, "K7M2QX")).toBe(text);
  });
});

describe("copyOutcomeText", () => {
  it("says what to do when the browser refuses", () => {
    expect(copyOutcomeText(false)).toContain("Select the link");
  });
});
