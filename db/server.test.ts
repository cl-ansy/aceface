import { expect, test } from "vitest";

import { loopbackUrl } from "./server.ts";

test.each([
  "postgres://postgres:a-password@127.0.0.1:5432/postgres",
  "postgres://postgres:a-password@localhost/postgres",
  "postgres://postgres:a-password@[::1]:5432/postgres",
])("takes a server on this machine, %s", (url) => {
  expect(loopbackUrl(url)).toBe(url);
});

test.each([
  "postgres://postgres:a-password@db.example.com:5432/postgres",
  "postgres://postgres:a-password@127.0.0.1.example.com/postgres",
  "postgres://postgres:a-password@127.0.0.1/postgres?host=db.example.com",
])("refuses a server anywhere else, %s", (url) => {
  expect(() => loopbackUrl(url)).toThrow("has to be a server on this machine");
});
