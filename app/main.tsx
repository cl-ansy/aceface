import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";

import "@fontsource-variable/sofia-sans-extra-condensed";
import "@fontsource-variable/sofia-sans-semi-condensed";
import "@/styles/globals.css";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import { connectedBlackjack } from "@/connection/blackjack";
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
import { REPLAY_PARAM } from "@/dev/devParams";
import type { Account } from "@/session/account";

import { gameAt } from "../apiContract.ts";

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

function onAccount(account: Account | null): void {
  atomStore.set(followAccountAtom, account);
}

/** Binds the table as its chunk loads, outside React, so Strict Mode can't bind it twice. */
async function loadRoulette() {
  const { default: Page, startRoulette } =
    await import("@/scene/roulette/start");
  try {
    startRoulette(atomStore, window, onAccount);
  } catch (error) {
    // oxlint-disable-next-line no-console -- the page only says that something didn't load
    console.error("The roulette table didn't start", error);
    throw error;
  }
  return { default: Page };
}

const Roulette = orLoadFailed(loadRoulette, RouletteFailed);

const params = new URLSearchParams(window.location.search);
const isReplay = params.has(REPLAY_PARAM);
const table = tableAt(window.location.pathname);
// Only blackjack has a replay.
const isRoulette = !isReplay && gameAt(table) === "roulette";

atomStore.set(currentTableAtom, table);

function startBlackjack(): void {
  const timeline = createTimeline({ onWake: () => invalidate() });
  if (isReplay) {
    void import("@/dev/startReplay")
      .then(({ startReplay }) => {
        startReplay(atomStore, timeline);
      })
      .catch((error: unknown) => {
        // oxlint-disable-next-line no-console -- nothing on the page says the replay is missing
        console.error("The replay didn't load", error);
      });
  } else {
    const connection = createTableConnection(
      window,
      connectedBlackjack,
      onAccount,
    );
    bindTableConnection(atomStore, connection, timeline);
  }
  bindMotionPreferences(timeline, window);
}

if (!isRoulette) {
  startBlackjack();
}
if (!isReplay) {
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
