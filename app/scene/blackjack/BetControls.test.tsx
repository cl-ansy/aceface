import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";

import { BetControls } from "@/scene/blackjack/BetControls";
import { chipWindow } from "@/scene/blackjack/chipWindow";

const FIFTY_THOUSAND_CREDITS_CENTS = 5_000_000;

function arrowAt(markup: string, name: string): string {
  const arrow = markup.match(
    new RegExp(`<button[^>]*aria-label="${name}"[^>]*>`),
  );
  if (arrow === null) {
    throw new Error(`No ${name} arrow in the markup`);
  }
  return arrow[0];
}

function renderAtLargestChips(): string {
  const chipRow = chipWindow(
    DEFAULT_TABLE_RULES,
    FIFTY_THOUSAND_CREDITS_CENTS,
    null,
    true,
  );
  return renderToStaticMarkup(
    <BetControls
      rules={DEFAULT_TABLE_RULES}
      chips={[]}
      bet={null}
      balanceCents={FIFTY_THOUSAND_CREDITS_CENTS}
      chipRow={chipRow}
      onChips={() => undefined}
      onSlide={() => undefined}
    />,
  );
}

describe("BetControls' arrows at the table's largest chips", () => {
  it("mark the larger arrow aria-disabled", () => {
    const arrow = arrowAt(renderAtLargestChips(), "Larger chips");

    expect(arrow).toContain('aria-disabled="true"');
  });

  it("keep the larger arrow focusable", () => {
    const arrow = arrowAt(renderAtLargestChips(), "Larger chips");

    expect(arrow).not.toMatch(/\sdisabled=""/);
  });
});
