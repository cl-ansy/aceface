import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyIntent, redactEvent, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableIntent } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { soundPlayer } from "@/audio/soundPlayer";

import type { ServerAccess } from "@/connection/createTableConnection";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { MAIN_TABLE } from "@/connection/tablePath";
import { startBlackjack } from "@/scene/blackjack/start";
import { timelineAtom } from "@/state/blackjackAtoms";

const YOU = 3;
const OTHER = 5;
const BET_CENTS = 1000;
/** What another seat's chips play at, before the jitter turns it down. */
const OTHERS_GAIN = 0.4;
const FRAME_MS = 10;
/** Longer than any one message takes to play. */
const LANDED_MS = 6000;
// Seats 3 and 5 are dealt 10-8 and 10-9 against the dealer's 7 up and 10 in the hole.
const SHOE: Hand = ["ST", "HT", "D7", "S8", "H9", "CT"];

const ACCESS: ServerAccess = {
  session: { signIn: () => Promise.resolve("signedIn") },
  lookUp: (table) => Promise.resolve({ kind: "found", code: table }),
};

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A table whose socket has just opened. */
async function openTable() {
  const { win, listenerCount } = fakeWindow("https://gambaly.com");
  const store = createStore();
  const leave = startBlackjack(store, win, MAIN_TABLE, ACCESS);
  await vi.waitFor(() => latestSocket());
  const socket = latestSocket();
  socket.open();
  return { store, leave, listenerCount, socket };
}

it("closes its socket when it's left", async () => {
  const { leave, socket } = await openTable();

  leave();

  expect(socket.readyState).toBe(WebSocket.CLOSING);
});

it("leaves no timer behind", async () => {
  const { leave } = await openTable();

  leave();

  expect(vi.getTimerCount()).toBe(0);
});

it("stops listening to the page", async () => {
  const { leave, listenerCount } = await openTable();
  const before = listenerCount();

  leave();

  expect([before, listenerCount()]).toEqual([5, 0]);
});

it("lands everything at once until its scene is there", async () => {
  const { store } = await openTable();

  expect(store.get(timelineAtom)?.isInstant()).toBe(true);
});

/** An open table with its scene there, where `you` is who's watching, and the chips' gains since it was last asked. */
async function soundingTable(you: ReadonlyArray<SeatNumber>) {
  const play = vi.spyOn(soundPlayer, "play").mockReturnValue();
  const { store, socket, leave } = await openTable();
  const timeline = store.get(timelineAtom);
  let state = seatedTable([YOU, OTHER], { shoeTop: SHOE });
  let viewer = you;
  timeline?.setInstant("noScene", false, performance.now());
  socket.receive({
    kind: "snapshot",
    view: viewFor(state, viewer),
    sentAt: Date.now(),
  });
  return {
    leave,
    /** Sends what an intent does, and plays it out. */
    act(intent: TableIntent, nowYou = viewer) {
      viewer = nowYou;
      const step = applyIntent(
        state,
        intent,
        state.round?.opensAt ?? 0,
        (cards) => cards,
      );
      if (step.kind === "rejected") {
        throw new Error(`${intent.type} refused: ${step.reason}`);
      }
      state = step.state;
      socket.receive({
        kind: "update",
        view: viewFor(state, viewer),
        events: step.events.map(redactEvent),
        sentAt: Date.now(),
      });
      // A socket that misses a pong closes.
      socket.receive("pong");
      for (let played = 0; played < LANDED_MS; played += FRAME_MS) {
        vi.advanceTimersByTime(FRAME_MS);
        timeline?.advance(performance.now());
      }
    },
    chipGains() {
      const gains = play.mock.calls.flatMap(([sound, options]) =>
        sound.startsWith("chip") ? [options?.gain ?? 1] : [],
      );
      play.mockClear();
      return gains;
    },
  };
}

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

describe("the chips' sounds", () => {
  it("are louder for yours than for another seat's", async () => {
    const { act, chipGains, leave } = await soundingTable([YOU]);

    act(bet(YOU));
    const yours = chipGains();
    act(bet(OTHER));
    const others = chipGains();
    leave();

    expect(
      [yours, others].map((gains) => gains.map((gain) => gain > OTHERS_GAIN)),
    ).toEqual([[true], [false]]);
  });

  it("aren't yours for the player who left the seat you took", async () => {
    const { act, chipGains, leave } = await soundingTable([]);
    act(bet(YOU));
    act(bet(OTHER));
    act({ type: "leave", seat: YOU });
    act({ type: "join", seat: YOU, balanceCents: 100_000 }, [YOU]);
    chipGains();

    act({ type: "stand", seat: OTHER });
    const settled = chipGains();
    leave();

    expect([
      settled.length > 0,
      settled.filter((gain) => gain > OTHERS_GAIN),
    ]).toEqual([true, []]);
  });

  it("are yours again in the next round", async () => {
    const { act, chipGains, leave } = await soundingTable([]);
    act(bet(YOU));
    act(bet(OTHER));
    act({ type: "leave", seat: YOU });
    act({ type: "join", seat: YOU, balanceCents: 100_000 }, [YOU]);
    act({ type: "stand", seat: OTHER });
    chipGains();

    act(bet(YOU));
    const yours = chipGains();
    leave();

    expect(yours.map((gain) => gain > OTHERS_GAIN)).toContain(true);
  });
});
