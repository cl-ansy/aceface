import type {
  CardName,
  GameAction,
  GameServerMessage,
  HostNotice,
  PlayerWallet,
} from "@aceface/engine";
import type {
  ClientEvent,
  PlayerAction,
  SeatNumber,
  ServerRejectReason,
  TableView,
} from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";
import type {
  ClientEvent as RouletteEvent,
  PlayerAction as RouletteAction,
  SeatNumber as RouletteSeat,
  ServerRejectReason as RouletteReason,
  TableView as RouletteView,
} from "@aceface/engine/roulette";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect } from "vitest";

import { RETRY_MS } from "../table/retries.ts";
import { acceptSocket, requestSocket } from "./socket.ts";
import type { TestSocket } from "./socket.ts";
import { LOBBY_BLACKJACK, LOBBY_ROULETTE } from "./testLobby.ts";
import { waitFor } from "./waitFor.ts";

export function tableNamed(name: string) {
  return exports.TableObject.getByName(name);
}

export function blackjackTable() {
  return tableNamed(LOBBY_BLACKJACK);
}

/** Ends the running table, so an answer from Postgres it still waits for can't store over what comes next. */
export async function dropInstance(table: DurableObjectStub): Promise<void> {
  await runInDurableObject(table, () => {});
  await evictDurableObject(table);
}

/** Clears the table, with a one-deck shoe that deals `shoeTop` first. */
export async function stackTable(
  shoeTop: ReadonlyArray<CardName>,
  table = blackjackTable(),
): Promise<void> {
  const state = seatedTable([], { rules: { deckCount: 1 }, shoeTop });
  await dropInstance(table);
  await runInDurableObject(table, async (_, { storage }) => {
    storage.sql.exec(
      `UPDATE table_record
       SET instance_id = ?, state = ?, sittings = '[]', pending_sit = 'null', outbox = '[]',
         reported_seats = 0`,
      crypto.randomUUID(),
      JSON.stringify(state),
    );
    await storage.deleteAlarm();
  });
  await evictDurableObject(table);
}

/** Waits until Postgres has the table's seat count. Until then the table's next alarm is to send it again. */
export async function seatsReported(table: DurableObjectStub): Promise<void> {
  await waitFor(async () => {
    const isReported = await runInDurableObject(
      table,
      (_, { storage }) =>
        storage.sql
          .exec<{ is_reported: number | null }>(
            `SELECT reported_seats = (
               SELECT count(*) FROM json_each(sittings)
               WHERE value ->> 'status' = 'seated'
             ) AS is_reported FROM table_record`,
          )
          .one().is_reported,
    );
    expect(isReported).toBe(1);
  });
}

/** Deals `shoeTop` next at the blackjack table, with its players still seated. */
export async function restack(shoeTop: ReadonlyArray<CardName>): Promise<void> {
  const { shoe } = seatedTable([], { rules: { deckCount: 1 }, shoeTop });
  await runInDurableObject(blackjackTable(), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET state = json_set(state, '$.shoe', json(?))",
      JSON.stringify(shoe),
    );
  });
  await evictDurableObject(blackjackTable());
}

/** Leaves the table as a crash would, with a sit begun and its alarm set. */
export async function crashWithPendingSit(
  userId: string,
  table = blackjackTable(),
): Promise<string> {
  const ref = crypto.randomUUID();
  await runInDurableObject(table, async (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET pending_sit = ?",
      JSON.stringify({ ref, seat: 3, userId }),
    );
    await storage.setAlarm(Date.now() + RETRY_MS);
  });
  await evictDurableObject(table);
  return ref;
}

type AnyView = { readonly seq: number };
type AnyEvent = { readonly type: string };
type Update<View, Event> = Extract<
  GameServerMessage<View, Event, string>,
  { kind: "update" }
>;
type Names = Extract<HostNotice, { kind: "names" }>["names"];

type PlayerOf<
  View extends AnyView,
  Event extends AnyEvent,
  Reason extends string,
  Seat extends number,
  Action extends GameAction,
