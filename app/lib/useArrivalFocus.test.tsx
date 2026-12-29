// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, expect, it } from "vitest";

import { BAR_ID } from "@/lib/barFocus";
import { isFocusOwedAtom, useArrivalFocus } from "@/lib/useArrivalFocus";

afterEach(cleanup);

function Bar() {
  useArrivalFocus();
  return <section id={BAR_ID} tabIndex={-1} />;
}

/** What has the focus once the bar's there: the bar's id, or the tag of anything else. */
function focusAfterArriving(isFocusOwed: boolean, beside: ReactNode = null) {
  const store = createStore();
  store.set(isFocusOwedAtom, isFocusOwed);
  render(
    <Provider store={store}>
      {beside}
      <Bar />
    </Provider>,
  );
  const active = document.activeElement;
  return active?.id === BAR_ID ? BAR_ID : active?.tagName;
}

it("gives the bar the focus when you've come from another page", () => {
  expect(focusAfterArriving(true)).toBe(BAR_ID);
});

it("leaves the first page's focus alone", () => {
  expect(focusAfterArriving(false)).toBe("BODY");
});

it("leaves it with what has it by then", () => {
  expect(focusAfterArriving(true, <input autoFocus />)).toBe("INPUT");
});
