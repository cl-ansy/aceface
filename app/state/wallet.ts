import { atom } from "jotai";

import type { Wallet } from "@/connection/TableConnection";
import { gameAtom, heldSeatAtom } from "@/state/game";
import { currentTableAtom } from "@/state/table";

/** Your wallet as the connection last said, null until it first says. */
export const latestWalletAtom = atom<Wallet | null>(null);

/**
 * Your wallet as the scene shows it. A change waits until everything that's
 * happened to you has landed, so a marker's debt shows when its chips land,
 * and a hand you left shows in your balance once it's settled on the felt.
 */
export const walletAtom = atom<Wallet | null>(null);

/** Whether your wallet's balance is still missing money from the table: what your seat held as you left, or what a hand you left paid. */
export const isWalletHeldAtom = atom(false);

/** Whether your wallet as shown is what it holds, so you can sit with it or be broke. */
export const isWalletKnownAtom = atom(
  (get) => get(walletAtom) !== null && !get(isWalletHeldAtom),
);

/**
 * The other table that has your money, or null. No table seats you, lends to
 * you or lets you pay back until you've left that one.
 */
export const moneyElsewhereAtom = atom((get) => {
  const tableId = get(walletAtom)?.tableId ?? null;
  return get(heldSeatAtom) === null && tableId !== get(currentTableAtom)
    ? tableId
    : null;
});

/** Your wallet while its money is yours to spend here, or null. */
export const usableWalletAtom = atom((get) =>
  get(isWalletKnownAtom) && get(moneyElsewhereAtom) === null
    ? get(walletAtom)
    : null,
);

/** What you owe in markers as the scene shows it. */
export const debtCentsAtom = atom((get) => get(walletAtom)?.debtCents ?? null);

/**
 * Your balance as the scene shows it, so it moves when a result lands: your
 * seat's, or your wallet's while the scene doesn't show you seated.
 */
export const balanceCentsAtom = atom((get) => {
  const view = get(get(gameAtom).displayedView);
  const you = get(heldSeatAtom);
  return (
    (you && view?.seats[you.seat]?.balanceCents) ??
    get(walletAtom)?.balanceCents ??
    null
  );
});
