import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarkerOffer } from "@/scene/blackjack/MarkerOffer";

function markerButton({ disabled = false } = {}): string {
  const markup = renderToStaticMarkup(
    <MarkerOffer disabled={disabled} onTake={() => undefined} />,
  );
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
});
