import { describe, expect, it } from "vitest";

import { cn, TEXT_SIZES } from "@/lib/utils";
import globalsCss from "@/styles/globals.css?raw";

describe("cn", () => {
  it("knows every text size in globals.css", () => {
    const sizes = [...globalsCss.matchAll(/--text-((?:(?!--)[a-z-])+): /g)].map(
      ([, size]) => size,
    );

    expect(TEXT_SIZES).toEqual(sizes);
  });

  it("keeps a text size beside a text color", () => {
    expect(cn("text-action", "text-accent")).toBe("text-action text-accent");
  });

  it("lets a later text size win", () => {
    expect(cn("text-action", "text-side")).toBe("text-side");
  });
});
