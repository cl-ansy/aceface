import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { orLoadFailed } from "@/components/LoadFailed";
import { createLobbyConnection } from "@/connection/createLobbyConnection";
import { MAIN_TABLE, placeAt } from "@/connection/tablePath";
import { LAMP_PARAM, LOBBY_PARAM, REPLAY_PARAM } from "@/dev/devParams";
import { GameFailed } from "@/navigation/GameFailed";
import { watchForNewVersion } from "@/navigation/newVersion";
import { createPlaceOpener, openTableAtom } from "@/navigation/openTable";
import { createTableRouter } from "@/navigation/router";
import { TablePage } from "@/navigation/TablePage";
import { createTableLookup } from "@/navigation/tableStanding";
import {
  bindAccountChanges,
  bindAccountLinks,
  followAccountAtom,
} from "@/state/accountAtoms";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { bindLobby } from "@/state/bindLobby";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { atomStore } from "@/state/store";
import { createGuestSession } from "@/session/guestSession";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

import type { MeAnswer } from "../apiContract.ts";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

function onAccount(me: MeAnswer | null): void {
  atomStore.set(followAccountAtom, me);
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
  const table = placeAt(window.location.pathname).table ?? MAIN_TABLE;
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

/** The blackjack table under the lamp from the Blender renders, with no table to connect to. */
function lampPage(): ReactNode {
  atomStore.set(openTableAtom, {
    table: LAMP_PARAM,
    Page: orLoadFailed(() => import("@/scene/dev/lamp/LampPage"), GameFailed),
  });
  return <TablePage />;
}

function tablesPage(): ReactNode {
  bindAccountChanges(atomStore);
  // Before the router, which would keep a link's token with the address.
  bindAccountLinks(atomStore, window);
  const session = createGuestSession(
    (signal) =>
      requestTurnstileToken(turnstileSiteKey(window.location.hostname), {
        signal,
      }),
    onAccount,
  );
  const lobby = createLobbyConnection(window, session);
  if (lobby !== null) {
    bindLobby(atomStore, lobby);
  }
  const openPlace = createPlaceOpener({
    store: atomStore,
    win: window,
    access: { session, lookUp: createTableLookup(atomStore) },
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
  const router = createTableRouter(atomStore, openPlace);
  return <RouterProvider router={router} />;
}

function page(): ReactNode {
  const params = new URLSearchParams(window.location.search);
  if (params.has(REPLAY_PARAM)) {
    return replayPage();
  }
  if (params.has(LAMP_PARAM)) {
    return lampPage();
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
