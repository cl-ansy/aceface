import { createRandomInt, shuffleCards } from "@aceface/engine";
import type {
  GameAction,
  GameClientMessage,
  GameEvent,
  GameServerMessage,
  GameState,
  TableGame,
} from "@aceface/engine";

/** A table at play, with its game's own types kept inside. */
export type HostedTable = {
  /** The first message a new socket gets. */
  readonly snapshot: () => string;
  readonly receive: (message: string | ArrayBuffer) => void;
};

type TableConfig<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
> = {
  readonly game: TableGame<State, Seat, Action, Event, View, ClientEvent>;
  readonly rules: State["rules"];
};

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

/** Opens the table in storage, or starts it from its config the first time. After that the rules are the stored ones. */
export function openHostedTable<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
>(
  { sql }: DurableObjectStorage,
  name: string,
  { game, rules }: TableConfig<State, Seat, Action, Event, View, ClientEvent>,
): HostedTable {
  const state = storedState() ?? startTable();

  function storedState(): State | null {
    sql.exec(
      `CREATE TABLE IF NOT EXISTS table_state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         instance_id TEXT NOT NULL,
         state TEXT NOT NULL
       ) STRICT`,
    );
    const [row] = sql
      .exec<{ state: string }>("SELECT state FROM table_state")
      .toArray();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only this object writes it, from a State
    return row === undefined ? null : (JSON.parse(row.state) as State);
  }

  function startTable(): State {
    const started = game.openTable(rules, Date.now(), (cards) =>
      shuffleCards(cards, randomInt),
    );
    sql.exec(
      "INSERT INTO table_state (id, instance_id, state) VALUES (1, ?, ?)",
      crypto.randomUUID(),
      JSON.stringify(started),
    );
    return started;
  }

  function parse(
    message: string | ArrayBuffer,
  ): GameClientMessage<Seat, Action> | null {
    if (typeof message !== "string") {
      return null;
    }
    try {
      return game.clientMessageSchema.parse(JSON.parse(message));
    } catch {
      return null;
    }
  }

  return {
    snapshot() {
      const message: GameServerMessage<View, ClientEvent, string> = {
        kind: "snapshot",
        view: game.viewFor(state, []),
      };
      return JSON.stringify(message);
    },
    receive(message) {
      if (parse(message) === null) {
        console.info(JSON.stringify({ log: "invalidMessage", table: name }));
      }
    },
  };
}
