import { afterEach, describe, expect, it, vi } from "vitest";

import { parseScenario } from "@aceface/engine/blackjack/testing";

import type { TableMessage } from "@/connection/TableConnection";
import { buildReplay, createReplayTable } from "@/dev/replay";
import splitUnlikeTensJson from "/docs/scenarios/split-unlike-tens.json?raw";

const STEP_MS = 100;
const splitUnlikeTens: unknown = JSON.parse(splitUnlikeTensJson);

function splitReplay() {
  return buildReplay(
    parseScenario(splitUnlikeTens, "split-unlike-tens"),
    "default",
  );
}

async function subscribed() {
  const table = createReplayTable(splitReplay());
  const messages: Array<TableMessage> = [];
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
    const messages: Array<TableMessage> = [];

    table.subscribe((message) => {
      messages.push(message);
    });
    await Promise.resolve();

    expect(messages).toEqual([{ kind: "snapshot", view: replay.snapshot }]);
  });

  it("sends each step in order", async () => {
    const { table, messages } = await subscribed();

    while (table.step()) {
      // Every step until the replay runs out.
    }

    expect(messages.slice(1).map((message) => message.view)).toEqual(
      splitReplay().steps.map((step) => step.view),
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

describe("createReplayTable's debt", () => {
  it("reports no debt to a subscriber", async () => {
    const table = createReplayTable(splitReplay());
    const debt = vi.fn<(debtCents: number) => void>();
    table.subscribeDebt(debt);

    await Promise.resolve();

    expect(debt.mock.calls).toEqual([[0]]);
  });

  it("reports nothing to a subscriber gone before it would", async () => {
    const table = createReplayTable(splitReplay());
    const debt = vi.fn<(debtCents: number) => void>();
    const unsubscribe = table.subscribeDebt(debt);

    unsubscribe();
    await Promise.resolve();

    expect(debt).not.toHaveBeenCalled();
  });

  it("reports nothing after it closes", async () => {
    const table = createReplayTable(splitReplay());
    const debt = vi.fn<(debtCents: number) => void>();
    table.subscribeDebt(debt);

    table.close();
    await Promise.resolve();

    expect(debt).not.toHaveBeenCalled();
  });
});
