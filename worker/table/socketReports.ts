import type { HostNotice } from "@aceface/engine";

import { readNames } from "../accounts/playerNames.ts";
import { readWallet } from "../money.ts";
import { withClient } from "../postgres.ts";
import { walletOf } from "./outboxItems.ts";
import { RETRY_MS } from "./retries.ts";
import { hasLeftUnpaid, seatedSittings } from "./sittings.ts";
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
  "sittings" | "pendingSit" | "outbox"
>;

export type SocketReports = {
  readonly reportWallet: (userId: string) => Promise<void>;
  /** Has the player's pages at other tables hear what this one did to their wallet. */
  readonly reportElsewhere: (userId: string) => void;
  readonly reportNames: () => Promise<void>;
};

/** Tells sockets what Postgres has. `save` replaces the table's record, so `currentRecord` is called again after every await. */
export function createSocketReports(
  { name: table, broadcast, isConnected, send }: ReportHost,
  currentRecord: () => ReportedRecord,
  logError: (
    log: string,
    error: unknown,
    details?: { readonly user: string },
  ) => void,
): SocketReports {
  /** The newest read of each player's wallet, the only one that's reported. */
  const walletReads = new Map<string, symbol>();
  /** The newest read of the seated players' names, the only one that's sent. */
  let namesRead: symbol | null = null;

  async function reportWallet(userId: string): Promise<void> {
    const read = Symbol(userId);
    walletReads.set(userId, read);
    if (isMoneyMoving(currentRecord(), userId) || !isConnected(userId)) {
      walletReads.delete(userId);
      return;
    }
    try {
      const wallet = await withClient((client) => readWallet(client, userId));
      if (walletReads.get(userId) !== read) {
        return;
      }
      walletReads.delete(userId);
      if (wallet !== null && !isMoneyMoving(currentRecord(), userId)) {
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

  function reportElsewhere(userId: string): void {
    tellTables(userId, (other) => other.reportWallet(userId), table);
  }

  async function reportNames(): Promise<void> {
    const read = Symbol("names");
    namesRead = read;
    try {
      const userIds = seatedSittings(currentRecord().sittings).map(
        ({ userId }) => userId,
      );
      const names =
        userIds.length === 0
          ? new Map<string, string>()
          : await withClient((client) => readNames(client, userIds));
      if (namesRead !== read) {
        return;
      }
      const message = encode({
        kind: "names",
        names: seatedSittings(currentRecord().sittings).flatMap(
          ({ seat, userId }) => {
            const name = names.get(userId);
            return name === undefined ? [] : [{ seat, name }];
          },
        ),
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

  return { reportWallet, reportElsewhere, reportNames };
}

/** Whether the wallet in Postgres is still to change by something the table has done, or by a hand the player left. */
function isMoneyMoving(record: ReportedRecord, userId: string): boolean {
  return (
    record.pendingSit?.userId === userId ||
    hasLeftUnpaid(record.sittings, userId) ||
    record.outbox.some(({ entry }) => walletOf(entry) === userId)
  );
}

function encode(notice: HostNotice): string {
  return JSON.stringify(notice);
}
