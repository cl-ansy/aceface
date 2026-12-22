import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarkerOffer } from "@/scene/blackjack/MarkerOffer";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

function offer(bankruptcy: BankruptcyOffer, disabled = false): string {
  return renderToStaticMarkup(
    <MarkerOffer
      disabled={disabled}
      bankruptcy={bankruptcy}
      onTake={() => undefined}
      onBankruptcy={() => undefined}
    />,
  );
}

function markerButton({ disabled = false } = {}): string {
  const markup = offer("none", disabled);
  const button = markup.match(/<button[^>]*>.*?<\/button>/);
  if (button === null) {
    throw new Error("No button in the markup");
  }
  return button[0];
}

describe("MarkerOffer", () => {
  it("names the marker's amount on its button", () => {
    expect(markerButton()).toContain("Take a marker · 1,000");
  });

  it("gives its button the M key", () => {
    expect(markerButton()).toContain('aria-keyshortcuts="M"');
  });

  it("can be off while the table can't hear you", () => {
    expect(markerButton({ disabled: true })).toContain('disabled=""');
  });

  it("offers bankruptcy beside the marker with no seat", () => {
    expect(offer("open").match(/<button/g)).toHaveLength(2);
  });

  it("says to leave your seat for bankruptcy", () => {
    expect(offer("afterLeaving")).toContain(
      "leave your seat to declare bankruptcy",
    );
  });

  it("doesn't mention bankruptcy when you can't declare it", () => {
    expect(offer("none").toLowerCase()).not.toContain("bankruptcy");
  });
});
