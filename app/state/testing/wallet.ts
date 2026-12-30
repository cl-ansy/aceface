import { NO_GAME_STATS } from "@/connection/LocalTable";
import type { Wallet } from "@/connection/TableConnection";

/** Nothing anywhere: no credits, no debt and no rounds. */
export const EMPTY_WALLET: Wallet = {
  balanceCents: 0,
  debtCents: 0,
  isBankruptToday: false,
  tableId: null,
  netWorthCents: 0,
  peakNetWorthCents: 0,
  gameStats: NO_GAME_STATS,
};
