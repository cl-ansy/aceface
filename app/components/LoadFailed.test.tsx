import { Suspense } from "react";
import type { ComponentType } from "react";
import { prerender } from "react-dom/static";
import { expect, it } from "vitest";

import { orLoadFailed } from "@/components/LoadFailed";

const Form = () => <p>The form</p>;
const FormFailed = () => <p>No form</p>;

function goneChunk(): Promise<{ default: typeof Form }> {
  return Promise.reject(
    new TypeError("Failed to fetch dynamically imported module"),
  );
}

async function markupOf(Part: ComponentType): Promise<string> {
  const { prelude } = await prerender(
    <Suspense fallback={null}>
      <Part />
    </Suspense>,
  );
  return new Response(prelude).text();
}

it("shows the part once its chunk loads", async () => {
  const Part = orLoadFailed(async () => ({ default: Form }));

  expect(await markupOf(Part)).toContain("The form");
});

it("says so instead of failing the table when the chunk is gone", async () => {
  expect(await markupOf(orLoadFailed(goneChunk))).toContain(
    "This didn’t load.",
  );
});

it("shows the part's own note when it has one", async () => {
  expect(await markupOf(orLoadFailed(goneChunk, FormFailed))).toContain(
    "No form",
  );
});
