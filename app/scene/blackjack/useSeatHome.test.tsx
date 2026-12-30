// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, expect, it } from "vitest";

import type { SeatNumber } from "@aceface/engine/blackjack";

import { seatHomeAzimuth } from "@/scene/blackjack/badges/anchors";
import { useSeatHome } from "@/scene/blackjack/useSeatHome";
import { fakeClock, sharedTable, YOU } from "@/state/testing/sharedTable";

fakeClock();
afterEach(cleanup);

function homeAt(store: Store) {
  return renderHook(() => useSeatHome(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  }).result;
}

const homeOf = (seat: SeatNumber) => ({ azimuth: seatHomeAzimuth(seat) });

it("isn't known before the table's first view", () => {
  expect(homeAt(createStore()).current).toBeUndefined();
});

it("is an empty seat as you arrive with none", () => {
  const { store } = sharedTable({ seats: [3, 4, 5], you: null });

  expect(homeAt(store).current).toEqual(homeOf(2));
});

it("stays as others sit and go", () => {
  const { store, play } = sharedTable({ seats: [3, 4, 5], you: null });
  const home = homeAt(store);
  const before = home.current;

  act(() =>
    play(
      { type: "join", seat: 2, balanceCents: 1000 },
      { type: "leave", seat: 4 },
    ),
  );

  expect(home.current).toBe(before);
});

it("is your seat once you sit", () => {
  const { store, seatYou } = sharedTable({ seats: [5], you: null });
  const home = homeAt(store);

  act(() => seatYou(7));

  expect(home.current).toEqual(homeOf(7));
});

it("is a new one when you sit where the camera already faced, to bring back a dragged view", () => {
  const { store, seatYou } = sharedTable({ seats: [3, 4, 5], you: null });
  const home = homeAt(store);
  const before = home.current;

  act(() => seatYou(2));

  expect([home.current, home.current === before]).toEqual([homeOf(2), false]);
});

it("is the empty seat nearest the middle once you leave", () => {
  const { store, play } = sharedTable({ seats: [YOU, 4, 5, 6] });
  const home = homeAt(store);

  act(() => play({ type: "leave", seat: YOU }));

  expect(home.current).toEqual(homeOf(YOU));
});
