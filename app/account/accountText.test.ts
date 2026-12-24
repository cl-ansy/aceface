import { describe, expect, it } from "vitest";

import { accountFieldsSchema } from "@/account/accountText";
import type { AccountField } from "@/account/accountText";

const EMPTY = { email: "", currentPassword: "", newPassword: "", name: "" };

function isAccepted(field: AccountField, text: string): boolean {
  return accountFieldsSchema([field]).safeParse({ ...EMPTY, [field]: text })
    .success;
}

describe("the email field", () => {
  it("takes an address as a phone's keyboard leaves it", () => {
    const fields = accountFieldsSchema(["email"]).parse({
      ...EMPTY,
      email: " Ada@Example.com ",
    });

    expect(fields.email).toBe("ada@example.com");
  });

  it.each(["", "ada", "ada@example"])("refuses %j", (email) => {
    expect(isAccepted("email", email)).toBe(false);
  });
});

describe("a new password", () => {
  it.each([
    [7, false],
    [8, true],
    [128, true],
    [129, false],
  ])("of %i characters: %s", (length, expected) => {
    expect(isAccepted("newPassword", "a".repeat(length))).toBe(expected);
  });

  it("keeps its spaces", () => {
    const newPassword = "  correct horse  ";

    const fields = accountFieldsSchema(["newPassword"]).parse({
      ...EMPTY,
      newPassword,
    });

    expect(fields.newPassword).toBe(newPassword);
  });
});

describe("a new name", () => {
  it("loses the spaces around it", () => {
    const fields = accountFieldsSchema(["name"]).parse({
      ...EMPTY,
      name: " Ada Lovelace ",
    });

    expect(fields.name).toBe("Ada Lovelace");
  });

  it("can't be only spaces", () => {
    expect(isAccepted("name", "  ")).toBe(false);
  });
});

it("a current password can be any length, since only the server knows it", () => {
  expect(isAccepted("currentPassword", "short")).toBe(true);
});

it("a field the form doesn't show can be empty", () => {
  const fields = accountFieldsSchema(["email"]).safeParse({
    ...EMPTY,
    email: "ada@example.com",
  });

  expect(fields.success).toBe(true);
});
