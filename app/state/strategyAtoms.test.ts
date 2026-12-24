import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import { publicView, redactEvent, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  PlayerAction,
  PlayMove,
  SeatNumber,
  ServerMessage,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type {
  TableConnection,
  TableListener,
} from "@/connection/TableConnection";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  bindTableConnection,
  displayedViewAtom,
  sendIntentAtom,
  strategyStatsAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import {
  chartSpotAtom,
  hintAtom,
  strategyPanelAtom,
} from "@/state/strategyAtoms";

const SEAT = 3;
const BET_CENTS = 1000;
// You get 5-6 against the dealer's 6 up.
const ELEVEN_V_SIX: Hand = ["H5", "D6", "S6", "CT"];

function storeOnYourTurn({ caughtUp = true } = {}) {
  const seated = seatedTable([SEAT], { shoeTop: ELEVEN_V_SIX });
  const dealt = applied(seated, {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  }).state;
  const store = createStore();
  store.set(tableViewAtom, viewFor(dealt, [SEAT]));
  store.set(
    displayedViewAtom,
    publicView(viewFor(caughtUp ? dealt : seated, [SEAT])),
  );
  return store;
}

describe("hintAtom", () => {
  it("is off until the panel opens", () => {
    expect(storeOnYourTurn().get(hintAtom)).toBeNull();
  });

  it("gives the best action while the panel is open", () => {
    const store = storeOnYourTurn();

    store.set(strategyPanelAtom, "open");

    expect(store.get(hintAtom)).toEqual({ type: "double" });
  });

  it("stays while the panel is collapsed", () => {
    const store = storeOnYourTurn();

    store.set(strategyPanelAtom, "collapsed");

    expect(store.get(hintAtom)).toEqual({ type: "double" });
  });

  it("waits for the deal to land", () => {
    const store = storeOnYourTurn({ caughtUp: false });

    store.set(strategyPanelAtom, "open");

    expect(store.get(hintAtom)).toBeNull();
  });
});

describe("chartSpotAtom", () => {
  it("finds the hand you are deciding on", () => {
    expect(storeOnYourTurn().get(chartSpotAtom)).toEqual({
      hand: { kind: "hard", value: 11 },
      upCardValue: 6,
    });
  });

  it("waits for the deal to land", () => {
    const store = storeOnYourTurn({ caughtUp: false });

    expect(store.get(chartSpotAtom)).toBeNull();
  });
});

/** A table played by the test, which answers only what `answer` is given. */
function hostedTable(shoeTop: Hand, seats: ReadonlyArray<SeatNumber> = [SEAT]) {
  let state = seatedTable(seats, { shoeTop });
  const listeners = new Set<TableListener>();
  const store = createStore();
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.setInstant("reducedMotion", true, performance.now());
  const connection: TableConnection = {
    hasTimeLimits: true,
    sit: () => undefined,
    send: () => undefined,
    subscribe(subscriber) {
      listeners.add(subscriber);
      return () => undefined;
    },
    takeMarker: () => Promise.resolve(false),
    subscribeWallet: () => () => undefined,
    subscribeNames: () => () => undefined,
    repayDebt: () => Promise.resolve(false),
    declareBankruptcy: () => Promise.resolve(false),
    subscribeStatus(listener) {
      listener("online");
      return () => undefined;
    },
    reconnect: () => undefined,
    close: () => undefined,
  };
  bindTableConnection(store, connection, timeline);

  const broadcast = (message: ServerMessage) => {
    for (const listener of listeners) {
      listener(message);
    }
  };
  const reconnect = () => {
    broadcast({ kind: "snapshot", view: viewFor(state, [SEAT]) });
  };
  const refuse = () => {
    broadcast({ kind: "rejected", reason: "notAllowed" });
  };
  const answer = (intent: TableIntent) => {
    const step = applied(state, intent);
    state = step.state;
    broadcast({
      kind: "update",
      view: viewFor(state, [SEAT]),
      events: step.events.map(redactEvent),
    });
  };
  reconnect();
  for (const seat of seats) {
    answer({ type: "bet", seat, amountCents: BET_CENTS });
  }
  return {
    answer,
    refuse,
    reconnect,
    bindAgain: () => bindTableConnection(store, connection, timeline),
    send: (action: PlayerAction) => {
      store.set(sendIntentAtom, action);
    },
    stats: () => store.get(strategyStatsAtom),
  };
}

const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];
const NINETEEN_V_BLACKJACK: Hand = ["HT", "DA", "S9", "CK"];
const NATURAL_V_BLACKJACK: Hand = ["HT", "DA", "SA", "CK"];
const EIGHTS_V_SIX: Hand = ["H8", "D6", "S8", "CT"];
const SIXTEEN_V_TEN: Hand = ["HT", "DT", "S6", "C8"];

