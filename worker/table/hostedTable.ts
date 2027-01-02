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

import { parseLobbyTable } from "../../apiContract.ts";
import type {
  GameName,
  TableReport,
  TableStanding,
} from "../../apiContract.ts";
import { seatMarkerEntry } from "../ledgerEntries.ts";
import type { LedgerTableSession } from "../money.ts";
import { nextAlarmAt } from "./alarmTime.ts";
import { createOutboxSender } from "./outbox.ts";
import { createLobbyReports } from "./lobbyReports.ts";
import type { LobbyReports } from "./lobbyReports.ts";
import { isUnsent, newItem, owedAfterIntent } from "./outboxItems.ts";
import { actionRefusal, isHeldBack } from "./refusals.ts";
import { RETRY_MS } from "./retries.ts";
import { createSeating } from "./seating.ts";
import { createSeatReports } from "./seatReports.ts";
import {
  findSeated,
  isPlaying,
  movedPlayers,
  seatedTableSessions,
  seatsOf,
} from "./tableSessions.ts";
import { createSocketReports } from "./socketReports.ts";
import type { ReportHost } from "./socketReports.ts";
import { createTableLog } from "./tableLog.ts";
import { insertRecord, readRecord, updateRecord } from "./tableStorage.ts";
import type { TableRecord } from "./tableStorage.ts";
import type { TableSummary } from "./tableSummaries.ts";
import { createVacancy } from "./vacancy.ts";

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
export type HostedTable = LobbyReports & {
  /** Whether the player holds a seat or has a hand still in the round. Everyone else is a viewer. */
  readonly isPlaying: (userId: string) => boolean;
  /** Whether the player has no money there and it's a permanent table or one that's closing or closed. Those take nobody new, so they can empty. */
  readonly isClosedTo: (userId: string) => boolean;
  /** The first message a new socket gets. */
  readonly snapshot: (userId: string) => string;
  /** Acts on a socket's message, and replies to that socket alone when it's refused. */
  readonly receive: (
    sender: Sender,
    message: string | ArrayBuffer,
  ) => Promise<void>;
  /** Lends to the player in this table session. A request for one that's over is too late. */
  readonly takeMarker: (
    tableSession: LedgerTableSession,
    key: string,
  ) => Promise<SeatMarkerResult>;
  /** Tells a new socket what Postgres has for it, on clients it shares with the others that arrive. */
  readonly greet: (userId: string) => void;
  /**
   * Tells the player what's in their wallet, unless money of theirs is on its
   * way to or from it, or in a hand they left. They hear once that has landed.
   */
  readonly reportWallet: (userId: string) => Promise<void>;
  /** Tells every socket the name of whoever is in each seat. */
  readonly reportNames: () => Promise<void>;
  /** How it is, for the admin page, without who's watching. It never has a card or the shoe. */
  readonly report: () => Omit<TableReport, "viewers">;
  /** Pauses it, opens it again or has the alarm close it. */
  readonly setStanding: (standing: Exclude<TableStanding, "closed">) => void;
  /** Has the player leave every seat they're in. Throws while they're sitting down, for the caller to try again. */
  readonly unseat: (userId: string) => void;
  /** Whether anyone has it open, or has money in it or on its way. */
  readonly isInUse: () => boolean;
  /** Notes whether anyone's left, as a socket opens or closes. */
  readonly socketsChanged: () => void;
  readonly alarm: () => void;
  /** Sets the alarm the stored table needs when it has none, as when every retry of the last one failed. */
  readonly restoreAlarm: () => Promise<void>;
};

