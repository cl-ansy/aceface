// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableState } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { ConnectionStatus } from "@/connection/TableConnection";
import type { BetChips } from "@/scene/blackjack/bar/betChips";
import { useBetBuilder } from "@/scene/blackjack/bar/useBetBuilder";
import {
  connectionStatusAtom,
  displayedViewAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

const SEAT = 3;
const THOUSAND_CREDITS_CENTS = 100_000;
const THREE_HUNDRED_CREDITS_CENTS = 30_000;
const SEVEN_CREDITS_CENTS = 700;
const PUSH_AT_NINETEEN: Hand = ["ST", "D9", "S9", "CT"];
const FROM_A_THOUSAND = [25, 50, 100, 500, 1000];

afterEach(cleanup);

function seatedWith(balanceCents: number): TableState {
  return seatedTable([SEAT], { balanceCents });
}

/** The hook at a table where you're seated, and what changes the table. */
function builder(
  table: TableState,
  held: ReadonlyArray<SeatNumber> = [SEAT],
  status: ConnectionStatus = "online",
) {
  const store = createStore();
  store.set(connectionStatusAtom, status);
  const show = (state: TableState) => {
    const view = viewFor(state, held);
    store.set(tableViewAtom, view);
    store.set(displayedViewAtom, publicView(view));
  };
  show(table);
  const { result } = renderHook(useBetBuilder, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    ),
  });
  return {
    result,
    show: (state: TableState) => act(() => show(state)),
    add: (chips: BetChips) => act(() => result.current.setChips(chips)),
  };
}

describe("useBetBuilder", () => {
  it("shows five chips from your balance down as you sit", () => {
    const { result } = builder(seatedWith(THOUSAND_CREDITS_CENTS));

    expect(result.current.chipRow?.values).toEqual(FROM_A_THOUSAND);
  });

  it("shows no chips with no seat", () => {
    const { result } = builder(seatedWith(THOUSAND_CREDITS_CENTS), []);

    expect(result.current.chipRow).toBeNull();
  });

  it("makes a bet of the chips", () => {
    const { result, add } = builder(seatedWith(THOUSAND_CREDITS_CENTS));

    add([25, 5]);

    expect(result.current.bet).toBe(3000);
  });

  it("takes off chips your balance can't cover", () => {
    const { result, add } = builder(seatedWith(SEVEN_CREDITS_CENTS));

    add([5, 5, 1]);

    expect(result.current.chips).toEqual([5]);
  });

  it("keeps them off once your balance recovers", () => {
    const { result, add, show } = builder(seatedWith(THOUSAND_CREDITS_CENTS));
    add([5, 5, 1]);

    show(seatedWith(SEVEN_CREDITS_CENTS));
    show(seatedWith(THOUSAND_CREDITS_CENTS));

    expect(result.current.chips).toEqual([5]);
  });

  it("has no bet while one can't be placed", () => {
    const { result, add } = builder(
      seatedWith(THOUSAND_CREDITS_CENTS),
      [SEAT],
      "reconnecting",
    );

    add([25]);

    expect(result.current.bet).toBeNull();
  });

  it("slides the row to a new top", () => {
    const { result } = builder(seatedWith(THOUSAND_CREDITS_CENTS));

    act(() => result.current.slide(500));

    expect(result.current.chipRow?.values).toEqual([10, 25, 50, 100, 500]);
  });

  it("holds the row's place when your balance changes", () => {
    const { result, show } = builder(seatedWith(THOUSAND_CREDITS_CENTS));

    show(seatedWith(THREE_HUNDRED_CREDITS_CENTS));

    expect(result.current.chipRow?.values).toEqual(FROM_A_THOUSAND);
  });
});

describe("useBetBuilder through a round", () => {
  const NEARLY_ALL: BetChips = [500, 100, 100, 100, 100, 50, 25, 10, 5];

  /** The hook once a bet of nearly your whole balance has been and gone in a push. */
  function afterRound() {
    const table = seatedTable([SEAT], { shoeTop: PUSH_AT_NINETEEN });
    const { result, add, show } = builder(table);
    add(NEARLY_ALL);
    const amountCents = result.current.bet;
    if (amountCents === null) {
      throw new Error("No bet to place");
    }
    const dealt = applied(table, { type: "bet", seat: SEAT, amountCents });
    show(dealt.state);
    show(applied(dealt.state, { type: "stand", seat: SEAT }).state);
    return result.current;
  }

  it("keeps the bet's chips", () => {
    expect(afterRound().chips).toEqual(NEARLY_ALL);
  });

  it("keeps the row's place", () => {
    expect(afterRound().chipRow?.values).toEqual(FROM_A_THOUSAND);
  });
});
