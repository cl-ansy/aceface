import { describe, expect, it } from "vitest";

import {
  accountFieldsSchema,
  FAILURE_TEXT,
  failureField,
} from "@/account/accountText";
import type { AccountField } from "@/account/accountText";

import { durationText, GUESS_WINDOW_SECONDS } from "../../apiContract.ts";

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

describe("a current password", () => {
  it.each([
    [1, true],
    [128, true],
    [129, false],
  ])("of %i characters: %s", (length, expected) => {
    expect(isAccepted("currentPassword", "a".repeat(length))).toBe(expected);
  });

  it("is wrong when it's longer than any password", () => {
    const { error } = accountFieldsSchema(["currentPassword"]).safeParse({
      ...EMPTY,
      currentPassword: "a".repeat(129),
    });

    expect(error?.issues.map(({ message }) => message)).toEqual([
      "That isn’t your password. Check it and try again.",
    ]);
  });
});

it("a field the form doesn't show can be empty", () => {
  const fields = accountFieldsSchema(["email"]).safeParse({
    ...EMPTY,
    email: "ada@example.com",
  });

  expect(fields.success).toBe(true);
});

describe("the field a failure shows under", () => {
  it("is the current password after too many wrong ones", () => {
    expect(
      failureField("tooManyGuesses", ["currentPassword", "newPassword"]),
    ).toBe("currentPassword");
  });

  it("is the last one shown for a failure with no field of its own", () => {
    expect(failureField("noAnswer", ["currentPassword", "newPassword"])).toBe(
      "newPassword",
    );
  });
});

describe("a failure's text", () => {
  it("says how long to wait after too many wrong passwords", () => {
    expect(FAILURE_TEXT.tooManyGuesses).toContain("Wait 15 minutes");
    expect(FAILURE_TEXT.tooManyGuesses).toContain(
      `Wait ${durationText(GUESS_WINDOW_SECONDS)}`,
    );
  });

  it("says where to ask for a new link to save a guest", () => {
    expect(FAILURE_TEXT.badSaveLink).toContain("in the browser you play in");
  });

  it("says which punctuation a name can have", () => {
    expect(FAILURE_TEXT.nameNotAllowed).toContain(
      "'\u00a0&\u00a0!\u00a0?\u00a0-",
    );
  });

  it("says which words a name can't have", () => {
    expect(FAILURE_TEXT.nameNotAllowed).toContain(
      "no swearing or words like guest or admin",
    );
  });

  it("says when more emails can be sent", () => {
    expect(FAILURE_TEXT.tooManyEmails).toContain("in 24 hours");
  });
});
