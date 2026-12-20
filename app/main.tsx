import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";

import "@fontsource-variable/outfit";
import "@fontsource-variable/space-grotesk";
import "@/styles/globals.css";

import { createTableConnection } from "@/connection/createTableConnection";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { bindTableConnection } from "@/state/blackjackAtoms";
import { atomStore } from "@/state/store";
import Blackjack from "@/scene/blackjack/Blackjack";
import { bindMotionPreferences } from "@/scene/blackjack/timeline/motionPreferences";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { themeFor } from "@/styles/theme";
import { REPLAY_PARAM, STYLE_GUIDE_PARAM } from "@/dev/devParams";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

document.documentElement.dataset.theme = themeFor(
  window.location.search,
  import.meta.env.DEV,
);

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

if (
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has(STYLE_GUIDE_PARAM)
) {
  void import("@/dev/startStyleGuide").then(({ startStyleGuide }) => {
    startStyleGuide();
  });
}

void import("@/dev/startDevPanel").then(({ startDevPanel }) => {
  startDevPanel();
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
