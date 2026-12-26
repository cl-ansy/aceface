import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { MAIN_TABLE, ROULETTE_TABLE, tableAt } from "@/connection/tablePath";
import { SESSION_ENDED_TEXT } from "@/lib/failureText";
import {
  copyOutcomeText,
  moneyElsewhereText,
  JOIN_FAILURE_TEXT,
  NEW_TABLE_FAILURE_TEXT,
  tableItems,
} from "@/scene/common/panels/tableText";
import TableScreens from "@/scene/common/panels/TableScreens";
import {
  currentTableAtom,
  tableSwitchAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import type { LobbyTable } from "@/session/tableRequests";
import { lobbyAtom, newTableAtom } from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

const CODE = "ABC234";
const SEAT = 3;
const BET_CENTS = 1000;
const MAKING = /<button([^>]*)>Making…<\/button>/;
const GO = /<button([^>]*)>Go to table<\/button>/;
const JOIN = /<button([^>]*)>Join<\/button>/;
const NIGHT_OWLS: LobbyTable = {
  code: CODE,
  name: "Night Owls",
  game: "blackjack",
  minBetCents: 250,
  seats: 7,
  seatsTaken: 1,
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

describe("the menu's items for tables", () => {
  it("are left out with no account", () => {
    expect(tableItems(false, CODE, false)).toEqual([]);
  });

  it("find, make and join tables at main", () => {
    expect(tableItems(true, MAIN_TABLE, false)).toEqual([
      "lobby",
      "new",
      "join",
      "roulette",
    ]);
  });

  it("lead to main from the roulette table, which has no code to invite with", () => {
    expect(tableItems(true, ROULETTE_TABLE, false)).toEqual([
      "lobby",
      "new",
      "join",
      "main",
    ]);
  });

  it("invite and lead back to both at a table with a code", () => {
    expect(tableItems(true, CODE, false)).toEqual([
      "lobby",
      "invite",
      "new",
      "join",
      "main",
      "roulette",
    ]);
  });
});

describe("the menu's items at a missing table", () => {
  it("leave out Invite, whose link would be dead", () => {
    expect(tableItems(true, CODE, true)).toEqual([
      "lobby",
      "new",
      "join",
      "main",
      "roulette",
    ]);
  });
});

/** The game picked in New table. */
function pickedGame(html: string): string | undefined {
  const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
  const picked = radios.filter((radio) => radio.includes('checked=""'));
  return picked.map((radio) => /value="([^"]*)"/.exec(radio)?.[1]).join(" ");
}

describe("New table's games", () => {
  it.each([
    [MAIN_TABLE, "blackjack"],
    [CODE, "blackjack"],
    [ROULETTE_TABLE, "roulette"],
    ["RABC234", "roulette"],
  ])("start on this one's at %s", (table, game) => {
    store.set(currentTableAtom, table);

    expect(pickedGame(screen("new"))).toBe(game);
  });

  it("can't be changed while the table is being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(screen("new")).toMatch(/<fieldset[^>]*disabled=""/);
  });
});

describe("New table", () => {
  it("starts with no name", () => {
    expect(screen("new")).toMatch(/<input(?=[^>]*name="name")[^>]*value=""/);
  });

  it("says anyone can join, and when", () => {
    expect(screen("new")).toMatch(
      /in the lobby while someone is seated, and anyone\s+can join\./,
    );
  });

  it("can't be sent again while it's being made", () => {
    store.set(newTableAtom, { kind: "making", name: "" });

    expect(MAKING.exec(screen("new"))?.[1]).toContain('disabled=""');
  });

  it("says when its name is refused", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "nameNotAllowed",
      name: "Night Owls",
    });

    expect(screen("new")).toContain("That name isn’t allowed.");
  });

  it("says which punctuation a name can have", () => {
    expect(NEW_TABLE_FAILURE_TEXT.nameNotAllowed).toContain(
      "'\u00a0&\u00a0!\u00a0?\u00a0-",
    );
  });

  it("marks the field of a refused name", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "nameNotAllowed",
      name: "Night Owls",
    });

    expect(screen("new")).toMatch(
      /<input(?=[^>]*value="Night Owls")[^>]*aria-invalid="true"/,
    );
  });

  it("describes the field of a refused name with the reason", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "nameNotAllowed",
      name: "Night Owls",
    });

    expect(nameDescription(screen("new"))).toContain(
      "That name isn’t allowed.",
    );
  });

  it("keeps the help in a refused name's description", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "nameNotAllowed",
      name: "Night Owls",
    });

    expect(nameDescription(screen("new"))).toContain(
      "Your table is in the lobby",
    );
  });

  it("doesn't mark the field for a failure that isn't the name's", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "noAnswer",
      name: "Night Owls",
    });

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
    store.set(newTableAtom, {
      kind: "failed",
      reason: "tooManyTables",
      name: "",
    });

    expect(screen("new")).toContain("Try again in 24 hours.");
  });

  it("says when the session has ended", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "sessionEnded",
      name: "",
    });

    expect(screen("new")).toContain("Your session has ended.");
  });

  it("offers no other try past the limit", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "tooManyTables",
      name: "",
    });

    expect(screen("new")).not.toContain("<button");
  });

  it("offers another try when there was no answer", () => {
    store.set(newTableAtom, {
      kind: "failed",
      reason: "noAnswer",
      name: "",
    });

    expect(screen("new")).toMatch(/No answer\..*Make table<\/button>/s);
  });
});

