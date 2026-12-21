import { createRoot } from "react-dom/client";

import DevPanel from "@/dev/DevPanel";
import AtomStoreProvider from "@/state/AtomStoreProvider";

/** Shows the dev panel over every page, in a root of its own. */
export function startDevPanel(): void {
  const container = document.createElement("div");
  document.body.append(container);
  createRoot(container).render(
    <AtomStoreProvider>
      <DevPanel />
    </AtomStoreProvider>,
  );
}
