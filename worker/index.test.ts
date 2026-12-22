import { exports } from "cloudflare:workers";
import { describe, expect, test } from "vitest";

const ORIGIN = "https://gambaly.com";

describe("router", () => {
  test("an unknown API path is not found", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/api/nothing`);

    expect(response.status).toBe(404);
  });

  test("a table's socket path asks for an upgrade", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/table/main/socket`);

    expect(response.status).toBe(426);
  });

  test("an unknown table path is not found", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/table/main`);

    expect(response.status).toBe(404);
  });
});
