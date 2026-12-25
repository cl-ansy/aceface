// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { requestTurnstileToken } from "@/session/turnstile";

const HALF_TYPED = "half typed";
const CARET = 4;

type Callbacks = Readonly<Record<string, () => void>>;

const renderWidget =
  vi.fn<(container: HTMLElement, options: Callbacks) => string>();

beforeEach(() => {
  renderWidget.mockReset().mockReturnValue("widget-1");
  vi.stubGlobal("turnstile", { render: renderWidget, remove: vi.fn() });
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** A dialog with the caret inside a field's half-typed text. */
function openDialog() {
  render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Join a table</DialogTitle>
        <input aria-label="Code" defaultValue={HALF_TYPED} />
      </DialogContent>
    </Dialog>,
  );
  const field = screen.getByRole<HTMLInputElement>("textbox");
  field.focus();
  field.setSelectionRange(CARET, CARET);
  return { dialog: screen.getByRole("dialog"), field };
}

/** Asks for a token, up to Turnstile wanting a click, and gives the box. */
async function shownBox(host?: HTMLElement) {
  void requestTurnstileToken("a-site-key", { host });
  await expect.poll(() => renderWidget.mock.lastCall).toBeDefined();
  const [container, callbacks] = renderWidget.mock.lastCall ?? [];
  callbacks?.["before-interactive-callback"]?.();
  return container?.parentElement;
}

it("leaves the field being typed in as it was when the connection's box shows", async () => {
  const { field } = openDialog();

  await shownBox();

  expect({
    isFocused: document.activeElement === field,
    text: field.value,
    selection: [field.selectionStart, field.selectionEnd],
  }).toEqual({
    isFocused: true,
    text: HALF_TYPED,
    selection: [CARET, CARET],
  });
});

it("shows the connection's box over an open dialog", async () => {
  openDialog();

  const box = await shownBox();

  expect(box?.style.visibility).toBe("visible");
});

it("gives focus to a box in the dialog", async () => {
  const { dialog } = openDialog();

  const box = await shownBox(dialog);

  expect(document.activeElement).toBe(box);
});
