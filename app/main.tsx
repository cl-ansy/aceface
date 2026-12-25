import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { createTableConnection } from "@/connection/createTableConnection";
import { tableAt } from "@/connection/tablePath";
import {
  bindAccountChanges,
  bindAccountLinks,
  followAccountAtom,
} from "@/state/accountAtoms";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { bindTableConnection } from "@/state/bindTableConnection";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { atomStore } from "@/state/store";
import Blackjack from "@/scene/blackjack/Blackjack";
import { bindMotionPreferences } from "@/scene/blackjack/timeline/motionPreferences";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { REPLAY_PARAM } from "@/dev/devParams";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

atomStore.set(currentTableAtom, tableAt(window.location.pathname));
const timeline = createTimeline({ onWake: () => invalidate() });
if (new URLSearchParams(window.location.search).has(REPLAY_PARAM)) {
  void import("@/dev/startReplay")
    .then(({ startReplay }) => {
      startReplay(atomStore, timeline);
    })
    .catch((error: unknown) => {
      // oxlint-disable-next-line no-console -- nothing on the page says the replay is missing
      console.error("The replay didn't load", error);
    });
} else {
  const connection = createTableConnection(window, (account) => {
    atomStore.set(followAccountAtom, account);
  });
  bindTableConnection(atomStore, connection, timeline);
  bindAccountChanges(atomStore);
  bindAccountLinks(atomStore, window);
}
bindMotionPreferences(timeline, window);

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
        <Blackjack />
      </main>
    </AtomStoreProvider>
  </StrictMode>,
);
