import { expect, it } from "vitest";

import { readAsset } from "@/lib/testing/readAsset";

it("says which file is missing and how to get it", async () => {
  await expect(readAsset("/assets/game/models/None.glb")).rejects.toThrow(
    "public/assets/game/models/None.glb is missing. Run pnpm assets:pull.",
  );
});