/** What the screen's first live region says. */
function statusText(markup: string): string | undefined {
  return /<p role="status"[^>]*>(.*?)<\/p>/.exec(markup)?.[1];
}

/** The lobby with these tables in it. */
function lobbyWith(...tables: ReadonlyArray<LobbyTable>): string {
  store.set(lobbyAtom, { tables, status: "loaded" });
  return screen("lobby");
}

/** The seats in this table's row, as they're drawn. */
function seatsShown(table: LobbyTable): string | undefined {
  return /<span aria-hidden="true">(.*?seated)<\/span>/
    .exec(lobbyWith(table))?.[1]
    ?.replaceAll(/<[^>]*>/g, "");
}

/** What's on the key that joins the table of this name. */
function joinKey(markup: string, name: string): string | undefined {
  return new RegExp(`<button([^>]*aria-label="Join ${name}"[^>]*)>`).exec(
    markup,
  )?.[1];
}

describe("the lobby's rows", () => {
  it("have the table's name", () => {
    expect(lobbyWith(NIGHT_OWLS)).toContain(">Night Owls<");
  });

  it("have a named table's code once", () => {
    expect(lobbyWith(NIGHT_OWLS).match(/>ABC234</g)).toHaveLength(1);
  });

  it("have the code once for a table with no name", () => {
    const markup = lobbyWith({ ...NIGHT_OWLS, name: null });

    expect(markup.match(/>ABC234</g)).toHaveLength(1);
  });

  it("have no code for the main table", () => {
    expect(
      lobbyWith({ ...NIGHT_OWLS, code: MAIN_TABLE, name: null }),
    ).not.toContain(">main<");
  });

  it("call the main table by its name", () => {
    store.set(currentTableAtom, CODE);

    expect(
      lobbyWith({ ...NIGHT_OWLS, code: MAIN_TABLE, name: null }),
    ).toContain(">Blackjack table<");
  });

  it("call the roulette table by its name", () => {
    expect(
      lobbyWith({
        ...NIGHT_OWLS,
        code: ROULETTE_TABLE,
        name: null,
        game: "roulette",
      }),
    ).toContain(">Roulette table<");
  });

  it("have a roulette table's game", () => {
    expect(
      lobbyWith({ ...NIGHT_OWLS, code: "RABC234", game: "roulette" }),
    ).toContain(">roulette<");
  });

  it("have the game", () => {
    expect(lobbyWith(NIGHT_OWLS)).toContain(">blackjack<");
  });

  it("have the minimum bet in credits", () => {
    expect(lobbyWith(NIGHT_OWLS)).toContain("Min 2.50");
  });

  it("have the seats taken over the total", () => {
    expect(seatsShown({ ...NIGHT_OWLS, seatsTaken: 3 })).toBe("3/7 seated");
  });

  it("have the seats of an empty table", () => {
    expect(seatsShown({ ...NIGHT_OWLS, seatsTaken: 0 })).toBe("0/7 seated");
  });

  it("have the seats of a full table", () => {
    expect(seatsShown({ ...NIGHT_OWLS, seatsTaken: 7 })).toBe("7/7 seated");
  });

  it("have the seats in words for a screen reader", () => {
    expect(lobbyWith({ ...NIGHT_OWLS, seatsTaken: 3 })).toContain(
      '<span class="sr-only">3 of 7 seats taken</span>',
    );
  });

  it.each([
    ["stand out with someone seated and room left", 3, true],
    ["don't with nobody seated", 0, false],
    ["don't at a full table", 7, false],
  ])("have seats that %s", (_, seatsTaken, isBright) => {
    const markup = lobbyWith({ ...NIGHT_OWLS, seatsTaken });

    expect(
      markup.includes(`<span class="text-text font-bold">${seatsTaken}<`),
    ).toBe(isBright);
  });

  it("mute a full table's name", () => {
    expect(lobbyWith({ ...NIGHT_OWLS, seatsTaken: 7 })).toMatch(
      /class="[^"]*text-text-muted[^"]*">Night Owls</,
    );
  });

  it("have a key that says which table it joins, by name and code", () => {
    expect(joinKey(lobbyWith(NIGHT_OWLS), "Night Owls ABC234")).not.toContain(
      'disabled=""',
    );
  });

  it("have a key that says the code once with no name", () => {
    expect(
      joinKey(lobbyWith({ ...NIGHT_OWLS, name: null }), "ABC234"),
    ).toBeDefined();
  });

  it("can't join a full table", () => {
    const markup = lobbyWith({ ...NIGHT_OWLS, seatsTaken: 7 });

    expect(joinKey(markup, "Night Owls ABC234")).toContain('disabled=""');
  });

  it.each(["/", "/t/blackjack"])("mark the main table at %s", (path) => {
    store.set(currentTableAtom, tableAt(path));

    expect(
      lobbyWith({ ...NIGHT_OWLS, code: MAIN_TABLE, name: null }),
    ).toContain("You’re here");
  });

  it("mark the table you're at", () => {
    store.set(currentTableAtom, CODE);

    expect(lobbyWith(NIGHT_OWLS)).toContain("You’re here");
  });

  it("have no key to the table you're at", () => {
    store.set(currentTableAtom, CODE);

    expect(joinKey(lobbyWith(NIGHT_OWLS), "Night Owls ABC234")).toBeUndefined();
  });

  it("keep you here during a hand", () => {
    placeBet();

    expect(joinKey(lobbyWith(NIGHT_OWLS), "Night Owls ABC234")).toContain(
      'disabled=""',
    );
  });

  it("say you're leaving for the one you picked", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "leaving" });
    const markup = lobbyWith(NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" });

    expect(markup.match(/Leaving…/g)).toHaveLength(1);
  });
});

