import { createRandomInt, shuffleCards } from "@aceface/engine";
import type {
  CardName,
  GameAction,
  GameClientMessage,
  GameEvent,
  GameIntent,
  GameServerMessage,
  GameState,
  HostNotice,
  HostRefusal,
  Stamped,
  TableGame,
} from "@aceface/engine";

import {
  buyIn,
  openWallet,
  payoutEntry,
  readWallet,
  refundBuyIn,
  seatMarkerEntry,
} from "../money.ts";
import type { LedgerSitting } from "../money.ts";
import {
  capRounds,
  MAX_RETRY_MS,
  newItem,
  nextAttempt,
  RETRY_MS,
  retryDelay,
  sendEntries,
  walletOf,
} from "./outbox.ts";
import type { OutboxEntry, OutboxItem } from "./outbox.ts";
import { readNames } from "../accounts/playerNames.ts";
import { movedPlayers, playerInRound, sittingsAfter } from "./sittings.ts";
import type { Sitting } from "./sittings.ts";
import { removeTable, saveSeatsTaken } from "./tableCodes.ts";
import { insertRecord, readRecord, updateRecord } from "./tableStorage.ts";
import type { PendingSit, TableRecord } from "./tableStorage.ts";
import { tellTables } from "./tellTables.ts";

/** How long a table is kept after its last socket closes. */
export const VACANT_MS = 24 * 60 * 60 * 1000;
/** How long a sit waits for D1 to take the money, and as long again to give it back. */
export const SIT_ANSWER_MS = 3000;

export type SeatMarkerResult =
  | { readonly ok: true; readonly applied: boolean }
  | { readonly ok: false; readonly reason: "notBroke" };

/** The socket a message came in on. */
export type Sender = {
  readonly userId: string;
  readonly reply: (message: string) => void;
  /** The table's seq when the player last sat down or left with this socket open, or 0. */
  readonly movedSeq: () => number;
};

/** A table at play, with its game's own types kept inside. */
export type HostedTable = {
  /** Whether the player holds a seat or has a hand still in the round. Everyone else is a viewer. */
  readonly isPlaying: (userId: string) => boolean;
  /** The first message a new socket gets. */
  readonly snapshot: (userId: string) => string;
  /** Acts on a socket's message, and replies to that socket alone when it's refused. */
  readonly receive: (
    sender: Sender,
    message: string | ArrayBuffer,
  ) => Promise<void>;
  /** Lends to the player in this sitting. A request for one that's over is too late. */
  readonly takeMarker: (
    sitting: LedgerSitting,
    key: string,
  ) => Promise<SeatMarkerResult>;
  /**
   * Tells the player what's in their wallet, unless money of theirs is on its
   * way to or from it, or in a hand they left. They hear once that has landed.
   */
  readonly reportWallet: (userId: string) => Promise<void>;
  /** Tells every socket the name of whoever is in each seat. */
  readonly reportNames: () => Promise<void>;
  readonly seatsTaken: () => number;
  /** Notes whether anyone's left, as a socket opens or closes. */
  readonly socketsChanged: () => void;
  readonly alarm: () => void;
  /** Sets the alarm the stored table needs when it has none, as when every retry of the last one failed. */
  readonly restoreAlarm: () => Promise<void>;
};

export type TableHost = {
  readonly name: string;
  readonly storage: DurableObjectStorage;
  readonly db: D1Database;
  /** Sends every socket the message for its user. */
  readonly broadcast: (messageFor: (userId: string) => string) => void;
  readonly isConnected: (userId: string) => boolean;
  readonly hasSockets: () => boolean;
  /** Sends the player's own sockets the message. */
  readonly send: (userId: string, message: string) => void;
  /** Notes on each of the player's sockets that they've just sat down or left. */
  readonly markMoved: (userIds: ReadonlySet<string>, seq: number) => void;
  /** Deletes all the table has stored. This HostedTable is no use after it. */
  readonly deleteStorage: () => Promise<void>;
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
  /** Whether it's kept however long nobody comes. */
  readonly isPermanent: boolean;
};

