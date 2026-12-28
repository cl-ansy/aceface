import { MARKER_CENTS } from "@aceface/engine";

import type { LedgerEntry, LedgerSitting } from "./money.ts";

/** The ledger's table code for money that moves at no table. */
export const NO_TABLE = "wallet";

/** A marker lent at a seat: the chips are already there, so only the debt moves. */
export function seatMarkerEntry(
  sitting: LedgerSitting,
  key: string,
): LedgerEntry {
  return {
    userId: sitting.userId,
    tableId: NO_TABLE,
    ref: key,
    kind: "marker",
    balanceChangeCents: 0,
    debtChangeCents: MARKER_CENTS,
    sittingRef: sitting.ref,
  };
}

/** Money a table pays a player who left it. */
export function payoutEntry(
  sitting: LedgerSitting,
  kind: "earlyCashOut" | "cashOut",
  cents: number,
): LedgerEntry {
  return { ...sitting, kind, balanceChangeCents: cents, debtChangeCents: 0 };
}
