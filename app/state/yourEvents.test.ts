import { describe, expect, it } from "vitest";

import { redactEvent, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  PlayerAction,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { isAnswered } from "@/state/yourEvents";

const YOU = 3;
const OTHER = 5;
const BET_CENTS = 1000;

// You get a pair of eights and seat 5 gets 10-9, against the dealer's 7.
const PAIR_OF_EIGHTS: Hand = ["S8", "HT", "D7", "H8", "H9", "CT", "S2", "S3"];

const YOUR_BET: PlayerAction = { type: "bet", amountCents: BET_CENTS };
const OTHER_BET: TableIntent = {
  type: "bet",
  seat: OTHER,
  amountCents: BET_CENTS,
};

/** Whether the table's update for an action settles that action. */
function isSettledBy(
  action: PlayerAction,
  before: ReadonlyArray<TableIntent>,
): boolean {
  let state = seatedTable([YOU, OTHER], { shoeTop: PAIR_OF_EIGHTS });
  for (const intent of before) {
    state = applied(state, intent).state;
  }
  const { state: after, events } = applied(state, { ...action, seat: YOU });
  const holdsSeat = after.seats[YOU] !== undefined;
  return isAnswered(
    { kind: "act", seat: YOU, action },
    {
      kind: "update",
      view: viewFor(after, holdsSeat ? [YOU] : []),
      events: events.map(redactEvent),
    },
  );
}

describe("isAnswered", () => {
  it("settles a bet with the bet", () => {
    expect(isSettledBy(YOUR_BET, [])).toBe(true);
  });

  it("settles a sit out with the sit out", () => {
    expect(isSettledBy({ type: "sitOut" }, [OTHER_BET])).toBe(true);
  });

  it.each<PlayerAction>([{ type: "withdrawBet" }, { type: "leave" }])(
    "settles $type before the bets lock",
    (action) => {
      expect(isSettledBy(action, [{ ...YOUR_BET, seat: YOU }])).toBe(true);
    },
  );

  it.each<PlayerAction>([
    { type: "hit" },
    { type: "stand" },
    { type: "double" },
    { type: "split" },
    { type: "surrender" },
    { type: "leave" },
  ])("settles $type on your turn", (action) => {
    expect(isSettledBy(action, [{ ...YOUR_BET, seat: YOU }, OTHER_BET])).toBe(
      true,
    );
  });
});
