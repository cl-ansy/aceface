import { vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";

import type { BlackjackTypes, TableConnection } from "@/connection/blackjack";
import type {
  ConnectionStatus,
  NamesListener,
  SeatNames,
  StatusListener,
  TableListener,
  Wallet,
  WalletListener,
} from "@/connection/TableConnection";

/** A connection that sends nothing anywhere: the test says what the table answers. */
export function fakeConnection({ hasTimeLimits = true } = {}) {
  const listeners = new Set<TableListener<BlackjackTypes>>();
  const walletListeners = new Set<WalletListener>();
  const namesListeners = new Set<NamesListener>();
  const statusListeners = new Set<StatusListener>();
  const connection: TableConnection = {
    hasTimeLimits,
    sit: vi.fn(),
    send: vi.fn(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    takeMarker: vi.fn(() => Promise.resolve(true)),
    subscribeWallet(listener) {
      walletListeners.add(listener);
      return () => walletListeners.delete(listener);
    },
    subscribeNames(listener) {
      namesListeners.add(listener);
      return () => namesListeners.delete(listener);
    },
    repayDebt: () => Promise.resolve(false),
    declareBankruptcy: () => Promise.resolve(false),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      listener("online");
      return () => statusListeners.delete(listener);
    },
    reconnect: vi.fn(),
    close: vi.fn(),
  };
  return {
    connection,
    broadcast: (message: ServerMessage) => {
      for (const listener of listeners) {
        listener(message);
      }
    },
    report: (wallet: Wallet) => {
      for (const listener of walletListeners) {
        listener(wallet);
      }
    },
    sendNames: (names: SeatNames) => {
      for (const listener of namesListeners) {
        listener(names);
      }
    },
    status: (status: ConnectionStatus) => {
      for (const listener of statusListeners) {
        listener(status);
      }
    },
  };
}
