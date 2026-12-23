import { expect, it } from "vitest";

import { BAR_BREAKPOINT_REM } from "@/lib/viewport";
import globalsCss from "@/styles/globals.css?raw";

it("keeps the phone query at the breakpoint the styles use", () => {
  expect(globalsCss).toContain(`--breakpoint-bar: ${BAR_BREAKPOINT_REM}rem;`);
});
