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
  payoutEntry,
  refundBuyIn,
  seatMarkerEntry,
} from "./money.ts";
import type { LedgerSitting } from "./money.ts";
import { sendEntries } from "./outbox.ts";
import type { OutboxEntry } from "./outbox.ts";
import { playerInRound, sittingsAfter } from "./sittings.ts";
import type { Sitting } from "./sittings.ts";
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
  /** Lends to the player in this sitting. A request for one that's over is too late. */
  readonly takeMarker: (
    sitting: LedgerSitting,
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

type LogDetails = Readonly<
  Record<string, string | number | null | undefined | ReadonlyArray<string>>
>;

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
      instanceId: crypto.randomUUID(),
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

  /** Runs an intent and tells everyone, or gives the reason it was refused. The user is null for a timer. */
  function run(
    intent: GameIntent<Seat, Action>,
    userId: string | null,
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
    const before = changes.sittings ?? record.sittings;
    const { sittings, payments } = sittingsAfter(
      before,
      events.map(game.walletChange).filter((change) => change !== null),
      state.round?.departedSeats ?? [],
    );
    save({
      ...changes,
      state,
      sittings,
      outbox: [
        ...(changes.outbox ?? record.outbox),
        ...payments.map(({ sitting, kind, cents }) =>
          payoutEntry(ledgerSitting(sitting), kind, cents),
        ),
        ...events.flatMap((event) => roundEntries(event, before)),
      ],
    });
    logInfo("applied", {
      user: userId,
      seat: "seat" in intent ? intent.seat : null,
      action: intent.type,
      events: events.map(({ type }) => type),
      firstSeq: events.at(0)?.seq,
      lastSeq: events.at(-1)?.seq,
    });
    const clientEvents = events.map(game.redactEvent);
    broadcast((viewerId) =>
      encode({
        kind: "update",
        view: game.viewFor(state, seatsOf(viewerId)),
        events: clientEvents,
      }),
    );
    return null;
  }

  function roundEntries(
    event: Event,
    sittings: ReadonlyArray<Sitting<Seat>>,
  ): ReadonlyArray<OutboxEntry> {
    const result = game.roundResult(event);
    if (result === null) {
      return [];
    }
    return [
      {
        kind: "round",
        ref: `${record.instanceId}:${event.seq}`,
        tableId: name,
        endedAtSeconds: Math.floor(Date.now() / 1000),
        summary: result.summary,
        players: result.seats.map(({ seat, netCents }) => ({
          seat,
          userId: playerInRound(sittings, seat),
          netCents,
        })),
      },
    ];
  }

  /** One line of JSON. Never pass it a card or the shoe's order. */
  function logInfo(log: string, details: LogDetails): void {
    console.info(JSON.stringify({ log, table: name, ...details }));
  }

  function logError(
    log: string,
    error: unknown,
    details: LogDetails = {},
  ): void {
    const cause = error instanceof Error ? error.stack : String(error);
    console.error(
      JSON.stringify({ log, table: name, ...details, error: cause }),
    );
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
    return record.pendingSit === null && !isOwed(userId) ? null : "tableBusy";
  }

  /** Whether money from the player's last sitting is still on its way to their wallet. */
  function isOwed(userId: string): boolean {
    return record.sittings.some(
      (sitting) => sitting.userId === userId && sitting.status === "owed",
    );
  }

  /** Why the player isn't sitting, or null once they are. */
  async function sit(userId: string, seat: Seat): Promise<Refusal | null> {
    try {
      return await takeSeat(userId, seat);
    } catch (error) {
      logError("sitFailed", error, { user: userId, seat });
      return "tableBusy";
    }
  }

  async function takeSeat(userId: string, seat: Seat): Promise<Refusal | null> {
    // Whatever's in the wallet, so a player with no seat left to take costs D1 nothing.
    const limit = game.sitRejection(
      record.state.rules,
      seatsOf(userId),
      Infinity,
    );
    if (limit !== null) {
      return limit;
    }
    if (isOwed(userId)) {
      await sendOutbox();
    }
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
      return join(pendingSit, await buyIn(db, ledgerSitting(pendingSit)));
    } finally {
      // Still pending when the join didn't happen, so whatever left the wallet goes back.
      if (record.pendingSit === pendingSit) {
        await refundPendingSit(pendingSit);
      }
      isSeating = false;
    }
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
      run({ type: "join", seat, balanceCents }, userId, {
        pendingSit: null,
        sittings: [
          ...record.sittings,
          { ref, seat, userId, status: "seated", owedCents: 0, markerKeys: [] },
        ],
      })
    );
  }

  function ledgerSitting({
    ref,
    userId,
  }: Pick<LedgerSitting, "ref" | "userId">): LedgerSitting {
    return { userId, tableId: name, ref };
  }

  /** Leaves the sit pending when D1 doesn't answer, and the alarm tries again. */
  async function refundPendingSit(pendingSit: PendingSit<Seat>): Promise<void> {
    try {
      await refundBuyIn(db, ledgerSitting(pendingSit));
      save({ pendingSit: null });
    } catch (error) {
      logError("refundFailed", error, {
        user: pendingSit.userId,
        ref: pendingSit.ref,
      });
    }
  }

  /** Keeps what D1 didn't take, and the alarm tries again. A sitting goes once D1 has its `cashOut`. */
  async function sendOutbox(): Promise<void> {
    if (record.outbox.length === 0) {
      return;
    }
    const { recorded, failures } = await sendEntries(db, record.outbox);
    for (const { entry, error } of failures) {
      logError("outboxEntryFailed", error, {
        user: entry.kind === "round" ? null : entry.userId,
        ref: entry.ref,
        kind: entry.kind,
      });
    }
    const endedRefs = new Set(
      recorded.filter(({ kind }) => kind === "cashOut").map(({ ref }) => ref),
    );
    save({
      outbox: record.outbox.filter((entry) => !recorded.includes(entry)),
      sittings: record.sittings.filter(({ ref }) => !endedRefs.has(ref)),
    });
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
        ? run({ ...message.action, seat }, userId)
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
      const reason = run(
        { type: "timerExpired", deadlineId: deadline.id },
        null,
      );
      if (reason !== null) {
        throw new Error(`The table refused its own timer: ${reason}`);
      }
      return true;
    } catch (error) {
      logError("timerFailed", error);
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
        logInfo("invalidMessage", { user: userId });
        return;
      }
      const { outbox } = record;
      const reason = await answer(userId, message);
      if (reason !== null) {
        logInfo("rejected", {
          user: userId,
          seat: message.seat,
          action: message.type === "sit" ? "sit" : message.action.type,
          reason,
        });
        reply(encode({ kind: "rejected", reason }));
      }
      if (record.outbox.some((entry) => !outbox.includes(entry))) {
        await sendOutbox();
      }
    },
    async takeMarker({ userId, ref }, key) {
      const sitting = record.sittings.find(
        (held) =>
          held.ref === ref &&
          held.userId === userId &&
          held.status === "seated",
      );
      if (sitting?.markerKeys.includes(key) === true) {
        return { ok: true, applied: false };
      }
      if (
        sitting === undefined ||
        !game.canTakeMarker(record.state, sitting.seat)
      ) {
        logInfo("rejected", {
          user: userId,
          seat: sitting?.seat ?? null,
          action: "credit",
          reason: "notBroke",
        });
        return { ok: false, reason: "notBroke" };
      }
      const { seat } = sitting;
      const debt = seatMarkerEntry(userId, key);
      const reason = run(
        { type: "credit", seat, amountCents: debt.debtChangeCents },
        userId,
        {
          outbox: [...record.outbox, debt],
          sittings: record.sittings.map((held) =>
            held === sitting
              ? { ...held, markerKeys: [...held.markerKeys, key] }
              : held,
          ),
        },
      );
      if (reason !== null) {
        logError("creditRefused", reason, { user: userId, seat });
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
