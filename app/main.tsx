import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";

import "@fontsource-variable/inter";
import "@/styles/globals.css";

import { createTableConnection } from "@/connection/createTableConnection";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { bindTableConnection } from "@/state/blackjackAtoms";
import { atomStore } from "@/state/store";
import Navbar from "@/components/Navbar";
import Blackjack from "@/scene/blackjack/Blackjack";
import { bindMotionPreferences } from "@/scene/blackjack/timeline/motionPreferences";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

const ROOT_ELEMENT_ID = "root";
const REPLAY_PARAM = "replay";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

const timeline = createTimeline({ onWake: () => invalidate() });
if (
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has(REPLAY_PARAM)
) {
  void import("@/dev/startReplay").then(({ startReplay }) => {
    startReplay(atomStore, timeline);
  });
} else {
  bindTableConnection(atomStore, createTableConnection(), timeline);
}
bindMotionPreferences(timeline, window);

createRoot(rootElement).render(
  <StrictMode>
    <AtomStoreProvider>
      <Navbar />
      <main className="h-screen">
        <Blackjack />
      </main>
    </AtomStoreProvider>
  </StrictMode>,
);