describe("strategyStatsAtom", () => {
  it("waits for the table to take the decision", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });

  const PLAYS: ReadonlyArray<[PlayMove, Hand, number]> = [
    ["hit", ELEVEN_V_SIX, 0],
    ["stand", ELEVEN_V_SIX, 0],
    ["double", ELEVEN_V_SIX, 1],
    ["split", EIGHTS_V_SIX, 1],
    ["surrender", SIXTEEN_V_TEN, 1],
  ];

  it.each(PLAYS)("counts a %s the table took", (type, shoeTop, best) => {
    const table = hostedTable(shoeTop);

    table.send({ type });
    table.answer({ type, seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best });
  });

  it("counts repeated sends on one view once", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });
    table.send({ type: "double" });
    table.send({ type: "hit" });
    table.answer({ type: "double", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best: 1 });
  });

  it("counts the next decision too", () => {
    const table = hostedTable([...ELEVEN_V_SIX, "D2"]);

    table.send({ type: "hit" });
    table.answer({ type: "hit", seat: SEAT });
    table.send({ type: "stand" });
    table.answer({ type: "stand", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 2, best: 1 });
  });

  it("leaves out an action the table refused", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });
    table.answer({ type: "stand", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });

  it("leaves out an action the table rejected", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });
    table.refuse();

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });

  it("counts the play you make after a rejected one", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "hit" });
    table.refuse();
    table.send({ type: "double" });
    table.answer({ type: "double", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best: 1 });
  });

  it("leaves out a play you didn't send", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.answer({ type: "double", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });

  it("keeps waiting through another player's update", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });
    table.answer({ type: "join", seat: 5, balanceCents: BET_CENTS });
    table.answer({ type: "double", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best: 1 });
  });

  it("forgets an unanswered action on a reconnect", () => {
    const table = hostedTable(ELEVEN_V_SIX);

    table.send({ type: "double" });
    table.reconnect();
    table.answer({ type: "double", seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });

  const OFFERS: ReadonlyArray<
    [string, Extract<PlayerAction, { take: boolean }>, Hand, number]
  > = [
    [
      "insurance declined",
      { type: "insurance", take: false },
      NINETEEN_V_ACE,
      1,
    ],
    ["insurance taken", { type: "insurance", take: true }, NINETEEN_V_ACE, 0],
    [
      "insurance taken against a blackjack",
      { type: "insurance", take: true },
      NINETEEN_V_BLACKJACK,
      0,
    ],
    [
      "even money taken against a blackjack",
      { type: "evenMoney", take: true },
      NATURAL_V_BLACKJACK,
      0,
    ],
  ];

  it.each(OFFERS)("counts %s", (_, action, shoeTop, best) => {
    const table = hostedTable(shoeTop);

    table.send(action);
    table.answer({ ...action, seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best });
  });

  it("counts an insurance answer while another seat is still deciding", () => {
    const table = hostedTable(["HT", "S9", "DA", "H9", "D8", "C8"], [SEAT, 5]);

    table.send({ type: "insurance", take: false });
    table.answer({ type: "insurance", take: false, seat: SEAT });

    expect(table.stats()).toEqual({ decisions: 1, best: 1 });
  });

  it("starts again with a new connection", () => {
    const table = hostedTable(ELEVEN_V_SIX);
    table.send({ type: "double" });
    table.answer({ type: "double", seat: SEAT });

    table.bindAgain();

    expect(table.stats()).toEqual({ decisions: 0, best: 0 });
  });
});
