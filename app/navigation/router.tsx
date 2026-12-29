import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { BlockerFn } from "@tanstack/react-router";
import type { Store } from "jotai";

import { MAIN_TABLE, tableAddress, tableAt } from "@/connection/tablePath";
import { TablePage } from "@/navigation/TablePage";
import {
  canGoNowAtom,
  switchObstacleAtom,
  switchRefusalAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/switching";
import type { SwitchMove } from "@/state/switching";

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
 * Keeps the address and the open table together. Back and Forward go by the
 * switch's rules, so one that would leave a seat or money behind is held: the
 * address goes back at once, and the move is made again once you can go.
 */
export function createTableRouter(
  store: Store,
  openTable: (table: string) => void,
) {
  const rootRoute = createRootRoute({
    component: TablePage,
    // The root hears every address, those no route below matches included.
    beforeLoad: ({ location }) => openTable(tableAt(location.pathname)),
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/t/$table" }),
    createRoute({ getParentRoute: () => rootRoute, path: "$" }),
  ]);
  const router = createRouter({ routeTree });

  router.history.block({
    enableBeforeUnload: false,
    blockerFn({ currentLocation, nextLocation, action }) {
      const table = tableAt(nextLocation.pathname);
      if (
        table === tableAt(currentLocation.pathname) ||
        store.get(canGoNowAtom)
      ) {
        return false;
      }
      const isLeaving = store.get(tableSwitchAtom)?.status === "leaving";
      if (!isLeaving && !store.set(switchTableAtom, table, moveOf(action))) {
        store.set(
          switchRefusalAtom,
          store.get(switchObstacleAtom) ?? "switchFailed",
        );
      }
      return true;
    },
  });

  function go(table: string, move: SwitchMove): void {
    switch (move) {
      case "push":
        void router.navigate({
          to: "/t/$table",
          params: { table: tableAddress(table) },
        });
        return;
      case "back":
        router.history.back();
        return;
      case "forward":
        router.history.forward();
    }
  }

  store.sub(tableSwitchAtom, () => {
    const target = store.get(tableSwitchAtom);
    if (target?.status === "going") {
      // It can be set in a callback of the old table's, and leaving the table in the middle of one would let the rest of it write to atoms already put back.
      queueMicrotask(() => go(target.table ?? MAIN_TABLE, target.move));
    }
  });
  return router;
}
