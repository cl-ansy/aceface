import { createRandomInt } from "@aceface/engine";
import type {
  GameAction,
  GameClientMessage,
  GameEvent,
  GameIntent,
  GameServerMessage,
  GameState,
  HostRefusal,
  Stamped,
  TableGame,
} from "@aceface/engine";

import type { GameName } from "../../apiContract.ts";
import {
  buyIn,
  openWallet,
  payoutEntry,
  refundBuyIn,
  seatMarkerEntry,
} from "../money.ts";
import type { LedgerSitting } from "../money.ts";
import { withClient } from "../postgres.ts";
import { areSeatsReported, nextAlarmAt, VACANT_MS } from "./alarmTime.ts";
import {
  capRounds,
  newItem,
  nextAttempt,
  sendEntries,
  walletOf,
} from "./outbox.ts";
import type { OutboxEntry, OutboxItem } from "./outbox.ts";
import { MAX_RETRY_MS, RETRY_MS, retryDelay } from "./retries.ts";
import {
  findSeated,
  isOwed,
  isPlaying,
  isSeatTaken,
  isSettling,
  movedPlayers,
  seatedSittings,
  seatsOf,
  sittingInRound,
  sittingsAfter,
} from "./sittings.ts";
import type { Sitting } from "./sittings.ts";
import { createSocketReports } from "./socketReports.ts";
import type { ReportHost } from "./socketReports.ts";
import { removeTable, saveSeatsTaken } from "./tableCodes.ts";
import { insertRecord, readRecord, updateRecord } from "./tableStorage.ts";
import type { PendingSit, TableRecord } from "./tableStorage.ts";
import { tellTables } from "./tellTables.ts";

/** How long a sit waits for Postgres to take the money, and as long again to give it back. */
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

