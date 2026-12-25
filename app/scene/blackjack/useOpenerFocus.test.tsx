import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BAR_ID } from "@/scene/blackjack/barFocus";
import { useOpenerFocus } from "@/scene/blackjack/useOpenerFocus";

type Focusable = { readonly focus: () => void };

let focused: Focusable | null;
let bar: Focusable;

/** Something that takes focus, unless it's gone from the page. */
function element({ isGone = false } = {}): Focusable {
  const self: Focusable = {
    focus: () => {
      if (!isGone) {
        focused = self;
      }
    },
  };
  return self;
}

beforeEach(() => {
  focused = null;
  bar = element();
  vi.stubGlobal("document", {
    get activeElement() {
      return focused;
    },
    querySelector: () => focused,
    getElementById: (id: string) => (id === BAR_ID ? bar : null),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Opens and closes a dialog over what has the focus, and returns the closing event. */
function openAndClose(): Event {
  const handlers: Array<ReturnType<typeof useOpenerFocus>> = [];
  function Probe() {
    handlers.push(useOpenerFocus());
    return null;
  }
  renderToStaticMarkup(<Probe />);
  const closing = new Event("close", { cancelable: true });
  handlers[0]?.onOpenAutoFocus();
  focused = element();
  handlers[0]?.onCloseAutoFocus(closing);
  return closing;
}

describe("useOpenerFocus", () => {
  it("gives focus back to what had it", () => {
    const opener = element();
    focused = opener;

    openAndClose();

    expect(focused).toBe(opener);
  });

  it("gives it to the bar when what had it is gone", () => {
    focused = element({ isGone: true });

    openAndClose();

    expect(focused).toBe(bar);
  });

  it("gives it to the bar when nothing had it", () => {
    openAndClose();

    expect(focused).toBe(bar);
  });

  it("stops the dialog from placing focus itself", () => {
    expect(openAndClose().defaultPrevented).toBe(true);
  });
});
