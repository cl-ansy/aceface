import { expect, test } from "vitest";

import { isPreviewOwnerUrl } from "./reset.ts";

test("takes the preview owner's URL", () => {
  expect(
    isPreviewOwnerUrl(
      "postgres://aceface_owner.v1ozemm2j5k3:a-password@db.example.com/aceface",
    ),
  ).toBe(true);
});

test.each([
  "postgres://aceface_owner.production:a-password@db.example.com/aceface",
  "postgres://aceface_owner:a-password@db.example.com/aceface",
  "postgres://aceface_worker.v1ozemm2j5k3:a-password@db.example.com/aceface",
  "postgres://aceface_owner.v1ozemm2j5k3:a-password@db.example.com/aceface?user=aceface_owner.production",
])("refuses another login's URL, %s", (url) => {
  expect(isPreviewOwnerUrl(url)).toBe(false);
});
