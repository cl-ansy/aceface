import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { orLoadFailed } from "@/components/LoadFailed";
import { tableAt } from "@/connection/tablePath";
import { LOBBY_PARAM, REPLAY_PARAM } from "@/dev/devParams";
import { GameFailed } from "@/navigation/GameFailed";
import { watchForNewVersion } from "@/navigation/newVersion";
import { createTableOpener, openTableAtom } from "@/navigation/openTable";
import { createTableRouter } from "@/navigation/router";
import { TablePage } from "@/navigation/TablePage";
import {
  bindAccountChanges,
  bindAccountLinks,
  followAccountAtom,
} from "@/state/accountAtoms";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { atomStore } from "@/state/store";
import type { Account } from "@/session/account";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

function onAccount(account: Account | null): void {
  atomStore.set(followAccountAtom, account);
}

async function loadReplay() {
  const [{ default: Page }, { startReplay }] = await Promise.all([
    import("@/scene/blackjack/start"),
    import("@/dev/startReplay"),
  ]);
  startReplay(atomStore);
  return { default: Page };
}

/** Only blackjack has a replay. */
function replayPage(): ReactNode {
  const table = tableAt(window.location.pathname);
  atomStore.set(currentTableAtom, table);
  atomStore.set(openTableAtom, {
    table,
    Page: orLoadFailed(loadReplay, GameFailed),
  });
  return <TablePage />;
}

/** The lobby on its own, with no table to connect to. */
function lobbyPage(): ReactNode {
  atomStore.set(openTableAtom, {
    table: LOBBY_PARAM,
    Page: orLoadFailed(() => import("@/scene/dev/lobby/LobbyPage"), GameFailed),
  });
  return <TablePage />;
}

function tablesPage(): ReactNode {
  bindAccountChanges(atomStore);
  // Before the router, which would keep a link's token with the address.
  bindAccountLinks(atomStore, window);
  const openTable = createTableOpener({
    store: atomStore,
    win: window,
    onAccount,
    starts: {
      blackjack: async () => {
        const { default: Page, startBlackjack } =
          await import("@/scene/blackjack/start");
        return { Page, start: startBlackjack };
      },
      roulette: async () => {
        const { default: Page, startRoulette } =
          await import("@/scene/roulette/start");
        return { Page, start: startRoulette };
      },
    },
    isNewVersionOut: watchForNewVersion(atomStore, import.meta.url),
    reload: () => {
      // The router writes the address a moment after it opens a table.
      router.history.flush();
      location.reload();
    },
  });
  const router = createTableRouter(atomStore, openTable);
  return <RouterProvider router={router} />;
}

function page(): ReactNode {
  const params = new URLSearchParams(window.location.search);
  if (params.has(REPLAY_PARAM)) {
    return replayPage();
  }
  return params.has(LOBBY_PARAM) ? lobbyPage() : tablesPage();
}

void import("@/dev/startDevPanel")
  .then(({ startDevPanel }) => {
    startDevPanel();
  })
  .catch((error: unknown) => {
    // oxlint-disable-next-line no-console -- nothing on the page says the Dev panel is missing
    console.error("The Dev panel didn't load", error);
  });

createRoot(rootElement).render(
  <StrictMode>
    <AtomStoreProvider>
      <main className="h-dvh">{page()}</main>
    </AtomStoreProvider>
  </StrictMode>,
);
