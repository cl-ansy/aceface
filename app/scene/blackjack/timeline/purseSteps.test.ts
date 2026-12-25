import { describe, expect, it } from "vitest";

import { applyClientEvent } from "@aceface/engine/blackjack";
import type { ClientEvent, PublicView } from "@aceface/engine/blackjack";
import { parseScenario } from "@aceface/engine/blackjack/testing";

import { buildReplay } from "@/dev/replay";
import { tableLayout } from "@/scene/blackjack/pieces/layout";
import { nextPurses, startingPurses } from "@/scene/blackjack/pieces/purse";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";

const SCENARIO_PATH = /^\/docs\/scenarios\/(.+)\.json$/;

const REPLAYS = Object.entries(
  import.meta.glob<string>("/docs/scenarios/*.json", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).flatMap(([path, json]) => {
  const id = SCENARIO_PATH.exec(path)?.[1] ?? path;
  const scenario = parseScenario(JSON.parse(json), id);
  return scenario.cases.map(({ variant }) => ({
    id,
    variant,
    replay: buildReplay(scenario, variant),
  }));
});

type Step = Pick<ReturnType<typeof layoutAfter>, "layout" | "purses">;

/** Each event layoutAfter takes for one that moves no chips, with what it left and what working the chips out would have. */
function eventsWithoutChips({ replay }: (typeof REPLAYS)[number]) {
  let view: PublicView = replay.snapshot;
  let purses = startingPurses(view);
  let current = tableLayout(view, purses);
  const skipped: Array<{
    readonly type: ClientEvent["type"];
    readonly after: Step;
    readonly worked: Step;
  }> = [];
  for (const event of replay.steps.flatMap(({ events }) => events)) {
    view = applyClientEvent(view, event);
    const { layout, boxChips, ...after } = layoutAfter(
      event,
      current,
      view,
      purses,
    );
    if (boxChips === null) {
      const worked = nextPurses(purses, new Map(), view, event);
      skipped.push({
        type: event.type,
        after: { layout, purses: after.purses },
        worked: { layout: tableLayout(view, purses), purses: worked },
      });
    }
    purses = after.purses;
    current = layout;
  }
  return skipped;
}

describe("an event that moves no chips", () => {
  it.each(REPLAYS)(
    "leaves the layout and the purses the view has in $id, $variant",
    (replay) => {
      const skipped = eventsWithoutChips(replay);

      expect(skipped.map(({ after }) => after)).toEqual(
        skipped.map(({ worked }) => worked),
      );
    },
  );

  it("is a card dealt, a peek or the hole card's reveal", () => {
    const types = REPLAYS.flatMap(eventsWithoutChips).map(({ type }) => type);

    expect(new Set(types)).toEqual(
      new Set(["cardDealt", "dealerPeeked", "holeCardRevealed"]),
    );
  });
});
