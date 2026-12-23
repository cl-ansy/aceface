import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { MAIN_TABLE } from "@/connection/tablePath";
import {
  copyOutcomeText,
  JOIN_FAILURE_TEXT,
  tableItems,
} from "@/scene/blackjack/tableText";
import TableScreens from "@/scene/blackjack/TableScreens";
import {
  currentTableAtom,
  tableSwitchAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import { newTableAtom } from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

const CODE = "ABC234";
const SEAT = 3;
const BET_CENTS = 1000;
const GO = /<button([^>]*)>Go<\/button>/;
const JOIN = /<button([^>]*)>Join<\/button>/;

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

describe("the menu's items for tables", () => {
  it("are left out with no account", () => {
    expect(tableItems(false, CODE, false)).toEqual([]);
  });

  it("make and join tables at main", () => {
    expect(tableItems(true, MAIN_TABLE, false)).toEqual(["new", "join"]);
  });

  it("invite and lead back to main at a table with a code", () => {
    expect(tableItems(true, CODE, false)).toEqual([
      "new",
      "join",
      "invite",
      "main",
    ]);
  });
});

describe("the menu's items at a missing table", () => {
  it("leave out Invite, whose link would be dead", () => {
    expect(tableItems(true, CODE, true)).toEqual(["new", "join", "main"]);
  });
});

describe("New table", () => {
  it("says it's being made", () => {
    store.set(newTableAtom, { kind: "making" });

    expect(screen("new")).toContain("Making your table");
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

    expect(screen("new")).toContain("Finish your hand first.");
  });

  it("says when you've made too many today", () => {
    store.set(newTableAtom, { kind: "failed", reason: "tooManyTables" });

    expect(screen("new")).toContain("Try again tomorrow.");
  });

  it("offers no other try past the limit", () => {
    store.set(newTableAtom, { kind: "failed", reason: "tooManyTables" });

    expect(screen("new")).not.toContain("<button");
  });

  it("offers another try when there was no answer", () => {
    store.set(newTableAtom, { kind: "failed", reason: "noAnswer" });

    expect(screen("new")).toMatch(/No answer\..*Try again<\/button>/s);
  });
});

describe("Join with a code", () => {
  it("asks for a code", () => {
    expect(screen("join")).toContain("Code</label>");
  });

  it("says to finish your hand first", () => {
    placeBet();

    expect(screen("join")).toContain("Finish your hand first.");
  });

  it("can't be sent during a hand", () => {
    placeBet();

    expect(JOIN.exec(screen("join"))?.[1]).toContain('disabled=""');
  });

  it("says when you couldn't leave this table", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "failed" });

    expect(screen("join")).toContain("couldn’t leave this table");
  });

  it("says you're leaving while your credits come back", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "leaving" });

    expect(screen("join")).toContain("Leaving…");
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

describe("copyOutcomeText", () => {
  it("says what to do when the browser refuses", () => {
    expect(copyOutcomeText(false)).toContain("Select the link");
  });
});
