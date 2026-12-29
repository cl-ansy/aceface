import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { BlockerFn } from "@tanstack/react-router";
import type { Store } from "jotai";

import { isSamePlace, placeAt, placePath } from "@/connection/tablePath";
import type { Place } from "@/connection/tablePath";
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

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The lobby in the entry just before this one. */
    readonly fromLobby?: string;
  }
}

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

  history.block({
    enableBeforeUnload: false,
    blockerFn({ currentLocation, nextLocation, action }) {
      const next = placeAt(nextLocation.pathname);
      if (
        isSamePlace(next, placeAt(currentLocation.pathname)) ||
        store.get(canGoNowAtom)
      ) {
        return false;
      }
      const isLeaving = store.get(tableSwitchAtom)?.status === "leaving";
      if (
        !isLeaving &&
        !store.set(switchTableAtom, next.table, {
          lobby: next.lobby,
          move: moveOf(action),
        })
      ) {
        store.set(
          switchRefusalAtom,
          store.get(switchObstacleAtom) ?? "switchFailed",
        );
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
      history.back();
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
    switch (move) {
      case "push":
        push(place);
        return;
      case "back":
        history.back();
        return;
      case "forward":
        history.forward();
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
          history.back({ ignoreBlocker: true });
          return;
        }
        history.replace(placePath(place), {}, { ignoreBlocker: true });
      }
    });
  });
  return router;
}
