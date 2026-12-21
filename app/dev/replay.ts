import type {
  PlayerAction,
  Viewer,
  ClientEvent,
  TableView,
} from "@aceface/engine/blackjack";
import { redactEvent, viewFor } from "@aceface/engine/blackjack";
import { runScenario, startTable } from "@aceface/engine/blackjack/testing";
import type { Scenario, ScenarioCase } from "@aceface/engine/blackjack/testing";

import type {
  DebtListener,
  TableConnection,
  TableListener,
  TableMessage,
} from "@/connection/TableConnection";

const NO_DEBT_CENTS = 0;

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
 * nothing, a marker included, and the debt stays at none.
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
  const seats = scenarioCase.seats
    .map(({ seat }) => seat)
    .toSorted((a, b) => a - b);
  return seats[0] ?? "spectator";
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

export function createReplayTable(replay: Replay): ReplayTable {
  const listeners = new Set<TableListener>();
  const debtListeners = new Set<DebtListener>();
  let position = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  function currentView(): TableView {
    return replay.steps[position - 1]?.view ?? replay.snapshot;
  }

  function send(message: TableMessage): void {
    for (const listener of listeners) {
      listener(message);
    }
  }

  function step(): boolean {
    const next = replay.steps[position];
    if (next === undefined) {
      return false;
    }
    position += 1;
    send({ kind: "update", view: next.view, events: next.events });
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
    send: (_action: PlayerAction) => undefined,
    subscribe(listener) {
      listeners.add(listener);
      queueMicrotask(() => {
        if (listeners.has(listener)) {
          listener({ kind: "snapshot", view: currentView() });
        }
      });
      return () => {
        listeners.delete(listener);
      };
    },
    takeMarker: () => undefined,
    subscribeDebt(listener) {
      debtListeners.add(listener);
      queueMicrotask(() => {
        if (debtListeners.has(listener)) {
          listener(NO_DEBT_CENTS);
        }
      });
      return () => {
        debtListeners.delete(listener);
      };
    },
    close() {
      pause();
      listeners.clear();
      debtListeners.clear();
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
      send({ kind: "snapshot", view: currentView() });
    },
    position: () => position,
  };
}
