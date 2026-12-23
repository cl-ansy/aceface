import { describe, expect, it } from "vitest";

import { MAIN_TABLE, tableAt, tablePath } from "@/connection/tablePath";

describe("tableAt", () => {
  it.each(["/t/ABC234", "/t/abc234", "/t/aBc234/"])(
    "reads the code in %s",
    (pathname) => {
      expect(tableAt(pathname)).toBe("ABC234");
    },
  );

  it.each([
    ["/t/ABC234.", "ABC234."],
    ["/t/ABC%20234", "ABC%20234"],
    ["/t/%E0%A4%A", "%E0%A4%A"],
  ])("leaves %s for the server to refuse", (pathname, code) => {
    expect(tableAt(pathname)).toBe(code);
  });

  it.each(["/", "/t", "/t/", "/t/ABC234/socket", "/x/ABC234"])(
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
