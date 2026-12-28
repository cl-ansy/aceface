import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { orLoadFailed } from "@/components/LoadFailed";
import { tableAt } from "@/connection/tablePath";
import { REPLAY_PARAM } from "@/dev/devParams";
import { GameFailed } from "@/navigation/GameFailed";
import { createTableOpener, openTableAtom } from "@/navigation/openTable";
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

const params = new URLSearchParams(window.location.search);
const table = tableAt(window.location.pathname);

if (params.has(REPLAY_PARAM)) {
  // Only blackjack has a replay.
  atomStore.set(currentTableAtom, table);
  atomStore.set(openTableAtom, {
    table,
    Page: orLoadFailed(loadReplay, GameFailed),
  });
} else {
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
  });
  openTable(table);
  bindAccountChanges(atomStore);
  bindAccountLinks(atomStore, window);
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
      <main className="h-dvh">
        <TablePage />
      </main>
    </AtomStoreProvider>
  </StrictMode>,
);
