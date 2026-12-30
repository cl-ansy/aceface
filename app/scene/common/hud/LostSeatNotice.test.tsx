import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { LostSeatNotice } from "@/scene/common/hud/LostSeatNotice";
import {
  displayedViewAtom,
  lostSeatAtom,
  stoppedStatusAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { sitAtRoulette } from "@/state/testing/rouletteTable";
import { EMPTY_WALLET } from "@/state/testing/wallet";

const SEAT = 3;
const BALANCE_CENTS = 100_000;
const EMPTY_REGION = /<div role="status"[^>]*><\/div>/;
const LOST = "You lost your seat for not betting.";

function lostStore(): Store {
  const store = createStore();
  store.set(lostSeatAtom, true);
  return store;
}

function notice(store: Store): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <LostSeatNotice />
    </Provider>,
  );
}

describe("LostSeatNotice", () => {
  it("says why you lost your seat", () => {
    expect(notice(lostStore())).toContain(LOST);
  });

  it("keeps an empty live region ready", () => {
    expect(notice(createStore())).toMatch(EMPTY_REGION);
  });

  it("waits for a hidden page to come back", () => {
    const store = lostStore();
    store.set(pageVisibleAtom, false);

    expect(notice(store)).not.toContain(LOST);
  });

  it("gives way to why you're not at the table", () => {
    const store = lostStore();
    store.set(stoppedStatusAtom, "tableFull");

    expect(notice(store)).not.toContain(LOST);
  });

  it("says nothing while you have a seat", () => {
    const store = lostStore();
    store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));

    expect(notice(store)).not.toContain(LOST);
  });
});

/** You've lost your seat, with this wallet and an empty table on screen. */
function lostWithWallet(balanceCents: number, tableId: string | null): Store {
  const store = lostStore();
  const view = viewFor(seatedTable([]), []);
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(walletAtom, {
    ...EMPTY_WALLET,
    balanceCents,
    tableId,
  });
  return store;
}

describe("LostSeatNotice with no seat", () => {
  it("says why while you have credits here", () => {
    expect(notice(lostWithWallet(BALANCE_CENTS, null))).toContain(LOST);
  });

  it.each([
    ["you're out of chips", 0, null],
    ["another table has your credits", BALANCE_CENTS, "ABC234"],
  ])("keeps its live region empty while %s", (_, balanceCents, tableId) => {
    expect(notice(lostWithWallet(balanceCents, tableId))).toMatch(EMPTY_REGION);
  });
});

describe("LostSeatNotice at a roulette table", () => {
  it("says nothing while you have a seat", () => {
    const store = lostStore();
    sitAtRoulette(store);

    expect(notice(store)).not.toContain(LOST);
  });
});