type LogDetails = Readonly<
  Record<string, string | number | null | undefined | ReadonlyArray<string>>
>;

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

function shuffle(cards: ReadonlyArray<CardName>): ReadonlyArray<CardName> {
  return shuffleCards(cards, randomInt);
}

/** Opens the table in storage, or starts it from its config the first time. After that only the time limits come from the config, and the other rules are the stored ones. */
export function openHostedTable<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
>(
  {
    name,
    storage,
    db,
    broadcast,
    isConnected,
    hasSockets,
    send,
    markMoved,
    deleteStorage,
  }: TableHost,
  {
    game,
    rules,
    isPermanent,
  }: TableConfig<State, Seat, Action, Event, View, ClientEvent, Reason>,
): HostedTable {
  type Refusal = Reason | HostRefusal;
  type Message = GameServerMessage<View, ClientEvent, Refusal>;
  type SentMessage =
    | Stamped<Extract<Message, { view: View }>>
    | Extract<Message, { kind: "rejected" }>
    | HostNotice;
  type ClientMessage = GameClientMessage<Seat, Action>;
  type SitMessage = Extract<ClientMessage, { type: "sit" }>;
  type ActMessage = Extract<ClientMessage, { type: "act" }>;

  let record = storedRecord() ?? startRecord();
  /** Set while this instance is seating someone, so the alarm leaves their buy-in to it. */
  let isSeating = false;
  /** When a pending sit is refunded next. It keeps everyone else from sitting, so its wait never grows. */
  let refundAt: number | null = null;
  /** When a deadline that failed is tried again. */
  let timerRetryAt: number | null = null;
  /** When a cleanup that's due is tried again. */
  let cleanupRetryAt = 0;
  let isRemoving = false;
  /** Set as the storage goes, so nothing that's still waiting for D1 stores any more. */
  let isRemoved = false;
  let isReportingSeats = false;
  /** Tries since D1 last took the seat count. */
  let seatReportAttempts = 0;
  /** When a seat count D1 hasn't taken is sent again. */
  let seatReportRetryAt: number | null = null;
  /** The newest read of each player's wallet, the only one that's reported. */
  const walletReads = new Map<string, symbol>();
  /** The newest read of the seated players' names, the only one that's sent. */
  let namesRead: symbol | null = null;

  function storedRecord(): TableRecord<State, Seat> | null {
    const stored = readRecord<State, Seat>(storage.sql);
    return (
      stored && { ...stored, state: game.withTimeLimits(stored.state, rules) }
    );
  }

  function startRecord(): TableRecord<State, Seat> {
    const started: TableRecord<State, Seat> = {
      instanceId: crypto.randomUUID(),
      state: game.openTable(rules, Date.now(), shuffle),
      sittings: [],
      pendingSit: null,
      outbox: [],
      vacatedAt: isPermanent ? null : Date.now(),
      reportedSeats: 0,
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

  function seatedSittings(): ReadonlyArray<Sitting<Seat>> {
    return record.sittings.filter(({ status }) => status === "seated");
  }

  function seatsTaken(): number {
    return seatedSittings().length;
  }

  /** The permanent table has no row to report to. */
  function areSeatsReported(): boolean {
    return isPermanent || record.reportedSeats === seatsTaken();
  }

  /** Stores the change with the alarm it needs. Nothing leaves the object until both are on disk. Throws once the table is removed, or it would write over the one opened since. */
  function save(changes: Partial<TableRecord<State, Seat>>): void {
    if (isRemoved) {
      throw new Error("The table was removed");
    }
    const next = { ...record, ...changes };
    updateRecord(storage.sql, next);
    record = next;
    setAlarm();
  }

  /** One alarm, for the game's deadline, for what D1 still has to hear about or for the cleanup. */
  function setAlarm(): void {
    const deadline = record.state.nextDeadline;
    refundAt =
      record.pendingSit === null ? null : (refundAt ?? Date.now() + RETRY_MS);
    const times = [
      deadline === null ? null : Math.max(deadline.at, timerRetryAt ?? 0),
      refundAt,
      cleanupAt(),
      areSeatsReported() ? null : (seatReportRetryAt ?? Date.now() + RETRY_MS),
      ...record.outbox.map(({ dueAt }) => dueAt),
    ].filter((time) => time !== null);
    void (times.length === 0
      ? storage.deleteAlarm()
      : storage.setAlarm(Math.min(...times)));
  }

  /** Null for a table that's kept. With someone here it's a day from now, as a look at whether they still are. */
  function cleanupAt(): number | null {
    return isPermanent
      ? null
      : Math.max((record.vacatedAt ?? Date.now()) + VACANT_MS, cleanupRetryAt);
  }

  /** Each alarm calls it too, since a socket can go without a close, as in a deploy. */
  function socketsChanged(): void {
    if (isPermanent) {
      return;
    }
    const vacatedAt = hasSockets() ? null : (record.vacatedAt ?? Date.now());
    if (vacatedAt !== record.vacatedAt) {
      save({ vacatedAt });
    }
  }

  function isUnused(): boolean {
    return (
      !hasSockets() &&
      record.sittings.length === 0 &&
      record.pendingSit === null &&
      record.outbox.length === 0
    );
  }

  /** Deletes a table nobody has come back to, here and in D1. A visit is in D1 before its socket gets here, so D1 decides. */
  async function removeIfUnused(vacatedAt: number): Promise<void> {
    if (isRemoving || !isUnused()) {
      return;
    }
    isRemoving = true;
    try {
      const isGone = await removeTable(db, name, vacatedAt);
      if (!isUnused()) {
        return;
      }
      if (isGone) {
        isRemoved = true;
        await deleteStorage();
        logInfo("removed", {});
      } else {
        save({ vacatedAt: Date.now() });
      }
    } catch (error) {
      logError("removalFailed", error);
    } finally {
      isRemoving = false;
    }
  }

  /**
   * Has the lobby hear how many are seated, one write at a time, so counts land
   * in order. D1's count is unknown from before each write until its answer,
   * since one that fails can have landed. It can also land later, over a newer
   * count, which then stays until the next sit, leave or cleanup.
   */
  async function reportSeats(): Promise<void> {
    if (isReportingSeats) {
      return;
    }
    isReportingSeats = true;
    try {
      while (!areSeatsReported()) {
        const reportedSeats = seatsTaken();
        seatReportRetryAt = Date.now() + retryDelay(seatReportAttempts);
        seatReportAttempts += 1;
        save({ reportedSeats: null });
        await saveSeatsTaken(db, name, reportedSeats);
        if (isRemoved) {
          return;
        }
        seatReportAttempts = 0;
        seatReportRetryAt = null;
        save({ reportedSeats });
      }
    } catch (error) {
      logError("seatsUnreported", error);
    } finally {
      isReportingSeats = false;
    }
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
    const seatedBefore = record.sittings;
    const seatsTakenBefore = seatsTaken();
    const before = changes.sittings ?? record.sittings;
    const { sittings, payments } = sittingsAfter(
      before,
      events.map(game.walletChange).filter((change) => change !== null),
      state.round?.departedSeats ?? [],
    );
    const { kept, dropped } = capRounds([
      ...(changes.outbox ?? record.outbox),
      ...[
        ...payments.map(({ sitting, kind, cents }) =>
          payoutEntry(ledgerSitting(sitting), kind, cents),
        ),
        ...events.flatMap((event) => roundEntries(event, before)),
      ].map((entry) => newItem(entry, Date.now())),
    ]);
    save({ ...changes, state, sittings, outbox: kept });
    markMoved(movedPlayers(seatedBefore, sittings), state.seq);
    for (const { entry } of dropped) {
      logError("roundDropped", "Too many rounds are unsent", {
        ref: entry.ref,
      });
    }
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
        sentAt: Date.now(),
      }),
    );
    // Only for a change, or every action would send a count that's waiting to be tried again.
    if (seatsTaken() !== seatsTakenBefore) {
      void reportSeats();
      void reportNames();
    }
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

  function hostRefusal(
    { userId, movedSeq }: Sender,
    { seat, seq }: SitMessage,
  ): HostRefusal | null {
    if (seq < movedSeq()) {
      return "tooLate";
    }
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
  async function sit(
    sender: Sender,
    message: SitMessage,
  ): Promise<Refusal | null> {
    try {
      return await takeSeat(sender, message);
    } catch (error) {
      logError("sitFailed", error, {
        user: sender.userId,
        seat: message.seat,
      });
      return "tableBusy";
    }
  }

  async function takeSeat(
    sender: Sender,
    message: SitMessage,
  ): Promise<Refusal | null> {
    const { userId } = sender;
    const { seat } = message;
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
      await sendOutbox(({ entry }) => walletOf(entry) === userId);
    }
    const refusal = hostRefusal(sender, message);
    if (refusal !== null) {
      return refusal;
    }
    const { balanceCents, tableId } = await openWallet(db, userId);
    // Another sit can have started, or come and gone, while D1 answered.
    // Money at another table comes before an empty wallet, which is only its result.
    const reason =
      hostRefusal(sender, message) ??
      (tableId === null || tableId === name ? null : "handUnsettled") ??
      game.sitRejection(record.state.rules, seatsOf(userId), balanceCents);
    if (reason !== null) {
      return reason;
    }
    const pendingSit = { ref: crypto.randomUUID(), seat, userId };
    isSeating = true;
    try {
      save({ pendingSit });
      return join(
        pendingSit,
        await answerInTime(
          buyIn(db, ledgerSitting(pendingSit)),
          "D1 took too long to answer a buy-in",
        ),
      );
    } finally {
      // Before the refund, so the alarm can send another while this one hangs.
      isSeating = false;
      // Still pending when the join didn't happen, so whatever left the wallet goes back.
      if (record.pendingSit === pendingSit) {
        // Only the player stops waiting. A refund that lands late still ends the pending sit.
        await answerInTime(
          refundPendingSit(pendingSit),
          "D1 took too long to answer a refund",
        );
      } else {
        void reportWallet(userId);
        reportElsewhere(userId);
      }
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
      // Another try can have finished first, and someone else be sitting down.
      if (record.pendingSit === pendingSit) {
        save({ pendingSit: null });
      }
      void reportWallet(pendingSit.userId);
      reportElsewhere(pendingSit.userId);
    } catch (error) {
      logError("refundFailed", error, {
        user: pendingSit.userId,
        ref: pendingSit.ref,
      });
    }
  }

  /**
   * Sends what's wanted with everything else for the same wallets, since a
   * player's entries land in order. What D1 doesn't take waits for the alarm,
   * which is stored first. A sitting goes once D1 has its `cashOut`.
   */
  async function sendOutbox(
    isWanted: (item: OutboxItem) => boolean,
  ): Promise<void> {
    const wanted = record.outbox.filter(isWanted);
    if (wanted.length === 0) {
      return;
    }
    const wallets = new Set(wanted.map(({ entry }) => walletOf(entry)));
    const sent = record.outbox.filter(
      (item) =>
        wanted.includes(item) ||
        (walletOf(item.entry) !== null && wallets.has(walletOf(item.entry))),
    );
    save({
      outbox: record.outbox.map((item) =>
        sent.includes(item) ? nextAttempt(item, Date.now()) : item,
      ),
    });
    const { recorded, failures, batchError } = await sendEntries(
      db,
      sent.map(({ entry }) => entry),
    );
    if (batchError !== null) {
      logError("outboxBatchFailed", batchError, { entries: sent.length });
    }
    for (const { entry, error } of failures) {
      logError("outboxEntryFailed", error, {
        user: walletOf(entry),
        ref: entry.ref,
        kind: entry.kind,
      });
    }
    const endedRefs = new Set(
      recorded.filter(({ kind }) => kind === "cashOut").map(({ ref }) => ref),
    );
    save({
      outbox: record.outbox.filter(({ entry }) => !recorded.includes(entry)),
      sittings: record.sittings.filter(({ ref }) => !endedRefs.has(ref)),
    });
    for (const userId of new Set(recorded.map(walletOf))) {
      if (userId !== null) {
        void reportWallet(userId);
      }
    }
    for (const entry of recorded) {
      if (entry.kind === "cashOut") {
        reportElsewhere(entry.userId);
      }
    }
  }

  /** Has the player's pages at other tables hear what this one did to their wallet. */
  function reportElsewhere(userId: string): void {
    tellTables(db, userId, (table) => table.reportWallet(userId), name);
  }

  /** Whether the wallet in D1 is still to change by something the table has done, or by a hand the player left. */
  function isMoneyMoving(userId: string): boolean {
    return (
      record.pendingSit?.userId === userId ||
      record.sittings.some(
        (sitting) => sitting.userId === userId && sitting.status !== "seated",
      ) ||
      record.outbox.some(({ entry }) => walletOf(entry) === userId)
    );
  }

  async function reportWallet(userId: string): Promise<void> {
    const read = Symbol(userId);
    walletReads.set(userId, read);
    if (isMoneyMoving(userId) || !isConnected(userId)) {
      walletReads.delete(userId);
      return;
    }
    try {
      const wallet = await readWallet(db, userId);
      if (walletReads.get(userId) !== read) {
        return;
      }
      walletReads.delete(userId);
      if (wallet !== null && !isMoneyMoving(userId)) {
        send(userId, encode({ kind: "wallet", wallet }));
      }
    } catch (error) {
      logError("walletUnread", error, { user: userId });
      // Only in memory. If the object dies its sockets go too, and a new one gets a report.
      setTimeout(() => {
        if (walletReads.get(userId) === read) {
          void reportWallet(userId);
        }
      }, RETRY_MS);
    }
  }

  async function reportNames(): Promise<void> {
    const read = Symbol("names");
    namesRead = read;
    try {
      const userIds = seatedSittings().map(({ userId }) => userId);
      const names =
        userIds.length === 0
          ? new Map<string, string>()
          : await readNames(db, userIds);
      if (namesRead !== read) {
        return;
      }
      const message = encode({
        kind: "names",
        names: seatedSittings().flatMap(({ seat, userId }) => {
          const name = names.get(userId);
          return name === undefined ? [] : [{ seat, name }];
        }),
      });
      broadcast(() => message);
    } catch (error) {
      logError("namesUnread", error);
      // Only in memory, as a wallet's is.
      setTimeout(() => {
        if (namesRead === read) {
          void reportNames();
        }
      }, RETRY_MS);
    }
  }

  /** Null for a seq the table hasn't reached too, which no view of its own has. */
  function parse(message: string | ArrayBuffer): ClientMessage | null {
    if (typeof message !== "string") {
      return null;
    }
    try {
      const parsed = game.clientMessageSchema.parse(JSON.parse(message));
      return parsed.seq <= record.state.seq ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Why the message was refused, or null when it was carried out. */
  function act(
    { userId, movedSeq }: Sender,
    { seat, seq, action }: ActMessage,
  ): Refusal | null {
    if (!seatsOf(userId).includes(seat)) {
      return "notSeated";
    }
    if (seq < movedSeq() || game.isLate(record.state, action, seq)) {
      return "tooLate";
    }
    try {
      return run({ ...action, seat }, userId);
    } catch (error) {
      logError("actionFailed", error, {
        user: userId,
        seat,
        action: action.type,
      });
      return "tableBusy";
    }
  }

  async function answer(
    sender: Sender,
    message: ClientMessage,
  ): Promise<Refusal | null> {
    return message.type === "act" ? act(sender, message) : sit(sender, message);
  }

  function encode(message: SentMessage): string {
    return JSON.stringify(message);
  }

  function expireDeadline(): void {
    timerRetryAt = null;
    const deadline = record.state.nextDeadline;
    if (deadline === null || deadline.at > Date.now()) {
      return;
    }
    try {
      const reason = run(
        { type: "timerExpired", deadlineId: deadline.id },
        null,
      );
      if (reason !== null) {
        throw new Error(`The table refused its own timer: ${reason}`);
      }
    } catch (error) {
      logError("timerFailed", error);
      timerRetryAt = Date.now() + RETRY_MS;
    }
  }

  return {
    reportWallet,
    reportNames,
    seatsTaken,
    socketsChanged,
    isPlaying(userId) {
      return record.sittings.some(
        (sitting) => sitting.userId === userId && sitting.status !== "owed",
      );
    },
    snapshot(userId) {
      return encode({
        kind: "snapshot",
        view: game.viewFor(record.state, seatsOf(userId)),
        sentAt: Date.now(),
      });
    },
    async receive(sender, text) {
      const { userId, reply } = sender;
      const message = parse(text);
      if (message === null) {
        logInfo("invalidMessage", { user: userId });
        return;
      }
      const reason = await answer(sender, message);
      if (reason !== null) {
        logInfo("rejected", {
          user: userId,
          seat: message.seat,
          action: message.type === "sit" ? "sit" : message.action.type,
          reason,
        });
        reply(encode({ kind: "rejected", reason }));
      }
      await sendOutbox(isUnsent);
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
          outbox: [...record.outbox, newItem(debt, Date.now())],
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
      await sendOutbox(isUnsent);
      return { ok: true, applied: true };
    },
    alarm() {
      expireDeadline();
      refundAt = null;
      socketsChanged();
      const { vacatedAt } = record;
      const isCleanupDue =
        vacatedAt !== null && Date.now() >= vacatedAt + VACANT_MS;
      if (isCleanupDue) {
        cleanupRetryAt = Date.now() + MAX_RETRY_MS;
      }
      const isSeatReportDue = Date.now() >= (seatReportRetryAt ?? 0);
      if (isSeatReportDue) {
        seatReportRetryAt = null;
      }
      // Stored before D1 is asked, so nothing is lost if the object dies waiting for it.
      setAlarm();
      // Not awaited. The next alarm waits for this one, and a turn can't wait for a slow D1.
      if (record.pendingSit !== null && !isSeating) {
        void refundPendingSit(record.pendingSit);
      }
      const now = Date.now();
      void sendOutbox((item) => isUnsent(item) || item.dueAt <= now).catch(
        (error: unknown) => {
          logError("outboxSendFailed", error);
        },
      );
      if (isSeatReportDue) {
        void reportSeats();
      }
      if (isCleanupDue) {
        void removeIfUnused(vacatedAt);
      }
    },
    async restoreAlarm() {
      try {
        if ((await storage.getAlarm()) === null) {
          setAlarm();
        }
      } catch (error) {
        logError("alarmNotRestored", error);
      }
    },
  };
}

function isUnsent({ attempts }: OutboxItem): boolean {
  return attempts === 0;
}

/** What D1 answers, or an error once a sit has waited long enough for it. */
async function answerInTime<Answer>(
  answer: Promise<Answer>,
  lateMessage: string,
): Promise<Answer> {
  const timeout = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    timeout.reject(new Error(lateMessage));
  }, SIT_ANSWER_MS);
  try {
    return await Promise.race([answer, timeout.promise]);
  } finally {
    clearTimeout(timer);
  }
}
