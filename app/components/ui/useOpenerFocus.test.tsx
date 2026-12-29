// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BAR_ID } from "@/lib/barFocus";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { isFocusOwedAtom } from "@/lib/useArrivalFocus";

type OpenerFocus = ReturnType<typeof useOpenerFocus>;

type PageProps = { readonly isOpen: boolean; readonly hasOpener: boolean };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function button(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

/** Opens and closes a dialog over what has the focus, and returns the closing event. */
function openAndClose({
  hasFocusedOpener = true,
  isOpenerGone = false,
  hasGoneElsewhere = false,
} = {}): Event {
  const closing = new Event("close", { cancelable: true });
  let openerFocus: OpenerFocus | undefined;
  function Page({ isOpen, hasOpener }: PageProps) {
    openerFocus = useOpenerFocus(isOpen);
    return (
      <>
        <button type="button" id={BAR_ID}>
          Bar
        </button>
        {hasOpener && <button type="button">Opener</button>}
        <button type="button">In the dialog</button>
      </>
    );
  }
  const store = createStore();
  const { rerender } = render(<Page isOpen={false} hasOpener />, {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  if (hasFocusedOpener) {
    button("Opener").focus();
  }
  rerender(<Page isOpen hasOpener />);
  button("In the dialog").focus();
  store.set(isFocusOwedAtom, hasGoneElsewhere);
  rerender(<Page isOpen={false} hasOpener={!isOpenerGone} />);
  openerFocus?.onCloseAutoFocus(closing);
  return closing;
}

describe("useOpenerFocus", () => {
  it("gives focus back to what had it", () => {
    openAndClose();

    expect(document.activeElement).toBe(button("Opener"));
  });

  it("gives it to the bar when what had it is gone", () => {
    openAndClose({ isOpenerGone: true });

    expect(document.activeElement).toBe(button("Bar"));
  });

  it("gives it to the bar when nothing had it", () => {
    // With nothing focused, happy-dom's `:focus` matches the body, and a browser's matches nothing.
    vi.spyOn(document, "querySelector").mockReturnValue(null);

    openAndClose({ hasFocusedOpener: false });

    expect(document.activeElement).toBe(button("Bar"));
  });

  it("gives it to the bar of where the dialog took you", () => {
    openAndClose({ hasGoneElsewhere: true });

    expect(document.activeElement).toBe(button("Bar"));
  });

  it("stops the dialog from placing focus itself", () => {
    expect(openAndClose().defaultPrevented).toBe(true);
  });
});
