import { describe, expect, it } from "vitest";

import { MAIN_TABLE, tableAt, tablePath } from "@/connection/tablePath";

describe("tableAt", () => {
  it.each(["/t/ABC234", "/t/abc234", "/t/aBc234/"])(
    "reads the code in %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe("ABC234");
    },
  );

  it.each(["/", "/t", "/t/", "/t/ABC234/socket", "/t/ABC%20234", "/x/ABC234"])(
    "is main at %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe(MAIN_TABLE);
    },
  );
});

describe("tablePath", () => {
  it.each([MAIN_TABLE, "ABC234"])("leads back to %s", (table) => {
    expect(tableAt(tablePath(table))).toBe(table);
  });
});