> = {
  readonly socket: TestSocket;
  /** Everything the socket has received so far, as sent. */
  readonly received: ReadonlyArray<string>;
  /** Each wallet the table has reported among what's been read. */
  readonly wallets: ReadonlyArray<PlayerWallet>;
  /** Reads on to the next report of the player's wallet. */
  readonly nextWallet: () => Promise<PlayerWallet>;
  /** Reads on to the next list of who's seated. */
  readonly nextNames: () => Promise<Names>;
  /** The next message about the game. Wallets and names come whenever Postgres has answered. */
  readonly next: () => Promise<GameServerMessage<View, Event, Reason>>;
  /** Reads on to the update with this event. */
  readonly until: (eventType: string) => Promise<Update<View, Event>>;
  /** The seq of the last view the test has read, which `sit` and `act` send unless they're given another. */
  readonly seq: () => number;
  readonly sit: (seat: Seat, seq?: number) => void;
  readonly act: (seat: Seat, action: Action, seq?: number) => void;
};

export type TablePlayer = PlayerOf<
  TableView,
  ClientEvent,
  ServerRejectReason,
  SeatNumber,
  PlayerAction
>;
export type RoulettePlayer = PlayerOf<
  RouletteView,
  RouletteEvent,
  RouletteReason,
  RouletteSeat,
  RouletteAction
>;

/** A signed-in player's socket at a blackjack table, its snapshot already read. */
export function joinTable(
  cookie: string,
  table = LOBBY_BLACKJACK,
): Promise<TablePlayer> {
  return joinGame(cookie, table);
}

/** The same at a roulette table. */
export function joinRoulette(
  cookie: string,
  table = LOBBY_ROULETTE,
): Promise<RoulettePlayer> {
  return joinGame(cookie, table);
}

async function joinGame<
  View extends AnyView,
  Event extends AnyEvent,
  Reason extends string,
  Seat extends number,
  Action extends GameAction,
>(
  cookie: string,
  table: string,
): Promise<PlayerOf<View, Event, Reason, Seat, Action>> {
  type Message = GameServerMessage<View, Event, Reason>;
  const socket = acceptSocket(await requestSocket({ cookie }, table));
  const received: Array<string> = [];
  const wallets: Array<PlayerWallet> = [];
  let latestSeq = 0;

  async function read(): Promise<Message | HostNotice> {
    const text = await socket.next();
    received.push(text);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the table's own message
    const message = JSON.parse(text) as Message | HostNotice;
    if (message.kind === "wallet") {
      wallets.push(message.wallet);
    }
    if (message.kind === "snapshot" || message.kind === "update") {
      latestSeq = message.view.seq;
    }
    return message;
  }

  async function next(): Promise<Message> {
    const message = await read();
    if (message.kind === "tableFull") {
      throw new Error("The table is full");
    }
    return message.kind === "wallet" || message.kind === "names"
      ? next()
      : message;
  }

  async function nextWallet(): Promise<PlayerWallet> {
    const message = await read();
    return message.kind === "wallet" ? message.wallet : nextWallet();
  }

  async function nextNames(): Promise<Names> {
    const message = await read();
    return message.kind === "names" ? message.names : nextNames();
  }

  async function until(eventType: string): Promise<Update<View, Event>> {
    const message = await next();
    if (message.kind === "rejected") {
      throw new Error(`Refused before ${eventType}: ${message.reason}`);
    }
    return message.kind === "update" &&
      message.events.some(({ type }) => type === eventType)
      ? message
      : until(eventType);
  }

  await next();
  return {
    socket,
    received,
    wallets,
    nextWallet,
    nextNames,
    next,
    until,
    seq: () => latestSeq,
    sit: (seat, seq = latestSeq) => {
      socket.send(JSON.stringify({ type: "sit", seat, seq }));
    },
    act: (seat, action, seq = latestSeq) => {
      socket.send(JSON.stringify({ type: "act", seat, seq, action }));
    },
  };
}
