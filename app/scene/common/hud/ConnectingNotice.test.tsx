import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConnectingNotice } from "@/scene/common/hud/ConnectingNotice";
import { linkNoticeAtom } from "@/state/blackjackAtoms";
import type { LinkNotice } from "@/state/blackjackAtoms";

function notice(linkNotice: LinkNotice | null): string {
  const store = createStore();
  store.set(linkNoticeAtom, linkNotice);
  return renderToStaticMarkup(
    <Provider store={store}>
      <ConnectingNotice />
    </Provider>,
  );
}

describe("ConnectingNotice", () => {
  it("says it's connecting while the first link takes a while", () => {
    expect(notice("connecting")).toContain("Connecting");
  });

  it("keeps an empty live region until then", () => {
    expect(notice(null)).toMatch(/^<div role="status"[^>]*><\/div>$/);
  });

  it("leaves reconnecting to the corner, clear of the cards", () => {
    expect(notice("reconnecting")).toMatch(/^<div role="status"[^>]*><\/div>$/);
  });
});
