import { expect, it } from "vitest";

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
