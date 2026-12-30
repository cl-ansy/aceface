import type {
  Viewer,
  ClientEvent,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";
import { redactEvent, viewFor } from "@aceface/engine/blackjack";
import { runScenario, startTable } from "@aceface/engine/blackjack/testing";
import type { Scenario, ScenarioCase } from "@aceface/engine/blackjack/testing";

import { createFeed } from "@/connection/feed";
import type { TableConnection } from "@/connection/blackjack";
import type { ConnectionStatus, SeatNames } from "@/connection/TableConnection";

export type ReplayStep = {
  readonly view: TableView;
  readonly events: ReadonlyArray<ClientEvent>;
};

/** A scenario as one player saw it: the table after setup, then each step. */
export type Replay = {
  readonly snapshot: TableView;
  readonly steps: ReadonlyArray<ReplayStep>;
};

/**
 * Steps through a replay as if a host were sending it. Player actions do
 * nothing, sitting and a marker included, and there's no wallet to report.
 */
export type ReplayTable = TableConnection & {
  /** Sends the next step. False once there is none. */
  step(): boolean;
  play(stepMs: number): void;
  pause(): void;
  isPlaying(): boolean;
  /** Sends the current step's view as a snapshot, as a fresh subscriber gets it. */
  reconnect(): void;
  /** How many steps have been sent. */
  position(): number;
  readonly length: number;
};

function caseOf(scenario: Scenario, variant: string): ScenarioCase {
  const scenarioCase = scenario.cases.find((each) => each.variant === variant);
  if (scenarioCase === undefined) {
    throw new Error(`${scenario.id} has no variant ${variant}`);
  }
  return scenarioCase;
}

function lowestSeat(scenarioCase: ScenarioCase): Viewer {
  return scenarioCase.seats
    .map(({ seat }) => seat)
    .toSorted((a, b) => a - b)
    .slice(0, 1);
}

export function buildReplay(scenario: Scenario, variant: string): Replay {
  const scenarioCase = caseOf(scenario, variant);
  const viewer = lowestSeat(scenarioCase);
  const steps: Array<ReplayStep> = [];
  runScenario(scenarioCase, ({ state, events }) => {
    steps.push({
      view: viewFor(state, viewer),
      events: events.map(redactEvent),
    });
  });
  return { snapshot: viewFor(startTable(scenarioCase), viewer), steps };
}

/** Made-up counts by seat. The seats left out have none, as a guest's does. */
const SEAT_ROUNDS: ReadonlyMap<string, number> = new Map([
  ["1", 312],
  ["2", 2140],
  ["4", 1],
  ["5", 1006],
  ["7", 87],
]);

/** Made-up names and counts, since a scenario has none. */
function seatNames(view: TableView): SeatNames {
  return new Map(
    Object.keys(view.seats).map((seat) => {
      const rounds = SEAT_ROUNDS.get(seat);
      return [
        Number(seat),
        { name: `Player ${seat}`, ...(rounds !== undefined && { rounds }) },
      ];
    }),
  );
}

export function createReplayTable(replay: Replay): ReplayTable {
  const messages = createFeed<ServerMessage>(currentSnapshot);
  const names = createFeed(() => seatNames(currentView()));
  const statuses = createFeed<ConnectionStatus>(() => "online");
  let position = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  function currentView(): TableView {
    return replay.steps[position - 1]?.view ?? replay.snapshot;
  }

  function currentSnapshot(): ServerMessage {
    return { kind: "snapshot", view: currentView() };
  }

  function step(): boolean {
    const next = replay.steps[position];
    if (next === undefined) {
      return false;
    }
    position += 1;
    messages.tell({ kind: "update", view: next.view, events: next.events });
    names.tell(seatNames(next.view));
    return true;
  }

  function pause(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    length: replay.steps.length,
    hasTimeLimits: false,
    sit: () => undefined,
    send: () => undefined,
    subscribe: messages.subscribe,
    takeMarker: () => Promise.resolve(false),
    subscribeWallet: () => () => undefined,
    subscribeNames: names.subscribe,
    repayDebt: () => Promise.resolve(false),
    declareBankruptcy: () => Promise.resolve(false),
    subscribeStatus: statuses.subscribe,
    close() {
      pause();
      messages.close();
      names.close();
      statuses.close();
    },
    step,
    play(stepMs) {
      pause();
      timer = setInterval(() => {
        step();
        if (position >= replay.steps.length) {
          pause();
        }
      }, stepMs);
    },
    pause,
    isPlaying: () => timer !== null,
    reconnect() {
      messages.tell(currentSnapshot());
      // After the snapshot, which clears the names.
      names.tell(seatNames(currentView()));
    },
    position: () => position,
  };
}
