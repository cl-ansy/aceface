import { createRandomInt, shuffleCards } from "@aceface/engine";
import type {
  CardName,
  GameAction,
  GameClientMessage,
  GameEvent,
  GameIntent,
  GameServerMessage,
  GameState,
  HostRefusal,
  TableGame,
} from "@aceface/engine";

import {
  buyIn,
  openWallet,
  recordEntries,
  refundBuyIn,
  seatMarkerEntry,
} from "./money.ts";
import type { LedgerSitting } from "./money.ts";
import { sittingsAfter } from "./sittings.ts";
import { insertRecord, readRecord, updateRecord } from "./tableStorage.ts";
import type { PendingSit, TableRecord } from "./tableStorage.ts";

export const RETRY_MS = 5000;

export type SeatMarkerResult =
  | { readonly ok: true; readonly applied: boolean }
  | { readonly ok: false; readonly reason: "notBroke" };

/** A table at play, with its game's own types kept inside. */
export type HostedTable = {
  /** Whether the player holds a seat or has a hand still in the round. Everyone else is a viewer. */
  readonly isPlaying: (userId: string) => boolean;
  /** The first message a new socket gets. */
  readonly snapshot: (userId: string) => string;
  /** Acts on a socket's message, and replies to that socket alone when it's refused. */
  readonly receive: (
    userId: string,
    message: string | ArrayBuffer,
    reply: (message: string) => void,
  ) => Promise<void>;
  readonly takeMarker: (
    userId: string,
    key: string,
  ) => Promise<SeatMarkerResult>;
  readonly alarm: () => Promise<void>;
};

export type TableHost = {
  readonly name: string;
  readonly storage: DurableObjectStorage;
  readonly db: D1Database;
  /** Sends every socket the message for its user. */
  readonly broadcast: (messageFor: (userId: string) => string) => void;
};

type TableConfig<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
> = {
  readonly game: TableGame<
    State,
    Seat,
    Action,
    Event,
    View,
    ClientEvent,
    Reason
  >;
  readonly rules: State["rules"];
};

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

function shuffle(cards: ReadonlyArray<CardName>): ReadonlyArray<CardName> {
  return shuffleCards(cards, randomInt);
}

