import { createRoot } from "react-dom/client";

import DevPanel from "@/dev/DevPanel";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import AtomStoreProvider from "@/state/AtomStoreProvider";
import { atomStore } from "@/state/store";

/** Opens the dev panel over every page, in a root of its own. */
export function startDevPanel(): void {
  atomStore.set(devPanelOpenAtom, true);
  const container = document.createElement("div");
  document.body.append(container);
  createRoot(container).render(
    <AtomStoreProvider>
      <DevPanel />
    </AtomStoreProvider>,
  );
}