export type TableHost = ReportHost & {
  readonly name: string;
  readonly storage: DurableObjectStorage;
  readonly hasSockets: () => boolean;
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
  Stored,
> = {
  readonly game: TableGame<
    State,
    Seat,
    Action,
    Event,
    View,
    ClientEvent,
    Reason,
    Stored
  >;
  /** As its rounds are recorded. */
  readonly gameName: GameName;
  readonly rules: State["rules"];
  /** Whether it's kept however long nobody comes. */
  readonly isPermanent: boolean;
};

type LogDetails = Readonly<
  Record<string, string | number | null | undefined | ReadonlyArray<string>>
>;

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

/** Opens the table in storage, or starts it from its config the first time. After that only the time limits and any rule the table was stored without come from the config, and the other rules are the stored ones. */
export function openHostedTable<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
  Stored,
>(
  host: TableHost,
  {
    game,
    gameName,
    rules,
    isPermanent,
  }: TableConfig<State, Seat, Action, Event, View, ClientEvent, Reason, Stored>,
): HostedTable {
  const { name, storage, broadcast, hasSockets, markMoved, deleteStorage } =
    host;

  type Refusal = Reason | HostRefusal;
  type Message = GameServerMessage<View, ClientEvent, Refusal>;
  type SentMessage =
    | Stamped<Extract<Message, { view: View }>>
    | Extract<Message, { kind: "rejected" }>;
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
  /** Set as the storage goes, so nothing that's still waiting for Postgres stores any more. */
  let isRemoved = false;
  let isReportingSeats = false;
  /** Tries since Postgres last took the seat count. */
  let seatReportAttempts = 0;
  /** When a seat count Postgres hasn't taken is sent again. */
  let seatReportRetryAt: number | null = null;
  const { reportWallet, reportNames } = createSocketReports(
    host,
    () => record,
    logError,
  );

  function storedRecord(): TableRecord<State, Seat> | null {
    const stored = readRecord<Stored, Seat>(storage.sql);
    return (
      stored && { ...stored, state: game.withTimeLimits(stored.state, rules) }
    );
  }

  function startRecord(): TableRecord<State, Seat> {
    const started: TableRecord<State, Seat> = {
      instanceId: crypto.randomUUID(),
      state: game.openTable(rules, Date.now(), randomInt),
      sittings: [],
      pendingSit: null,
      outbox: [],
      vacatedAt: isPermanent ? null : Date.now(),
      reportedSeats: 0,
    };
    insertRecord(storage.sql, name, started);
    return started;
  }

  function seatsTaken(): number {
    return seatedSittings(record.sittings).length;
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

  /** One alarm, for the game's deadline, for what Postgres still has to hear about or for the cleanup. */
  function setAlarm(): void {
    const now = Date.now();
    refundAt = record.pendingSit === null ? null : (refundAt ?? now + RETRY_MS);
    const alarmAt = nextAlarmAt(
      record,
      { refundAt, timerRetryAt, cleanupRetryAt, seatReportRetryAt },
      isPermanent,
      now,
    );
    void (alarmAt === null ? storage.deleteAlarm() : storage.setAlarm(alarmAt));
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

  /** Deletes a table nobody has come back to, here and in Postgres. A visit is in Postgres before its socket gets here, so Postgres decides. */
  async function removeIfUnused(vacatedAt: number): Promise<void> {
    if (isRemoving || !isUnused()) {
      return;
    }
    isRemoving = true;
    try {
      const isGone = await withClient((client) =>
        removeTable(client, name, vacatedAt),
      );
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
   * in order. Its count is unknown from before each write until its answer,
   * since one that fails can have landed. It can also land later, over a newer
   * count, which then stays until the next sit, leave or cleanup.
   */
  async function reportSeats(): Promise<void> {
    if (isReportingSeats) {
      return;
    }
    isReportingSeats = true;
    try {
      while (!areSeatsReported(record, isPermanent)) {
        const reportedSeats = seatsTaken();
        seatReportRetryAt = Date.now() + retryDelay(seatReportAttempts);
        seatReportAttempts += 1;
        save({ reportedSeats: null });
        await withClient((client) =>
          saveSeatsTaken(client, name, reportedSeats),
        );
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
    const result = game.applyIntent(
      record.state,
      intent,
      Date.now(),
      randomInt,
    );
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
        view: game.viewFor(state, seatsOf(record.sittings, viewerId)),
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
        players: result.seats.map(({ seat, wageredCents, netCents }) => {
          const { userId, ref } = sittingInRound(sittings, seat);
          return { seat, userId, sittingRef: ref, wageredCents, netCents };
        }),
        outcome: result.outcome,
        hands: result.hands,
        shoe: result.shoe,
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
    if (isSettling(record.sittings, userId)) {
      return "handUnsettled";
    }
    if (isSeatTaken(record.sittings, seat)) {
      return "seatTaken";
    }
    return record.pendingSit === null && !isOwed(record.sittings, userId)
      ? null
      : "tableBusy";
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
    // Whatever's in the wallet, so a player with no seat left to take costs Postgres nothing.
    const limit = game.sitRejection(
      record.state.rules,
      seatsOf(record.sittings, userId),
      Infinity,
    );
    if (limit !== null) {
      return limit;
    }
    if (isOwed(record.sittings, userId)) {
      await sendOutbox(({ entry }) => walletOf(entry) === userId);
    }
    const refusal = hostRefusal(sender, message);
    if (refusal !== null) {
      return refusal;
    }
    const { balanceCents, tableId } = await withClient((client) =>
      openWallet(client, userId),
    );
    // Another sit can have started, or come and gone, while Postgres answered.
    // Money at another table comes before an empty wallet, which is only its result.
    const reason =
      hostRefusal(sender, message) ??
      (tableId === null || tableId === name ? null : "handUnsettled") ??
      game.sitRejection(
        record.state.rules,
        seatsOf(record.sittings, userId),
        balanceCents,
      );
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
          withClient((client) => buyIn(client, ledgerSitting(pendingSit))),
          "Postgres took too long to answer a buy-in",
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
          "Postgres took too long to answer a refund",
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
      game.sitRejection(
        record.state.rules,
        seatsOf(record.sittings, userId),
        balanceCents,
      ) ??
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

  /** Leaves the sit pending when Postgres doesn't answer, and the alarm tries again. */
  async function refundPendingSit(pendingSit: PendingSit<Seat>): Promise<void> {
    try {
      await withClient((client) =>
        refundBuyIn(client, ledgerSitting(pendingSit)),
      );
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
   * player's entries land in order. What Postgres doesn't take waits for the
   * alarm, which is stored first, and what it never will is dropped. A sitting
   * goes once its `cashOut` is one or the other.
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
    const { recorded, refused, failures, batchError } = await sendEntries(
      { game: gameName, rules: record.state.rules },
      sent.map(({ entry }) => entry),
    );
    if (batchError !== null) {
      logError("outboxBatchFailed", batchError, { entries: sent.length });
    }
    for (const { entry, error } of failures) {
      logError("outboxEntryFailed", error, entryDetails(entry));
    }
    for (const { entry, error } of refused) {
      logError("outboxEntryDropped", error, {
        ...entryDetails(entry),
        ...movedCents(entry),
      });
    }
    const done = [...recorded, ...refused.map(({ entry }) => entry)];
    const endedRefs = new Set(
      done.flatMap(({ kind, ref }) => (kind === "cashOut" ? [ref] : [])),
    );
    save({
      outbox: record.outbox.filter(({ entry }) => !done.includes(entry)),
      sittings: record.sittings.filter(({ ref }) => !endedRefs.has(ref)),
    });
    for (const userId of new Set(done.map(walletOf))) {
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
    tellTables(userId, (table) => table.reportWallet(userId), name);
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
    if (!seatsOf(record.sittings, userId).includes(seat)) {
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
      if (record.state.nextDeadline?.id === deadline.id) {
        throw new Error("The table's timer ran out and is still set");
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
      return isPlaying(record.sittings, userId);
    },
    snapshot(userId) {
      return encode({
        kind: "snapshot",
        view: game.viewFor(record.state, seatsOf(record.sittings, userId)),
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
      const sitting = findSeated(record.sittings, { ref, userId });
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
      const debt = seatMarkerEntry(ledgerSitting(sitting), key);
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
      // Stored before Postgres is asked, so nothing is lost if the object dies waiting for it.
      setAlarm();
      // Not awaited. The next alarm waits for this one, and a turn can't wait for a slow Postgres.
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

/** Whose entry it is and which one, for a log line. Never its amounts or a round's cards. */
function entryDetails(entry: OutboxEntry): LogDetails {
  return { user: walletOf(entry), ref: entry.ref, kind: entry.kind };
}

/** What a dropped movement was worth, so it can be put right by hand. */
function movedCents(entry: OutboxEntry): LogDetails {
  return entry.kind === "round"
    ? {}
    : {
        balanceChangeCents: entry.balanceChangeCents,
        debtChangeCents: entry.debtChangeCents,
      };
}

function isUnsent({ attempts }: OutboxItem): boolean {
  return attempts === 0;
}

/** What Postgres answers, or an error once a sit has waited long enough for it. */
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
