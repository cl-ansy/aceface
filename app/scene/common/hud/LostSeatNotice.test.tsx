import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import {
  LostSeatNotice,
  lostSeatText,
} from "@/scene/common/hud/LostSeatNotice";
import {
  lostSeatAtom,
  stoppedStatusAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { sitAtRoulette } from "@/state/testing/rouletteTable";

const SEAT = 3;
const BALANCE_CENTS = 100_000;
const LOST = "You lost your seat for not betting.";

function lostStore(): Store {
  const store = createStore();
  store.set(lostSeatAtom, { balanceCents: BALANCE_CENTS });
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
    expect(notice(createStore())).toMatch(/<div role="status"[^>]*><\/div>/);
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

describe("LostSeatNotice at a roulette table", () => {
  it("says nothing while you have a seat", () => {
    const store = lostStore();
    sitAtRoulette(store);

    expect(notice(store)).not.toContain(LOST);
  });
});

describe("lostSeatText", () => {
  it("says where your credits went", () => {
    expect(lostSeatText(BALANCE_CENTS)).toContain("back in your wallet");
  });

  it("mentions no credits when you had none", () => {
    expect(lostSeatText(0)).toBe(LOST);
  });
});
