import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "@/components/ui/Button";

describe("Button with a shortcut", () => {
  const markup = renderToStaticMarkup(<Button shortcut="H">Hit</Button>);

  it("tells assistive tech its key", () => {
    expect(markup).toMatch(/<button[^>]*aria-keyshortcuts="H"/);
  });

  it("shows its key's letter", () => {
    expect(markup).toMatch(/>Hit<span aria-hidden="true"[^>]*>H<\/span>/);
  });
});

it("tells only assistive tech an icon's key", () => {
  const markup = renderToStaticMarkup(
    <Button variant="icon" shortcut="U" aria-label="Undo" />,
  );

  expect(markup).toMatch(/^<button[^>]*aria-keyshortcuts="U"[^>]*><\/button>$/);
});

describe("Button for the best play", () => {
  const markup = renderToStaticMarkup(<Button isBest>Hit</Button>);

  it("has the mark its ring is drawn on", () => {
    expect(markup).toMatch(/<button[^>]*data-best="true"/);
  });

  it("says so to a screen reader", () => {
    expect(markup).toContain('<span class="sr-only">(best play)</span>');
  });
});

describe("Button with neither", () => {
  it("has only its label", () => {
    expect(renderToStaticMarkup(<Button>Hit</Button>)).toMatch(
      /^<button type="button" class="[^"]*">Hit<\/button>$/,
    );
  });
});