/** Opens the table in storage, or starts it from its config the first time. After that the rules are the stored ones. */
export function openHostedTable<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
>(
  { name, storage, db, broadcast }: TableHost,
  {
    game,
    rules,
  }: TableConfig<State, Seat, Action, Event, View, ClientEvent, Reason>,
): HostedTable {
  type Refusal = Reason | HostRefusal;
  type Message = GameServerMessage<View, ClientEvent, Refusal>;

  let record = readRecord<State, Seat>(storage.sql) ?? startRecord();
  /** Set while this instance is seating someone, so the alarm leaves their buy-in to it. */
  let isSeating = false;
  let retryAt: number | null = null;

  function startRecord(): TableRecord<State, Seat> {
    const started: TableRecord<State, Seat> = {
      state: game.openTable(rules, Date.now(), shuffle),
      sittings: [],
      pendingSit: null,
      outbox: [],
    };
    insertRecord(storage.sql, name, started);
    return started;
  }

  function seatsOf(userId: string): ReadonlyArray<Seat> {
    return record.sittings
      .filter(
        (sitting) => sitting.userId === userId && sitting.status === "seated",
      )
      .map(({ seat }) => seat);
  }

  /** Stores the change with the alarm it needs. Nothing leaves the object until both are on disk. */
  function save(changes: Partial<TableRecord<State, Seat>>): void {
    const next = { ...record, ...changes };
    updateRecord(storage.sql, next);
    record = next;
    setAlarm();
  }

  /** One alarm, for the game's deadline or for money D1 still has to hear about. */
  function setAlarm(): void {
    const owesD1 = record.pendingSit !== null || record.outbox.length > 0;
    retryAt = owesD1 ? (retryAt ?? Date.now() + RETRY_MS) : null;
    const times = [record.state.nextDeadline?.at ?? null, retryAt].filter(
      (time) => time !== null,
    );
    void (times.length === 0
      ? storage.deleteAlarm()
      : storage.setAlarm(Math.min(...times)));
  }

  /** Runs an intent and tells everyone, or gives the reason it was refused. */
  function run(
    intent: GameIntent<Seat, Action>,
    changes: Partial<TableRecord<State, Seat>> = {},
  ): Reason | null {
    const result = game.applyIntent(record.state, intent, Date.now(), shuffle);
    if (result.kind === "rejected") {
      return result.reason;
    }
    const { state, events } = result;
    if (state === record.state) {
      return null;
    }
    save({
      ...changes,
      state,
      sittings: sittingsAfter(
        changes.sittings ?? record.sittings,
        events.map(game.walletChange).filter((change) => change !== null),
        state.round?.departedSeats ?? [],
      ),
    });
    const clientEvents = events.map(game.redactEvent);
    broadcast((userId) =>
      encode({
        kind: "update",
        view: game.viewFor(state, seatsOf(userId)),
        events: clientEvents,
      }),
    );
    return null;
  }

  function hostRefusal(userId: string, seat: Seat): HostRefusal | null {
    if (
      record.sittings.some(
        (sitting) => sitting.userId === userId && sitting.status === "settling",
      )
    ) {
      return "handUnsettled";
    }
    if (
      record.sittings.some(
        (sitting) => sitting.seat === seat && sitting.status === "seated",
      )
    ) {
      return "seatTaken";
    }
    return record.pendingSit === null ? null : "tableBusy";
  }

  /** Why the player isn't sitting, or null once they are. */
  async function sit(userId: string, seat: Seat): Promise<Refusal | null> {
    const refusal = hostRefusal(userId, seat);
    if (refusal !== null) {
      return refusal;
    }
    const { balanceCents } = await openWallet(db, userId);
    // Another sit can have started while D1 answered.
    const reason =
      hostRefusal(userId, seat) ??
      game.sitRejection(record.state.rules, seatsOf(userId), balanceCents);
    if (reason !== null) {
      return reason;
    }
    const pendingSit = { ref: crypto.randomUUID(), seat, userId };
    isSeating = true;
    try {
      save({ pendingSit });
      return await seatPlayer(pendingSit);
    } finally {
      isSeating = false;
    }
  }

  /** Moves the wallet to the seat, or puts back whatever left it. */
  async function seatPlayer(
    pendingSit: PendingSit<Seat>,
  ): Promise<Refusal | null> {
    let reason: Refusal | null = "tableBusy";
    try {
      reason = join(pendingSit, await buyIn(db, ledgerSitting(pendingSit)));
    } catch (error) {
      console.error(error);
    }
    if (record.pendingSit === pendingSit) {
      await refundPendingSit(pendingSit);
    }
    return reason;
  }

  function join(
    { ref, seat, userId }: PendingSit<Seat>,
    balanceCents: number | null,
  ): Refusal | null {
    if (balanceCents === null) {
      return "tableBusy";
    }
    // The wallet can have changed since it was read.
    return (
      game.sitRejection(record.state.rules, seatsOf(userId), balanceCents) ??
      run(
        { type: "join", seat, balanceCents },
        {
          pendingSit: null,
          sittings: [
            ...record.sittings,
            { ref, seat, userId, status: "seated", owedCents: 0 },
          ],
        },
      )
    );
  }

  function ledgerSitting({ ref, userId }: PendingSit<Seat>): LedgerSitting {
    return { userId, tableId: name, ref };
  }

  /** Leaves the sit pending when D1 doesn't answer, and the alarm tries again. */
  async function refundPendingSit(pendingSit: PendingSit<Seat>): Promise<void> {
    try {
      await refundBuyIn(db, ledgerSitting(pendingSit));
      save({ pendingSit: null });
    } catch (error) {
      console.error(error);
    }
  }

  /** Keeps what D1 didn't take, and the alarm tries again. */
  async function sendOutbox(): Promise<void> {
    const sent = record.outbox;
    if (sent.length === 0) {
      return;
    }
    try {
      await recordEntries(db, sent);
      save({ outbox: record.outbox.filter((entry) => !sent.includes(entry)) });
    } catch (error) {
      console.error(error);
    }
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

  /** Why the message was refused, or null when it was carried out. */
  async function answer(
    userId: string,
    message: GameClientMessage<Seat, Action>,
  ): Promise<Refusal | null> {
    const { seat } = message;
    if (message.type === "act") {
      return seatsOf(userId).includes(seat)
        ? run({ ...message.action, seat })
        : "notSeated";
    }
    return sit(userId, seat);
  }

  function encode(message: Message): string {
    return JSON.stringify(message);
  }

  /** Whether the deadline is dealt with, or isn't due yet. */
  function expireDeadline(): boolean {
    const deadline = record.state.nextDeadline;
    if (deadline === null || deadline.at > Date.now()) {
      return true;
    }
    try {
      const reason = run({ type: "timerExpired", deadlineId: deadline.id });
      if (reason !== null) {
        throw new Error(`The table refused its own timer: ${reason}`);
      }
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  return {
    isPlaying(userId) {
      return record.sittings.some(
        (sitting) => sitting.userId === userId && sitting.status !== "owed",
      );
    },
    snapshot(userId) {
      return encode({
        kind: "snapshot",
        view: game.viewFor(record.state, seatsOf(userId)),
      });
    },
    async receive(userId, text, reply) {
      const message = parse(text);
      if (message === null) {
        console.info(JSON.stringify({ log: "invalidMessage", table: name }));
        return;
      }
      const reason = await answer(userId, message);
      if (reason !== null) {
        reply(encode({ kind: "rejected", reason }));
      }
    },
    async takeMarker(userId, key) {
      if (
        record.outbox.some(
          (entry) => entry.userId === userId && entry.ref === key,
        )
      ) {
        return { ok: true, applied: false };
      }
      const seat = seatsOf(userId).find((held) =>
        game.canTakeMarker(record.state, held),
      );
      if (seat === undefined) {
        return { ok: false, reason: "notBroke" };
      }
      const debt = seatMarkerEntry(userId, key);
      const reason = run(
        { type: "credit", seat, amountCents: debt.debtChangeCents },
        { outbox: [...record.outbox, debt] },
      );
      if (reason !== null) {
        return { ok: false, reason: "notBroke" };
      }
      await sendOutbox();
      return { ok: true, applied: true };
    },
    async alarm() {
      retryAt = null;
      // First, so a slow D1 never holds up a turn.
      const isDeadlineDone = expireDeadline();
      if (record.pendingSit !== null && !isSeating) {
        await refundPendingSit(record.pendingSit);
      }
      await sendOutbox();
      if (isDeadlineDone) {
        setAlarm();
      } else {
        await storage.setAlarm(Date.now() + RETRY_MS);
      }
    },
  };
}