describe("the lobby", () => {
  it("says it's loading before the first list", () => {
    store.set(lobbyAtom, { tables: null, status: "loading" });

    expect(screen("lobby")).toContain("Loading…");
  });

  it("tells a screen reader how many tables came", () => {
    const markup = lobbyWith(NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" });

    expect(statusText(markup)).toBe("2 tables");
  });

  it("counts one table in the singular", () => {
    expect(statusText(lobbyWith(NIGHT_OWLS))).toBe("1 table");
  });

  it("tells a screen reader it's being refreshed", () => {
    store.set(lobbyAtom, { tables: [NIGHT_OWLS], status: "loading" });

    expect(statusText(screen("lobby"))).toBe("Refreshing…");
  });

  it("keeps the count out of sight beside its rows", () => {
    expect(lobbyWith(NIGHT_OWLS)).toContain('<p role="status" class="sr-only"');
  });

  it("says when no tables are open", () => {
    expect(lobbyWith()).toMatch(
      /<p role="status" class="text-text-muted">No tables are open\./,
    );
  });

  it("can be refreshed when no tables are open", () => {
    expect(lobbyWith()).toContain("Refresh</button>");
  });

  it("says when the list didn't come", () => {
    store.set(lobbyAtom, { tables: null, status: "noAnswer" });

    expect(screen("lobby")).toContain("No answer.");
  });

  it("says when the session has ended", () => {
    store.set(lobbyAtom, { tables: null, status: "sessionEnded" });

    expect(screen("lobby")).toContain("Your session has ended.");
  });

  it("keeps its rows beside a failed refresh", () => {
    store.set(lobbyAtom, { tables: [NIGHT_OWLS], status: "failed" });

    expect(screen("lobby")).toMatch(/Night Owls.*Something went wrong\./s);
  });

  it("says why you can't switch once, whatever it lists", () => {
    placeBet();
    const markup = lobbyWith(NIGHT_OWLS, { ...NIGHT_OWLS, code: "XYZ789" });

    expect(markup.match(/Finish your round first\./g)).toHaveLength(1);
  });

  it("can be refreshed", () => {
    expect(lobbyWith(NIGHT_OWLS)).toContain("Refresh</button>");
  });
});

describe("Join with a code", () => {
  it("asks for a code", () => {
    expect(screen("join")).toContain("Code</label>");
  });

  it("says to finish your hand first", () => {
    placeBet();

    expect(screen("join")).toContain("Finish your round first.");
  });

  it("can't be sent during a hand", () => {
    placeBet();

    expect(JOIN.exec(screen("join"))?.[1]).toContain('disabled=""');
  });

  it("says when you couldn't switch tables", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "failed" });

    expect(screen("join")).toContain("couldn’t switch tables");
  });

  it("says you're leaving while your credits come back", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "leaving" });

    expect(screen("join")).toContain("Leaving…");
  });

  it("says when the session has ended", () => {
    expect(JOIN_FAILURE_TEXT.sessionEnded).toBe(SESSION_ENDED_TEXT);
  });

  it("tells a wrong code from a failed request", () => {
    expect(JOIN_FAILURE_TEXT.missing).not.toBe(JOIN_FAILURE_TEXT.failed);
  });
});

describe("Invite", () => {
  it("shows this table's code", () => {
    store.set(currentTableAtom, CODE);

    expect(screen("invite")).toContain('value="ABC234"');
  });
});

describe("moneyElsewhereText", () => {
  it.each([
    [MAIN_TABLE, "Your credits are at the blackjack table."],
    [ROULETTE_TABLE, "Your credits are at the roulette table."],
    [CODE, "Your credits are at table ABC234."],
  ])("says where %s is", (table, text) => {
    expect(moneyElsewhereText(table)).toBe(text);
  });
});

describe("copyOutcomeText", () => {
  it("says what to do when the browser refuses", () => {
    expect(copyOutcomeText(false)).toContain("Select the link");
  });
});
