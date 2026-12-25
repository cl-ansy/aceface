import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarkerOffer } from "@/scene/blackjack/bar/MarkerOffer";
import type { SideAction } from "@/scene/blackjack/bar/sideActions";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

const BANKRUPTCY: SideAction = {
  label: "Bankruptcy",
  disabled: false,
  onClick: () => undefined,
};

function offer(
  bankruptcy: BankruptcyOffer,
  { disabled = false, sideActions = [] as ReadonlyArray<SideAction> } = {},
): string {
  return renderToStaticMarkup(
    <MarkerOffer
      disabled={disabled}
      bankruptcy={bankruptcy}
      sideActions={sideActions}
      onTake={() => undefined}
    />,
  );
}

function markerButton({ disabled = false } = {}): string {
  const markup = offer("none", { disabled });
  const button = markup.match(/<button[^>]*>.*?<\/button>/s);
  if (button === null) {
    throw new Error("No button in the markup");
  }
  return button[0];
}

describe("MarkerOffer", () => {
  it("says how much the marker lends", () => {
    expect(offer("none")).toContain("a loan of 1,000 credits");
  });

  it("gives its button the M key", () => {
    expect(markerButton()).toContain('aria-keyshortcuts="M"');
  });

  it("can be off while the table can't hear you", () => {
    expect(markerButton({ disabled: true })).toContain('disabled=""');
  });

  it("puts bankruptcy before the marker on a phone", () => {
    expect(offer("open", { sideActions: [BANKRUPTCY] })).toMatch(
      /Bankruptcy<\/button>.*Take a marker/s,
    );
  });

  it("says to leave your seat for bankruptcy", () => {
    expect(offer("afterLeaving")).toContain(
      "declare bankruptcy, leave your seat",
    );
  });

  it("doesn't mention bankruptcy when you can't declare it", () => {
    expect(offer("none").toLowerCase()).not.toContain("bankruptcy");
  });
});
