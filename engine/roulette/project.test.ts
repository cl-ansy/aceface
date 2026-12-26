import { describe, expect, it } from "vitest";

import { applyClientEvent, publicView } from "./project.ts";
import type { PublicView } from "./project.ts";
import type { TableState } from "./state.ts";
import { runScenario, startTable } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import {
  after,
  landingOn,
  seatedTable,
  START_BALANCE_CENTS,
  timedOut,
} from "./testing/tables.ts";
import type { TableEventType } from "./events.ts";
import { redactEvent, viewFor } from "./view.ts";

const RED = { red: 1000 };
const ON_RED = { randomInt: landingOn("1") };

function spectatorView(state: TableState): PublicView {
  return publicView(viewFor(state, []));
}

describe("the projection", () => {
  it.each(loadScenarios())(
    "matches the reducer's view after every step: $id",
    (scenario) => {
      let projected = spectatorView(startTable(scenario));
      let steps = 0;

      runScenario(scenario, ({ state, events }) => {
        projected = events.map(redactEvent).reduce(applyClientEvent, projected);
        steps += 1;

        expect(projected, `after step ${steps}`).toStrictEqual(
          spectatorView(state),
        );
      });
    },
  );
});

describe("the projection between a spin's events", () => {
  const firstSpin = timedOut(
    after(seatedTable([1]), [{ type: "setBets", seat: 1, bets: RED }]),
    ON_RED,
  ).state;
  const betting = after(firstSpin, [{ type: "setBets", seat: 1, bets: RED }]);

  /** The view just after the spin's event of this type. */
  function viewAt(type: TableEventType): PublicView {
    const { events } = timedOut(betting, ON_RED);
    const count = events.findIndex((event) => event.type === type) + 1;
    return events
      .slice(0, count)
      .map(redactEvent)
      .reduce(applyClientEvent, spectatorView(betting));
  }

  it("has the ball rolling once bets lock", () => {
    expect(viewAt("betsLocked").round).toEqual({ pocket: null });
  });

  it("takes the last spin down as bets lock", () => {
    expect(viewAt("betsLocked").lastRound).toBeNull();
  });

  it("shows where the ball landed", () => {
    expect(viewAt("numberDrawn").round).toEqual({ pocket: "1" });
  });

  it.each<TableEventType>(["betsLocked", "numberDrawn", "betsSettled"])(
    "leaves the number out of the past ones at %s",
    (type) => {
      expect(viewAt(type).pastPockets).toEqual(["1"]);
    },
  );

  it("adds the number to the past ones as the round ends", () => {
    expect(viewAt("roundEnded").pastPockets).toEqual(["1", "1"]);
  });

  it("leaves the chips down until their seat is settled", () => {
    expect(viewAt("numberDrawn").seats[1]?.bets).toEqual(RED);
  });

  it("takes the chips off as their seat is settled", () => {
    // The first spin won 1,000 as well.
    expect(viewAt("betsSettled").seats[1]).toEqual({
      balanceCents: START_BALANCE_CENTS + 2000,
      bets: {},
      isReady: false,
    });
  });
});
