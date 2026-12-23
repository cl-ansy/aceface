import { describe, expect, it } from "vitest";

import { codeFieldsSchema, emailFieldsSchema } from "@/account/accountText";

describe("the email field", () => {
  it("takes an address as a phone's keyboard leaves it", () => {
    expect(emailFieldsSchema.parse({ email: " Ada@Example.com " })).toEqual({
      email: "ada@example.com",
    });
  });

  it.each(["", "ada", "ada@example"])("refuses %j", (email) => {
    expect(emailFieldsSchema.safeParse({ email }).success).toBe(false);
  });
});

describe("the code field", () => {
  it("takes a code pasted with spaces", () => {
    expect(codeFieldsSchema.parse({ code: " 123 456 " })).toEqual({
      code: "123456",
    });
  });

  it.each(["", "12345", "1234567", "12345a"])("refuses %j", (code) => {
    expect(codeFieldsSchema.safeParse({ code }).success).toBe(false);
  });
});