export type TableHost = ReportHost & {
  readonly storage: DurableObjectStorage;
  readonly hasSockets: () => boolean;
  /** Notes on each of the player's sockets that they've just sat down or left. */
  readonly markMoved: (userIds: ReadonlySet<string>, seq: number) => void;
  /** Closes everyone's sockets. */
  readonly disconnect: () => void;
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
  /** What its lobby shows of it, from the view of someone with no seat. */
  readonly summaryOf: (view: View) => TableSummary;
  /** Whether it's kept however long nobody comes. */
  readonly isPermanent: boolean;
};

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
    summaryOf,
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
  type ActMessage = Extract<ClientMessage, { type: "act" }>;

  let record = storedRecord() ?? startRecord();
  /** When a deadline that failed is tried again. */
  let timerRetryAt: number | null = null;
  /** Set as the storage goes, so nothing that's still waiting for Postgres stores any more. */
  let isRemoved = false;
  const { logInfo, logError } = createTableLog(name);
  const core = {
    name,
    currentRecord: () => record,
    save,
    isRemoved: () => isRemoved,
    logInfo,
    logError,
  };
  // A lobby hears of its tables' seats through `tellLobby`.
  const hasSeatCount = !isPermanent && parseLobbyTable(name) === null;
  const seatReports = createSeatReports(core, hasSeatCount);
  const { tellLobby, tellLobbyAgain } = createLobbyReports(core, () =>
    summaryOf(game.viewFor(record.state, [])),
  );
  const vacancy = createVacancy(core, isPermanent, { hasSockets, remove });
  const reports = createSocketReports(
    host,
    gameName,
    core.currentRecord,
    logError,
  );
  const { greet, reportWallet, reportElsewhere, reportNames } = reports;
  const sendOutbox = createOutboxSender(core, gameName, reports);
  const seating = createSeating<Seat, Reason>(core, isPermanent, {
    sitRejection,
    run,
    sendOutbox,
    reportWallet,
    reportElsewhere,
  });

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
      tableSessions: [],
      pendingSit: null,
      outbox: [],
      vacatedAt: isPermanent ? null : Date.now(),
      reportedSeats: 0,
      standing: "open",
    };
    insertRecord(storage.sql, name, started);
    return started;
  }

  function seatsTaken(): number {
    return seatedTableSessions(record.tableSessions).length;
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

  async function remove(): Promise<void> {
    isRemoved = true;
    await deleteStorage();
  }

  /** One alarm, for the game's deadline, for what Postgres still has to hear about or for the cleanup. */
  function setAlarm(): void {
    const now = Date.now();
    const alarmAt = nextAlarmAt(
      record,
      {
        refundAt: seating.refundAt(now),
        timerRetryAt,
        cleanupRetryAt: vacancy.retryAt(),
        seatReportRetryAt: seatReports.retryAt(),
      },
      { isPermanent, hasSeatCount },
      now,
    );
    void (alarmAt === null ? storage.deleteAlarm() : storage.setAlarm(alarmAt));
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
    const seatedBefore = record.tableSessions;
    const seatsTakenBefore = seatsTaken();
    const { tableSessions, outbox, dropped } = owedAfterIntent(
      name,
      { ...record, ...changes },
      game,
      result,
      Date.now(),
    );
    save({ ...changes, state, tableSessions, outbox });
    markMoved(movedPlayers(seatedBefore, tableSessions), state.seq);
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
        view: game.viewFor(state, seatsOf(record.tableSessions, viewerId)),
        events: clientEvents,
        sentAt: Date.now(),
      }),
    );
    void tellLobby();
    // Only for a change, or every action would send a count that's waiting to be tried again.
    if (seatsTaken() !== seatsTakenBefore) {
      void seatReports.reportSeats();
      void reportNames();
    }
    return null;
  }

  function sitRejection(userId: string, walletCents: number): Reason | null {
    return game.sitRejection(
      record.state.rules,
      seatsOf(record.tableSessions, userId),
      walletCents,
    );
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
    const refusal = actionRefusal(
      record,
      { userId, movedSeq: movedSeq() },
      { seat, seq },
      game.isLate(record.state, action, seq),
    );
    if (refusal !== null) {
      return refusal;
    }
    if (isHeldBack(record, action)) {
      return "tableBusy";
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
    return message.type === "act"
      ? act(sender, message)
      : seating.sit(sender, message);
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

  /** Leaves the seat as its player would. */
  function leaveSeat(seat: Seat, userId: string): void {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an action of every game
    const leave = { type: "leave" } as Action;
    const reason = run({ ...leave, seat }, userId);
    if (reason !== null) {
      throw new Error(`The table refused a leave: ${reason}`);
    }
  }

  function unseat(userId: string): void {
    if (record.pendingSit?.userId === userId) {
      throw new Error("The player is sitting down");
    }
    for (const seat of seatsOf(record.tableSessions, userId)) {
      leaveSeat(seat, userId);
    }
    // Not awaited, since the alarm sends what Postgres doesn't take now.
    void sendOutbox(isUnsent).catch((error: unknown) => {
      logError("outboxSendFailed", error);
    });
  }

  function setStanding(standing: Exclude<TableStanding, "closed">): void {
    const isEnding =
      record.standing === "closing" || record.standing === "closed";
    if (standing === "closing" && isEnding) {
      void tellLobbyAgain();
      return;
    }
    save({ standing });
    void tellLobby();
  }

  /** Between rounds, has everyone leave a closing table, and ends it once Postgres has all it was owed. The next alarm goes on with what this one can't do. */
  function continueClosing(): void {
    if (record.standing !== "closing") {
      return;
    }
    try {
      // A leave can lock the bets of whoever is left, which starts a round.
      while (record.state.round === null) {
        const [tableSession] = seatedTableSessions(record.tableSessions);
        if (tableSession === undefined) {
          break;
        }
        leaveSeat(tableSession.seat, tableSession.userId);
      }
      const { tableSessions, pendingSit, outbox } = record;
      if (
        tableSessions.length === 0 &&
        pendingSit === null &&
        outbox.length === 0
      ) {
        save({ standing: "closed" });
        host.disconnect();
        void tellLobby();
      }
    } catch (error) {
      logError("closingFailed", error);
    }
  }

  return {
    greet,
    reportWallet,
    reportNames,
    tellLobby,
    tellLobbyAgain,
    setStanding,
    unseat,
    report: () => ({
      standing: record.standing,
      phase: summaryOf(game.viewFor(record.state, [])).phase,
      seatsTaken: seatsTaken(),
      owed: record.outbox.length,
      attempts: Math.max(0, ...record.outbox.map(({ attempts }) => attempts)),
    }),
    isInUse: () => !vacancy.isUnused(),
    socketsChanged: vacancy.socketsChanged,
    isPlaying(userId) {
      return isPlaying(record.tableSessions, userId);
    },
    isClosedTo(userId) {
      const { standing } = record;
      return (
        (isPermanent || standing === "closing" || standing === "closed") &&
        record.pendingSit?.userId !== userId &&
        !record.tableSessions.some(
          (tableSession) => tableSession.userId === userId,
        )
      );
    },
    snapshot(userId) {
      return encode({
        kind: "snapshot",
        view: game.viewFor(record.state, seatsOf(record.tableSessions, userId)),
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
      const tableSession = findSeated(record.tableSessions, { ref, userId });
      if (tableSession?.markerKeys.includes(key) === true) {
        return { ok: true, applied: false };
      }
      if (
        tableSession === undefined ||
        !game.canTakeMarker(record.state, tableSession.seat)
      ) {
        logInfo("rejected", {
          user: userId,
          seat: tableSession?.seat ?? null,
          action: "credit",
          reason: "notBroke",
        });
        return { ok: false, reason: "notBroke" };
      }
      const { seat } = tableSession;
      const debt = seatMarkerEntry({ userId, tableId: name, ref }, key);
      const reason = run(
        { type: "credit", seat, amountCents: debt.debtChangeCents },
        userId,
        {
          outbox: [...record.outbox, newItem(debt, Date.now())],
          tableSessions: record.tableSessions.map((held) =>
            held === tableSession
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
      continueClosing();
      seating.restartRefundWait();
      vacancy.socketsChanged();
      const vacatedAt = vacancy.takeDue();
      const isSeatReportDue = seatReports.takeDue();
      // Stored before Postgres is asked, so nothing is lost if the object dies waiting for it.
      setAlarm();
      // Not awaited. The next alarm waits for this one, and a turn can't wait for a slow Postgres.
      seating.refundPending();
      const now = Date.now();
      void sendOutbox((item) => isUnsent(item) || item.dueAt <= now).catch(
        (error: unknown) => {
          logError("outboxSendFailed", error);
        },
      );
      if (isSeatReportDue) {
        void seatReports.reportSeats();
      }
      if (vacatedAt !== null) {
        void vacancy.removeIfUnused(vacatedAt);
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
