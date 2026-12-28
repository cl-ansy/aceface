import type { ComponentType } from "react";
import { atom } from "jotai";
import type { Store } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import type { PageWindow } from "@/connection/createTableConnection";
import { GameFailed } from "@/navigation/GameFailed";
import type { MotionWindow } from "@/scene/common/timeline/motionPreferences";
import type { Account } from "@/session/account";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { leaveTableAtom } from "@/state/tableAtoms";

import { gameAt } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

type GameWindow = PageWindow & MotionWindow;

/** What a game's chunk has. */
export type GameStart = {
  readonly Page: ComponentType;
  /** Opens a table of the game's, and returns what leaves it. */
  readonly start: (
    store: Store,
    win: GameWindow,
    table: string,
    onAccount: (account: Account | null) => void,
  ) => () => void;
};

export type OpenTable = {
  readonly table: string;
  readonly Page: ComponentType;
};

/** The table the page shows, or null before the first. */
export const openTableAtom = atom<OpenTable | null>(null);

/** Opens tables one at a time, outside React, so Strict Mode can't open one twice. */
export function createTableOpener({
  store,
  win,
  onAccount,
  starts,
  isNewVersionOut,
  reload,
}: {
  readonly store: Store;
  readonly win: GameWindow;
  readonly onAccount: (account: Account | null) => void;
  /** Loads each game's chunk. */
  readonly starts: Readonly<Record<GameName, () => Promise<GameStart>>>;
  readonly isNewVersionOut: () => boolean;
  /** Loads the page again at the address of the table being opened. */
  readonly reload: () => void;
}): (table: string) => void {
  let leave: (() => void) | null = null;
  /** Tells an opening from an earlier one of the same table. */
  let latestOpening: symbol | null = null;

  async function load(
    table: string,
    opening: symbol,
  ): Promise<{ default: ComponentType }> {
    const { Page, start } = await starts[gameAt(table)]();
    if (latestOpening === opening) {
      try {
        leave = start(store, win, table, onAccount);
      } catch (error) {
        // oxlint-disable-next-line no-console -- the page only says that something didn't load
        console.error("The table didn't start", error);
        throw error;
      }
    }
    return { default: Page };
  }

  return (table) => {
    const opened = store.get(openTableAtom);
    if (opened?.table === table) {
      return;
    }
    if (opened !== null && isNewVersionOut()) {
      reload();
      return;
    }
    leave?.();
    leave = null;
    store.set(leaveTableAtom);
    store.set(currentTableAtom, table);
    const opening = Symbol(table);
    latestOpening = opening;
    const loading = load(table, opening);
    // Its page says so. One that's left before it renders never asks, and the failure would go unhandled.
    loading.catch(() => undefined);
    // One for each opening, since a `lazy` keeps a failure for good.
    const Page = orLoadFailed(() => loading, GameFailed);
    store.set(openTableAtom, { table, Page });
  };
}
