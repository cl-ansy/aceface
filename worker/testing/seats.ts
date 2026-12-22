import type { CardName } from "@aceface/engine";
import type {
  PlayerAction,
  SeatNumber,
  ServerMessage,
} from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";

import { acceptSocket, requestSocket } from "./socket.ts";
import type { TestSocket } from "./socket.ts";

export function mainTable() {
  return exports.TableObject.getByName("main");
}

/** Clears the main table, with a one-deck shoe that deals `shoeTop` first. */
export async function stackTable(
  shoeTop: ReadonlyArray<CardName>,
): Promise<void> {
  const state = seatedTable([], { rules: { deckCount: 1 }, shoeTop });
  await runInDurableObject(mainTable(), async (_, { storage }) => {
    storage.sql.exec(
      `UPDATE table_record
       SET instance_id = ?, state = ?, sittings = '[]', pending_sit = 'null', outbox = '[]'`,
      crypto.randomUUID(),
      JSON.stringify(state),
    );
    await storage.deleteAlarm();
  });
  await evictDurableObject(mainTable());
}

/** Deals `shoeTop` next at the main table, with its players still seated. */
export async function restack(shoeTop: ReadonlyArray<CardName>): Promise<void> {
  const { shoe } = seatedTable([], { rules: { deckCount: 1 }, shoeTop });
  await runInDurableObject(mainTable(), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET state = json_set(state, '$.shoe', json(?))",
      JSON.stringify(shoe),
    );
  });
  await evictDurableObject(mainTable());
}

type Update = Extract<ServerMessage, { kind: "update" }>;

export type TablePlayer = {
  readonly socket: TestSocket;
  /** Everything the socket has received so far, as sent. */
  readonly received: ReadonlyArray<string>;
  readonly next: () => Promise<ServerMessage>;
  /** Reads on to the update with this event. */
  readonly until: (eventType: string) => Promise<Update>;
  /** The seq of the last view the test has read, which `sit` and `act` send unless they're given another. */
  readonly seq: () => number;
  readonly sit: (seat: SeatNumber, seq?: number) => void;
  readonly act: (seat: SeatNumber, action: PlayerAction, seq?: number) => void;
};

/** A signed-in player's socket at the main table, its snapshot already read. */
export async function joinTable(cookie: string): Promise<TablePlayer> {
  const socket = acceptSocket(await requestSocket({ cookie }));
  const received: Array<string> = [];
  let latestSeq = 0;

  async function next(): Promise<ServerMessage> {
    const text = await socket.next();
    received.push(text);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the table's own message
    const message = JSON.parse(text) as ServerMessage;
    if (message.kind !== "rejected") {
      latestSeq = message.view.seq;
    }
    return message;
  }

  async function until(eventType: string): Promise<Update> {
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
