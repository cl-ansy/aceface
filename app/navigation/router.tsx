import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { BlockerFn } from "@tanstack/react-router";
import type { Store } from "jotai";

import { isSamePlace, placeAt, placePath } from "@/connection/tablePath";
import type { Place } from "@/connection/tablePath";
import type { LobbyRefusal } from "@/connection/TableConnection";
import { placeAtom } from "@/navigation/openTable";
import { TablePage } from "@/navigation/TablePage";
import { lobbyCodeAtom, lobbyHereAtom } from "@/state/lobby";
import {
  canGoNowAtom,
  switchObstacleAtom,
  switchRefusalAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/switching";
import type { SwitchMove } from "@/state/switching";
import { findLobbyAtom } from "@/state/tableAtoms";
import type { LobbyFailure } from "@/state/tableAtoms";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The lobby in the entry just before this one. */
    readonly fromLobby?: string;
  }
}

/** What the bar says of a lobby that can't be gone to. */
const LOBBY_REFUSALS: ReadonlyMap<LobbyFailure, LobbyRefusal> = new Map([
  ["full", "lobbyFull"],
  ["missing", "lobbyGone"],
]);

/** How long a Back or Forward of the page's own has to land. One that leads nowhere never says so. */
export const TRAVERSAL_TIMEOUT_MS = 1000;

type HistoryAction = Parameters<BlockerFn>[0]["action"];

/** How to make a move again that was held. A jump over several entries becomes a new one. */
function moveOf(action: HistoryAction): SwitchMove {
  switch (action) {
    case "BACK":
      return "back";
    case "FORWARD":
      return "forward";
    case "PUSH":
    case "REPLACE":
    case "GO":
      return "push";
  }
}

/**
 * Keeps the address and what's open together. Back and Forward go by the
 * switch's rules, so one that would leave a seat or money behind is held: the
 * address goes back at once, and the move is made again once you can go.
 */
export function createTableRouter(
  store: Store,
  openPlace: (place: Place) => void,
) {
  const rootRoute = createRootRoute({
    component: TablePage,
    // The root hears every address.
    beforeLoad: ({ location }) => openPlace(placeAt(location.pathname)),
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "$" }),
  ]);
  const router = createRouter({ routeTree });
  const { history } = router;
  /** The last held move to another lobby, so an earlier one's answer doesn't count. */
  let latestMove: symbol | null = null;
  /** A Back or Forward of the page's own that hasn't landed, or null. */
  let traversal: {
    readonly timeout: ReturnType<typeof setTimeout>;
    readonly from: string;
    /** Where it's meant to lead, or null for wherever it does. */
    readonly place: Place | null;
  } | null = null;

  history.subscribe(() => {
    if (traversal === null) {
      return;
    }
    const { timeout, from, place } = traversal;
    clearTimeout(timeout);
    traversal = null;
    const { pathname } = history.location;
    // One that was held is still where it was.
    if (
      place !== null &&
      pathname !== from &&
      !isSamePlace(place, placeAt(pathname))
    ) {
      // A lobby that turned you away gave its entry to the one you stayed in. The blocker would answer only once that one's opening.
      history.push(placePath(place), {}, { ignoreBlocker: true });
    }
  });

  /** One at a time, since the address stays the old one until it lands, and a second would go an entry too far. */
  function traverse(
    move: "back" | "forward",
    place: Place | null = null,
    options?: Parameters<typeof history.back>[0],
  ): void {
    if (traversal !== null) {
      return;
    }
    const timeout = setTimeout(() => {
      traversal = null;
      if (place !== null) {
        history.push(placePath(place));
      }
    }, TRAVERSAL_TIMEOUT_MS);
    traversal = { timeout, from: history.location.pathname, place };
    history[move](options);
  }

  /** Leaves for the place Back or Forward led to, or says why not. */
  function leaveFor({ lobby, table }: Place, action: HistoryAction): void {
    if (!store.set(switchTableAtom, table, { lobby, move: moveOf(action) })) {
      store.set(
        switchRefusalAtom,
        store.get(switchObstacleAtom) ?? "switchFailed",
      );
    }
  }

  /** The same for a place in another lobby, which is looked up before your seat is left for it. */
  async function leaveForLobby(
    lobby: string,
    place: Place,
    action: HistoryAction,
  ): Promise<void> {
    const move = Symbol(lobby);
    latestMove = move;
    const { pathname } = history.location;
    const found = await store.set(findLobbyAtom, lobby);
    if (
      latestMove !== move ||
      history.location.pathname !== pathname ||
      store.get(tableSwitchAtom)?.status === "leaving"
    ) {
      return;
    }
    if (typeof found === "string") {
      store.set(switchRefusalAtom, LOBBY_REFUSALS.get(found) ?? "switchFailed");
      return;
    }
    leaveFor(place, action);
  }

  history.block({
    enableBeforeUnload: false,
    blockerFn({ currentLocation, nextLocation, action }) {
      const next = placeAt(nextLocation.pathname);
      const here = placeAt(currentLocation.pathname);
      if (isSamePlace(next, here) || store.get(canGoNowAtom)) {
        return false;
      }
      if (store.get(tableSwitchAtom)?.status === "leaving") {
        return true;
      }
      if (
        next.lobby === null ||
        next.lobby === here.lobby ||
        next.lobby === store.get(lobbyCodeAtom) ||
        store.get(switchObstacleAtom) !== null
      ) {
        leaveFor(next, action);
      } else {
        void leaveForLobby(next.lobby, next, action);
      }
      return true;
    },
  });

  function push({ lobby: otherLobby, table }: Place): void {
    const lobbyHere = store.get(lobbyHereAtom) ?? store.get(lobbyCodeAtom);
    const lobby = otherLobby ?? lobbyHere;
    if (
      table === null &&
      lobby !== null &&
      history.location.state.fromLobby === lobby
    ) {
      // Or each table you go to and leave would add two entries to press Back through.
      traverse("back", { lobby, table });
      return;
    }
    const place = { lobby, table };
    const here = placeAt(history.location.pathname);
    // A table's name is enough. One outside this lobby has another in its address, or none.
    if (table === null ? isSamePlace(place, here) : table === here.table) {
      // A second tap, before the first one's table is open.
      return;
    }
    // The address can be of a lobby you're still on your way to.
    const isInLobby = here.table === null && here.lobby === lobbyHere;
    history.push(
      placePath(place),
      isInLobby && lobbyHere !== null ? { fromLobby: lobbyHere } : {},
    );
  }

  function go(place: Place, move: SwitchMove): void {
    if (traversal !== null) {
      return;
    }
    if (move === "push") {
      push(place);
    } else {
      traverse(move);
    }
  }

  store.sub(tableSwitchAtom, () => {
    const target = store.get(tableSwitchAtom);
    if (target?.status === "going") {
      // It can be set in a callback of the old table's, and leaving the table in the middle of one would let the rest of it write to atoms already put back.
      queueMicrotask(() => go(target, target.move));
    }
  });

  store.sub(placeAtom, () => {
    // It can be set while the router is still taking in the address it replaces.
    queueMicrotask(() => {
      const place = store.get(placeAtom);
      if (
        place !== null &&
        !isSamePlace(place, placeAt(history.location.pathname))
      ) {
        if (
          place.table === null &&
          place.lobby !== null &&
          history.location.state.fromLobby === place.lobby
        ) {
          // Or Back would lead from the lobby to itself.
          traverse("back", place, { ignoreBlocker: true });
          return;
        }
        history.replace(placePath(place), {}, { ignoreBlocker: true });
      }
    });
  });
  return router;
}
