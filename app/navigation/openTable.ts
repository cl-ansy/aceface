import type { ComponentType } from "react";
import { atom } from "jotai";
import type { Store } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import type {
  PageWindow,
  ServerAccess,
} from "@/connection/createTableConnection";
import { isLobbyRefusal } from "@/connection/TableConnection";
import { isSamePlace, MAIN_TABLE } from "@/connection/tablePath";
import type { Place } from "@/connection/tablePath";
import { isFocusOwedAtom } from "@/lib/useArrivalFocus";
import { LobbyPage } from "@/lobby/LobbyPage";
import { GameFailed } from "@/navigation/GameFailed";
import { tableStanding } from "@/navigation/tableStanding";
import type { MotionWindow } from "@/scene/common/timeline/motionPreferences";
import { currentTableAtom } from "@/state/blackjackAtoms";
import {
  enterLobbyAtom,
  forgetSeatAtom,
  hasLobbyAtom,
  lobbyNoticeAtom,
  lobbyViewAtom,
  seatTableAtom,
} from "@/state/lobby";
import { leaveTableAtom } from "@/state/tableAtoms";

import { gameAt, PERMANENT_TABLES } from "../../apiContract.ts";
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
    access: ServerAccess,
  ) => () => void;
};

export type OpenTable = {
  /** Null for the lobby. */
  readonly table: string | null;
  readonly Page: ComponentType;
};

/** What the page shows, a table or the lobby, or null before the first. */
export const openTableAtom = atom<OpenTable | null>(null);

/** Where the page was asked to be, or where it turned out to be, which the address follows. */
export const placeAtom = atom<Place | null>(null);

/**
 * Opens the lobby and tables, one at a time, outside React, so Strict Mode
 * can't open one twice. A lobby's table waits for the lobby to list it.
 */
export function createPlaceOpener({
  store,
  win,
  access,
  starts,
  isNewVersionOut,
  reload,
}: {
  readonly store: Store;
  readonly win: GameWindow;
  readonly access: ServerAccess;
  /** Loads each game's chunk. */
  readonly starts: Readonly<Record<GameName, () => Promise<GameStart>>>;
  readonly isNewVersionOut: () => boolean;
  /** Loads the page again at the address being opened. */
  readonly reload: () => void;
}): (place: Place) => void {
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
        leave = start(store, win, table, access);
      } catch (error) {
        // oxlint-disable-next-line no-console -- the page only says that something didn't load
        console.error("The table didn't start", error);
        throw error;
      }
    }
    return { default: Page };
  }

  function show(table: string | null): void {
    if (store.get(openTableAtom)?.table === table) {
      return;
    }
    leave?.();
    leave = null;
    store.set(leaveTableAtom);
    store.set(currentTableAtom, table);
    const opening = Symbol(table ?? "lobby");
    latestOpening = opening;
    if (table === null) {
      store.set(openTableAtom, { table, Page: LobbyPage });
      return;
    }
    const loading = load(table, opening);
    // Its page says so. One that's left before it renders never asks, and the failure would go unhandled.
    loading.catch(() => undefined);
    // One for each opening, since a `lazy` keeps a failure for good.
    const Page = orLoadFailed(() => loading, GameFailed);
    store.set(openTableAtom, { table, Page });
  }

  /** Opens what the place comes to, by what the lobby and `/api/me` have said so far. */
  function settle(): void {
    const place = store.get(placeAtom);
    if (place === null) {
      return;
    }
    if (!store.get(hasLobbyAtom)) {
      show(place.table ?? MAIN_TABLE);
      return;
    }
    const view = store.get(lobbyViewAtom);
    const { table } = place;
    if (table !== null) {
      // Once it's open, its lobby can go elsewhere without it.
      const isOpen = store.get(openTableAtom)?.table === table;
      if (
        isOpen ||
        tableStanding(table, view, store.get(seatTableAtom)) === "open"
      ) {
        show(table);
        return;
      }
    }
    show(null);
    if (view === null) {
      return;
    }
    const here = { lobby: view.code, table: null };
    if (isSamePlace(place, here)) {
      return;
    }
    if (place.lobby !== null && place.lobby !== view.code) {
      // You're here until that one lets you in, and stay when it won't.
      if (isLobbyRefusal(store.get(lobbyNoticeAtom))) {
        store.set(placeAtom, here);
      }
      return;
    }
    store.set(placeAtom, here);
    store.set(forgetSeatAtom, table);
    // One that's on its way out opens a lobby for all but those with money there.
    if (table !== null && !PERMANENT_TABLES.includes(table)) {
      store.set(lobbyNoticeAtom, "noTable");
    }
  }

  store.sub(lobbyViewAtom, settle);
  store.sub(seatTableAtom, settle);
  store.sub(lobbyNoticeAtom, settle);

  return (place) => {
    const before = store.get(placeAtom);
    if (before !== null && isSamePlace(before, place)) {
      return;
    }
    if (
      before !== null &&
      store.get(openTableAtom)?.table !== place.table &&
      isNewVersionOut()
    ) {
      reload();
      return;
    }
    if (before !== null) {
      // What had it goes with the page. The first page leaves it where a page starts.
      store.set(isFocusOwedAtom, true);
      // From one lobby to another no table opens or closes, so `show` doesn't do it.
      store.set(leaveTableAtom);
    }
    store.set(lobbyNoticeAtom, null);
    store.set(placeAtom, place);
    store.set(enterLobbyAtom, place.lobby);
    settle();
  };
}
