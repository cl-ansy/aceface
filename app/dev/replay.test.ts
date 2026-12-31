import { afterEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";
import { parseScenario } from "@aceface/engine/blackjack/testing";

import type { SeatNames } from "@/connection/TableConnection";
import { buildReplay, createReplayTable } from "@/dev/replay";
import type { ReplayTable } from "@/dev/replay";
import skippedSeatsJson from "/docs/scenarios/deal-order-skips-empty-seats.json?raw";
import splitUnlikeTensJson from "/docs/scenarios/split-unlike-tens.json?raw";

const STEP_MS = 100;
const splitUnlikeTens: unknown = JSON.parse(splitUnlikeTensJson);
const skippedSeats: unknown = JSON.parse(skippedSeatsJson);

function splitReplay() {
  return buildReplay(
    parseScenario(splitUnlikeTens, "split-unlike-tens"),
    "default",
  );
}

async function subscribed() {
  const table = createReplayTable(splitReplay());
  const messages: Array<ServerMessage> = [];
  table.subscribe((message) => {
    messages.push(message);
  });
  await Promise.resolve();
  return { table, messages };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("buildReplay", () => {
  it("ends on a view as new as its last event", () => {
    const { steps } = splitReplay();
    const last = steps.at(-1);

    expect(last?.view.seq).toBe(last?.events.at(-1)?.seq);
  });

  it("throws for a variant the scenario doesn't have", () => {
    const scenario = parseScenario(splitUnlikeTens, "split-unlike-tens");

    expect(() => buildReplay(scenario, "missing")).toThrow("missing");
  });
});

describe("createReplayTable", () => {
  it("sends the table after setup as a snapshot first", async () => {
    const replay = splitReplay();
    const table = createReplayTable(replay);
    const messages: Array<ServerMessage> = [];

    table.subscribe((message) => {
      messages.push(message);
    });
    await Promise.resolve();

    expect(messages).toEqual([{ kind: "snapshot", view: replay.snapshot }]);
  });

  it("sends a snapshot first to a listener that subscribes in the turn of a step", async () => {
    const table = createReplayTable(splitReplay());
    const kinds: Array<string> = [];

    table.subscribe(({ kind }) => kinds.push(kind));
    table.step();
    await Promise.resolve();

    expect(kinds).toEqual(["snapshot"]);
  });

  it("says it's online only after subscribeStatus returns", async () => {
    const table = createReplayTable(splitReplay());
    const heard: Array<string> = [];

    table.subscribeStatus((status) => heard.push(status));
    const heardAtReturn = [...heard];
    await Promise.resolve();

    expect([heardAtReturn, heard]).toEqual([[], ["online"]]);
  });

  it.each([
    {
      kind: "message",
      subscribe: (table: ReplayTable, listener: () => void) =>
        table.subscribe(listener),
    },
    {
      kind: "status",
      subscribe: (table: ReplayTable, listener: () => void) =>
        table.subscribeStatus(listener),
    },
    {
      kind: "names",
      subscribe: (table: ReplayTable, listener: () => void) =>
        table.subscribeNames(listener),
    },
  ])(
    "tells a $kind listener that subscribes after close nothing",
    async ({ subscribe }) => {
      const table = createReplayTable(splitReplay());
      const listener = vi.fn();
      table.close();

      subscribe(table, listener);
      await Promise.resolve();

      expect(listener).not.toHaveBeenCalled();
    },
  );

  it("sends each step in order", async () => {
    const { table, messages } = await subscribed();

    while (table.step()) {
      // Every step until the replay runs out.
    }

    expect(messages.slice(1)).toEqual(
      splitReplay().steps.map((step) => ({ kind: "update", ...step })),
    );
  });

  it("sends the current step's view as a snapshot on reconnect", async () => {
    const { table, messages } = await subscribed();
    table.step();
    table.step();

    table.reconnect();

    expect(messages.at(-1)).toEqual({
      kind: "snapshot",
      view: splitReplay().steps[1]?.view,
    });
  });

  it("names every taken seat", async () => {
    const replay = buildReplay(
      parseScenario(skippedSeats, "deal-order-skips-empty-seats"),
      "default",
    );
    const listener = vi.fn<(names: SeatNames) => void>();

    createReplayTable(replay).subscribeNames(listener);
    await Promise.resolve();

    const names = [...(listener.mock.lastCall?.[0] ?? [])];
    expect(names.map(([seat, { name }]) => [seat, name])).toEqual(
      [1, 3, 5].map((seat) => [seat, `Player ${seat}`]),
    );
  });

  it.each([
    { sends: "a step", send: (table: ReplayTable) => table.step() },
    { sends: "a reconnect", send: (table: ReplayTable) => table.reconnect() },
  ])("tells the names after the message on $sends", async ({ send }) => {
    const { table } = await subscribed();
    const heard: Array<string> = [];
    table.subscribe(({ kind }) => heard.push(kind));
    table.subscribeNames(() => heard.push("names"));
    await Promise.resolve();
    const heardBefore = heard.length;

    send(table);

    expect(heard.slice(heardBefore)).toEqual([expect.any(String), "names"]);
  });

  it("plays a step per interval and stops at the end", async () => {
    vi.useFakeTimers();
    const { table } = await subscribed();

    table.play(STEP_MS);
    vi.advanceTimersByTime(STEP_MS * (table.length + 1));

    expect([table.position(), table.isPlaying()]).toEqual([
      table.length,
      false,
    ]);
  });
});
