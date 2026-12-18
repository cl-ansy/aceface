import { afterEach, describe, expect, it, vi } from "vitest";

import { createTableConnection } from "@/connection/createTableConnection";
import { INITIAL_VIEW } from "@/connection/LocalTable";
import type { TableMessage } from "@/connection/TableConnection";

describe("createTableConnection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates a local table when VITE_TABLE_CONNECTION is unset", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", undefined);
    const listener = vi.fn<(message: TableMessage) => void>();

    createTableConnection().subscribe(listener);
    await Promise.resolve();

    expect(listener).toHaveBeenCalledWith({
      kind: "snapshot",
      view: INITIAL_VIEW,
    });
  });

  it("throws on an unknown connection kind", () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "remote");

    expect(() => createTableConnection()).toThrow(
      "Unknown VITE_TABLE_CONNECTION: remote",
    );
  });
});
