import { useState } from "react";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { SeatNumber } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import type { ConnectionStatus } from "@/connection/TableConnection";
import type { BetChips } from "@/scene/blackjack/betChips";
import { useBetBuilder } from "@/scene/blackjack/useBetBuilder";
import {
  connectionStatusAtom,
  displayedViewAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

const SEAT = 3;
const THOUSAND_CREDITS_CENTS = 100_000;
const SEVEN_CREDITS_CENTS = 700;

/** What the hook holds while betting is open, once these chips are added. */
function built({
  balanceCents = THOUSAND_CREDITS_CENTS,
  held = [SEAT],
  added = [],
  status = "online",
}: {
  balanceCents?: number;
  held?: ReadonlyArray<SeatNumber>;
  added?: BetChips;
  status?: ConnectionStatus;
}): ReturnType<typeof useBetBuilder> {
  const view = viewFor(seatedTable([SEAT], { balanceCents }), held);
  const store = createStore();
  store.set(connectionStatusAtom, status);
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  const renders: Array<ReturnType<typeof useBetBuilder>> = [];
  function Probe() {
    const builder = useBetBuilder();
    const [isAdded, setAdded] = useState(false);
    if (!isAdded) {
      setAdded(true);
      builder.setChips(added);
    }
    renders.push(builder);
    return null;
  }
  renderToStaticMarkup(
    <Provider store={store}>
      <Probe />
    </Provider>,
  );
  const last = renders.at(-1);
  if (last === undefined) {
    throw new Error("The probe didn't render");
  }
  return last;
}

describe("useBetBuilder", () => {
  it("shows five chips from your balance down as you sit", () => {
    expect(built({}).chipRow?.values).toEqual([25, 50, 100, 500, 1000]);
  });

  it("shows no chips with no seat", () => {
    expect(built({ held: [] }).chipRow).toBeNull();
  });

  it("makes a bet of the chips", () => {
    expect(built({ added: [25, 5] }).bet).toBe(3000);
  });

  it("takes off chips your balance can't cover", () => {
    const { chips } = built({
      balanceCents: SEVEN_CREDITS_CENTS,
      added: [5, 5, 1],
    });

    expect(chips).toEqual([5]);
  });

  it("has no bet while one can't be placed", () => {
    expect(built({ added: [25], status: "reconnecting" }).bet).toBeNull();
  });
});
