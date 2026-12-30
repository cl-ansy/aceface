import { MARKER_CENTS } from "@aceface/engine";

import type { LedgerEntry, LedgerTableSession } from "./money.ts";

/** The ledger's table code for money that moves at no table. */
export const NO_TABLE = "wallet";

/** A marker lent at a seat: the chips are already there, so only the debt moves. */
export function seatMarkerEntry(
  tableSession: LedgerTableSession,
  key: string,
): LedgerEntry {
  return {
    userId: tableSession.userId,
    tableId: NO_TABLE,
    ref: key,
    kind: "marker",
    balanceChangeCents: 0,
    debtChangeCents: MARKER_CENTS,
    tableSessionId: tableSession.ref,
  };
}

/** Money a table pays a player who left it. */
export function payoutEntry(
  tableSession: LedgerTableSession,
  kind: "earlyCashOut" | "cashOut",
  cents: number,
): LedgerEntry {
  return {
    ...tableSession,
    kind,
    balanceChangeCents: cents,
    debtChangeCents: 0,
  };
}
