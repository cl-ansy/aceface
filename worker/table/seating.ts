import type { GameClientMessage, HostRefusal } from "@aceface/engine";

import { buyIn, openWallet, refundBuyIn } from "../money.ts";
import type { LedgerTableSession } from "../money.ts";
import { withClient } from "../postgres.ts";
import type { Sender } from "./hostedTable.ts";
import { walletOf } from "./outboxItems.ts";
import type { OutboxItem } from "./outboxItems.ts";
import { sitRefusal } from "./refusals.ts";
import { RETRY_MS } from "./retries.ts";
import { isOwed } from "./tableSessions.ts";
import type { SocketReports } from "./socketReports.ts";
import type { PendingSit, TableCore, TableRecord } from "./tableStorage.ts";

/** How long a sit waits for Postgres to take the money, and as long again to give it back. */
export const SIT_ANSWER_MS = 3000;

type SitMessage<Seat extends number> = Extract<
  GameClientMessage<Seat, never>,
  { type: "sit" }
>;

type JoinIntent<Seat extends number> = {
  readonly type: "join";
  readonly seat: Seat;
  readonly balanceCents: number;
};

/** What the rest of the table does for a sit. */
type SeatingTable<Seat extends number, Reason extends string> = Pick<
  SocketReports,
  "reportWallet" | "reportElsewhere"
> & {
  /** Why the game won't let the player sit with this much in their wallet, or null. */
  readonly sitRejection: (userId: string, walletCents: number) => Reason | null;
  /** Runs the join and stores it with these changes, or gives the reason it was refused. */
  readonly run: (
    intent: JoinIntent<Seat>,
    userId: string,
    changes: Pick<TableRecord<unknown, Seat>, "pendingSit" | "tableSessions">,
  ) => Reason | null;
  readonly sendOutbox: (
    isWanted: (item: OutboxItem) => boolean,
  ) => Promise<void>;
};

export type Seating<Seat extends number, Reason extends string> = {
  /** Why the player isn't sitting, or null once they are. */
  readonly sit: (
    sender: Sender,
    message: SitMessage<Seat>,
  ) => Promise<Reason | HostRefusal | null>;
  /** When the pending sit is refunded, or null with none. The first to ask sets it, and it stays until `restartRefundWait`. */
  readonly refundAt: (now: number) => number | null;
  readonly restartRefundWait: () => void;
  /** Refunds a pending sit that nothing is still seating. */
  readonly refundPending: () => void;
};

/** Takes a player's wallet to a seat, or gives it back when they can't have the seat. */
export function createSeating<Seat extends number, Reason extends string>(
  {
    name,
    currentRecord,
    save,
    logError,
  }: TableCore<unknown, Seat, "pendingSit">,
  isPermanent: boolean,
  {
    sitRejection,
    run,
    sendOutbox,
    reportWallet,
    reportElsewhere,
  }: SeatingTable<Seat, Reason>,
): Seating<Seat, Reason> {
  type Refusal = Reason | HostRefusal;

  /** Set while this instance is seating someone, so the alarm leaves their buy-in to it. */
  let isSeating = false;
  /** When a pending sit is refunded next. It keeps everyone else from sitting, so its wait never grows. */
  let refundAt: number | null = null;

  async function sit(
    sender: Sender,
    message: SitMessage<Seat>,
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
    message: SitMessage<Seat>,
  ): Promise<Refusal | null> {
    const { userId } = sender;
    const { seat } = message;
    // Whatever's in the wallet, so a player with no seat left to take costs Postgres nothing.
    const limit = sitRejection(userId, Infinity);
    if (limit !== null) {
      return limit;
    }
    if (isOwed(currentRecord().tableSessions, userId)) {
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
      sitRejection(userId, balanceCents);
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
          withClient((client) => buyIn(client, ledgerTableSession(pendingSit))),
          "Postgres took too long to answer a buy-in",
        ),
      );
    } finally {
      // Before the refund, so the alarm can send another while this one hangs.
      isSeating = false;
      // Still pending when the join didn't happen, so whatever left the wallet goes back.
      if (currentRecord().pendingSit === pendingSit) {
        // Only the player stops waiting. A refund that lands late still ends the pending sit.
        await answerInTime(
          refund(pendingSit),
          "Postgres took too long to answer a refund",
        );
      } else {
        void reportWallet(userId);
        reportElsewhere(userId);
      }
    }
  }

  function hostRefusal(
    { userId, movedSeq }: Sender,
    message: SitMessage<Seat>,
  ): HostRefusal | null {
    const record = currentRecord();
    // A permanent table seats nobody new, not even a player who has just left it.
    return (
      sitRefusal(record, { userId, movedSeq: movedSeq() }, message) ??
      (isPermanent || record.standing !== "open" ? "tableBusy" : null)
    );
  }

  function join(
    { ref, seat, userId }: PendingSit<Seat>,
    balanceCents: number | null,
  ): Refusal | null {
    // It can have been paused or closed while the buy-in was on its way.
    if (balanceCents === null || currentRecord().standing !== "open") {
      return "tableBusy";
    }
    // The wallet can have changed since it was read.
    return (
      sitRejection(userId, balanceCents) ??
      run({ type: "join", seat, balanceCents }, userId, {
        pendingSit: null,
        tableSessions: [
          ...currentRecord().tableSessions,
          { ref, seat, userId, status: "seated", owedCents: 0, markerKeys: [] },
        ],
      })
    );
  }

  /** Leaves the sit pending when Postgres doesn't answer, and the alarm tries again. */
  async function refund(pendingSit: PendingSit<Seat>): Promise<void> {
    try {
      await withClient((client) =>
        refundBuyIn(client, ledgerTableSession(pendingSit)),
      );
      // Another try can have finished first, and someone else be sitting down.
      if (currentRecord().pendingSit === pendingSit) {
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

  function ledgerTableSession({
    ref,
    userId,
  }: PendingSit<Seat>): LedgerTableSession {
    return { userId, tableId: name, ref };
  }

  return {
    sit,
    refundAt(now) {
      refundAt =
        currentRecord().pendingSit === null
          ? null
          : (refundAt ?? now + RETRY_MS);
      return refundAt;
    },
    restartRefundWait() {
      refundAt = null;
    },
    refundPending() {
      const { pendingSit } = currentRecord();
      if (pendingSit !== null && !isSeating) {
        void refund(pendingSit);
      }
    },
  };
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
