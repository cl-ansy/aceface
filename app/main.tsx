import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { orLoadFailed } from "@/components/LoadFailed";
import { tableAt } from "@/connection/tablePath";
import { REPLAY_PARAM } from "@/dev/devParams";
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
import { createGuestSession } from "@/session/guestSession";
import { lookUpTable } from "@/session/tableRequests";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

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
  const openTable = createTableOpener({
    store: atomStore,
    win: window,
    access: { session, lookUp: lookUpTable },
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

const isReplay = new URLSearchParams(window.location.search).has(REPLAY_PARAM);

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
      <main className="h-dvh">{isReplay ? replayPage() : tablesPage()}</main>
    </AtomStoreProvider>
  </StrictMode>,
);
