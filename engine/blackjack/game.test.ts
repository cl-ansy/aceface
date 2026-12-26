import { expect, it } from "vitest";

import { shuffleCards } from "../shoe.ts";
import type {
  GameAction,
  GameEvent,
  GameServerMessage,
  GameState,
  HostRefusal,
  TableGame,
} from "../tableGame.ts";
import { blackjack } from "./game.ts";
import type { ServerMessage } from "./messages.ts";
import { DEFAULT_TABLE_RULES } from "./rules.ts";
import { fullShoe } from "./state.ts";

const NOW = 0;
const lowestInt = () => 0;

/** Refuses a sit as a host does, knowing only the contract. */
function refusedSit<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
  Stored,
>(
  game: TableGame<
    State,
    Seat,
    Action,
    Event,
    View,
    ClientEvent,
    Reason,
    Stored
  >,
  rules: State["rules"],
  walletCents: number,
): GameServerMessage<View, ClientEvent, Reason | HostRefusal> {
  const reason = game.sitRejection(rules, [], walletCents);
  return { kind: "rejected", reason: reason ?? "seatTaken" };
}

it("gives a host only reasons blackjack's clients know", () => {
  // The annotation is the check: typecheck fails if a reason widens to string.
  const message: ServerMessage = refusedSit(blackjack, DEFAULT_TABLE_RULES, 0);

  expect(message).toEqual({ kind: "rejected", reason: "balanceTooLow" });
});

it("opens a table with the shoe its random ints shuffle", () => {
  const table = blackjack.openTable(DEFAULT_TABLE_RULES, NOW, lowestInt);

  expect(table.shoe.cards).toEqual(
    shuffleCards(fullShoe(DEFAULT_TABLE_RULES.deckCount), lowestInt),
  );
});
