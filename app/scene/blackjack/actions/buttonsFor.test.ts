import { describe, expect, it } from "vitest";

import { buttonsFor } from "@/scene/blackjack/actions/buttonsFor";

describe("buttonsFor", () => {
  it("leaves out leave", () => {
    expect(buttonsFor(["leave"])).toEqual([]);
  });

  it("offers to take or decline insurance", () => {
    const actions = buttonsFor(["insurance"]).map(({ action }) => action);

    expect(actions).toEqual([
      { type: "insurance", take: true },
      { type: "insurance", take: false },
    ]);
  });

  it("keeps the order of the legal actions", () => {
    const labels = buttonsFor(["hit", "stand", "double"]).map(
      ({ label }) => label,
    );

    expect(labels).toEqual(["Hit", "Stand", "Double"]);
  });
});
