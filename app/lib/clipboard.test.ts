import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "@/lib/clipboard";

const LINK = "https://gambaly.com/t/ABC234";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("copyText", () => {
  it("puts the text on the clipboard", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    await copyText(LINK);

    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it("says when the browser refuses", async () => {
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: () => Promise.reject(new DOMException("NotAllowed")),
      },
    });

    expect(await copyText(LINK)).toBe(false);
  });

  it("says when the browser has no clipboard", async () => {
    vi.stubGlobal("navigator", {});

    expect(await copyText(LINK)).toBe(false);
  });
});
