import { createRoot } from "react-dom/client";

import StyleGuide from "@/dev/StyleGuide";
import AtomStoreProvider from "@/state/AtomStoreProvider";

/** Shows the style guide over the table, in a root of its own. */
export function startStyleGuide(): void {
  const container = document.createElement("div");
  document.body.append(container);
  createRoot(container).render(
    <AtomStoreProvider>
      <StyleGuide />
    </AtomStoreProvider>,
  );
}
