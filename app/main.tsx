import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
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
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { REPLAY_PARAM, ROULETTE_PARAM } from "@/dev/devParams";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

/** A roulette page whose chunk didn't load. There's nothing else on it. */
function RouletteFailed() {
  return (
    <div className="flex h-full items-center">
      <div className="bg-surface flex w-full justify-center px-4 py-6">
        <LoadFailed />
      </div>
    </div>
  );
}

/** Binds the table as its chunk loads, outside React, so Strict Mode can't bind it twice. */
async function loadRoulette() {
  const { default: Page, startRoulette } =
    await import("@/scene/roulette/start");
  try {
    startRoulette(atomStore, window);
  } catch (error) {
    // oxlint-disable-next-line no-console -- the page only says that something didn't load
    console.error("The roulette table didn't start", error);
    throw error;
  }
  return { default: Page };
}

const Roulette = orLoadFailed(loadRoulette, RouletteFailed);

const params = new URLSearchParams(window.location.search);
const isRoulette = params.has(ROULETTE_PARAM);

atomStore.set(currentTableAtom, tableAt(window.location.pathname));

function startBlackjack(): void {
  const timeline = createTimeline({ onWake: () => invalidate() });
  if (params.has(REPLAY_PARAM)) {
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
}

if (!isRoulette) {
  startBlackjack();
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
        {isRoulette ? (
          <Suspense fallback={null}>
            <Roulette />
          </Suspense>
        ) : (
          <Blackjack />
        )}
      </main>
    </AtomStoreProvider>
  </StrictMode>,
);
