import type { HostNotice } from "@aceface/engine";

import type { GameName } from "../../apiContract.ts";
import { readSeatedPlayers } from "../accounts/playerNames.ts";
import type { SeatedPlayer } from "../accounts/playerNames.ts";
import { readReportedWallet } from "../money.ts";
import { withClient } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";
import { walletOf } from "./outboxItems.ts";
import { RETRY_MS, spreadRetryDelay } from "./retries.ts";
import { hasLeftUnpaid, seatedTableSessions } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";
import { tellTables } from "./tellTables.ts";

export type ReportHost = {
  readonly name: string;
  /** Sends every socket the message for its user. */
  readonly broadcast: (messageFor: (userId: string) => string) => void;
  readonly isConnected: (userId: string) => boolean;
  /** Sends the player's own sockets the message. */
  readonly send: (userId: string, message: string) => void;
};

type ReportedRecord = Pick<
  TableRecord<unknown, number>,
  "tableSessions" | "pendingSit" | "outbox"
>;

type WalletRead = { readonly userId: string; readonly read: symbol };

export type SocketReports = {
  /** Tells a new socket its player's wallet and who's seated, from reads it shares with the others that arrive. */
  readonly greet: (userId: string) => void;
  readonly reportWallet: (userId: string) => Promise<void>;
  /** The same for several players, whose wallets one client reads in turn. */
  readonly reportWallets: (userIds: ReadonlyArray<string>) => void;
  /** Has the player's pages at other tables hear what this one did to their wallet. */
  readonly reportElsewhere: (userId: string) => void;
  readonly reportNames: () => Promise<void>;
};

/** Tells sockets what Postgres has. `save` replaces the table's record, so `currentRecord` is called again after every await. */
export function createSocketReports(
  { name: table, broadcast, isConnected, send }: ReportHost,
  game: GameName,
  currentRecord: () => ReportedRecord,
  logError: (
    log: string,
    error: unknown,
    details?: { readonly user: string },
  ) => void,
): SocketReports {
  /** The newest read of each player's wallet, the only one that's reported. */
  const walletReads = new Map<string, symbol>();
  /** The players one client reads the wallets of in turn, with the one it's reading first. */
  const walletQueue: Array<WalletRead> = [];
  let isReadingQueue = false;
  /** The newest read of the seated players' names, the only one that's sent, or null once it has been. */
  let namesRead: symbol | null = null;

  function greet(userId: string): void {
    queueWallet(userId);
    if (namesRead === null) {
      void reportNames();
    }
  }

  async function reportWallet(userId: string): Promise<void> {
    const newest = newWalletRead(userId);
    if (!isWanted(newest)) {
      return;
    }
    try {
      await withClient((client) => sendWallet(client, newest));
    } catch (error) {
      retryWallet(newest, error);
    }
  }

  function reportWallets(userIds: ReadonlyArray<string>): void {
    userIds.forEach(queueWallet);
  }

  function queueWallet(userId: string): void {
    const newest = newWalletRead(userId);
    if (!isWanted(newest)) {
      return;
    }
    walletQueue.push(newest);
    if (!isReadingQueue) {
      void readQueue();
    }
  }

  async function readQueue(): Promise<void> {
    isReadingQueue = true;
    try {
      await withClient(async (client) => {
        for (;;) {
          const [next] = walletQueue;
          if (next === undefined) {
            // Here and not once the client has ended, or a player queued in between would have no reader.
            isReadingQueue = false;
            return;
          }
          if (isWanted(next)) {
            await sendWallet(client, next);
          }
          walletQueue.shift();
        }
      });
    } catch (error) {
      // Nobody else is read on this client. After a timeout pg still waits for that answer, and the next query would time out behind it.
      isReadingQueue = false;
      for (const unread of walletQueue.splice(0).filter(isNewest)) {
        retryWallet(unread, error);
      }
    }
  }

  function newWalletRead(userId: string): WalletRead {
    const read = Symbol(userId);
    walletReads.set(userId, read);
    return { userId, read };
  }

  function isNewest({ userId, read }: WalletRead): boolean {
    return walletReads.get(userId) === read;
  }

  /** Forgets a read that has nothing to tell the player yet, or nobody to tell. */
  function isWanted(walletRead: WalletRead): boolean {
    const { userId } = walletRead;
    if (!isNewest(walletRead)) {
      return false;
    }
    if (isMoneyMoving(currentRecord(), userId) || !isConnected(userId)) {
      walletReads.delete(userId);
      return false;
    }
    return true;
  }

  async function sendWallet(
    client: Queryable,
    walletRead: WalletRead,
  ): Promise<void> {
    const { userId } = walletRead;
    const wallet = await readReportedWallet(client, userId, game);
    if (!isNewest(walletRead)) {
      return;
    }
    walletReads.delete(userId);
    if (wallet !== null && !isMoneyMoving(currentRecord(), userId)) {
      send(userId, encode({ kind: "wallet", wallet }));
    }
  }

  function retryWallet(walletRead: WalletRead, error: unknown): void {
    const { userId } = walletRead;
    logError("walletUnread", error, { user: userId });
    // Only in memory. If the object dies its sockets go too, and a new one gets a report.
    setTimeout(() => {
      if (isNewest(walletRead)) {
        queueWallet(userId);
      }
    }, spreadRetryDelay());
  }

  function reportElsewhere(userId: string): void {
    tellTables(userId, (other) => other.reportWallet(userId), table);
  }

  async function reportNames(): Promise<void> {
    const read = Symbol("names");
    namesRead = read;
    try {
      const userIds = seatedTableSessions(currentRecord().tableSessions).map(
        ({ userId }) => userId,
      );
      const players =
        userIds.length === 0
          ? new Map<string, SeatedPlayer>()
          : await withClient((client) =>
              readSeatedPlayers(client, userIds, game),
            );
      if (namesRead !== read) {
        return;
      }
      const message = encode({
        kind: "names",
        names: seatedTableSessions(currentRecord().tableSessions).flatMap(
          ({ seat, userId }) => {
            const player = players.get(userId);
            return player === undefined ? [] : [{ seat, ...player }];
          },
        ),
      });
      namesRead = null;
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

  return {
    greet,
    reportWallet,
    reportWallets,
    reportElsewhere,
    reportNames,
  };
}

/** Whether the wallet in Postgres is still to change by something the table has done, or by a hand the player left. */
function isMoneyMoving(record: ReportedRecord, userId: string): boolean {
  return (
    record.pendingSit?.userId === userId ||
    hasLeftUnpaid(record.tableSessions, userId) ||
    record.outbox.some(({ entry }) => walletOf(entry) === userId)
  );
}

function encode(notice: HostNotice): string {
  return JSON.stringify(notice);
}
