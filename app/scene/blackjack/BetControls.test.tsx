import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";

import { BetControls, OutsideChips } from "@/scene/blackjack/BetControls";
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

describe("OutsideChips", () => {
  const SHOWN = [5, 10, 25, 50, 100] as const;

  it("lists the bet's chips outside the five, largest first", () => {
    const markup = renderToStaticMarkup(
      <OutsideChips chips={[1, 500, 25, 1, 1000]} shown={SHOWN} />,
    );

    const names = [...markup.matchAll(/class="sr-only">([^<]*)</g)].map(
      (match) => match[1],
    );
    expect(names).toEqual(["1 of 1000", "1 of 500", "2 of 1"]);
  });

  it("renders nothing when the five hold every chip", () => {
    const markup = renderToStaticMarkup(
      <OutsideChips chips={[5, 25, 25]} shown={SHOWN} />,
    );

    expect(markup).toBe("");
  });
});
