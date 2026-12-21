import { describe, expect, it } from "vitest";

import globalsCss from "@/styles/globals.css?raw";

describe("SM_BREAKPOINT_REM", () => {
  it("stays Tailwind's default, which globals.css leaves alone", () => {
    expect(globalsCss).not.toContain("--breakpoint-sm");
  });
});
