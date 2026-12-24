import { cuss } from "cuss";
import { describe, expect, test } from "vitest";

import { MAX_TABLE_NAME_LENGTH } from "../../apiContract.ts";
import { isTableNameAllowed, tidyTableName } from "./tableNames.ts";

describe("a tidied name", () => {
  test("has no spaces around it", () => {
    expect(tidyTableName("  Night Owls ")).toBe("Night Owls");
  });

  test("has one space for a run of them", () => {
    expect(tidyTableName("Night   Owls")).toBe("Night Owls");
  });

  test("is empty when it was only spaces", () => {
    expect(tidyTableName("   ")).toBe("");
  });
});

describe("a name is allowed", () => {
  test.each([
    "Night Owls",
    "Ada's Table",
    "Hit & Run",
    "Ready? Go!",
    "Table 21 - Late",
    "Class Act",
    "Scunthorpe",
    "Cocktail Hour",
    "Spicy Hands",
    "Gobbledygook",
    "All-In",
    "Double-Down",
    "Pass-It-On",
    "Rock 'n' Roll",
    "Q & A",
    "J Q K A",
    "7 7 7",
    "Let's Hit It",
    "Raccoon",
    "Tycoon",
    "Cocoon",
    "Japan",
    "Pakistan",
    "Beanery",
    "Pollywog",
    "Ashkenazi",
    "White Powder",
    "Flower Power",
    "Sky's the Limit",
    "Table 14",
  ])("when it's %s", (name) => {
    expect(isTableNameAllowed(name)).toBe(true);
  });

  test("at its longest", () => {
    expect(isTableNameAllowed("n".repeat(MAX_TABLE_NAME_LENGTH))).toBe(true);
  });
});

describe("a name is refused", () => {
  test("past its longest", () => {
    expect(isTableNameAllowed("n".repeat(MAX_TABLE_NAME_LENGTH + 1))).toBe(
      false,
    );
  });

  test.each([
    "Café",
    "Вечер",
    "Night_Owls",
    "a.com",
    "<b>Owls</b>",
    "Owls 🦉",
    "Night\tOwls",
    "Night\nOwls",
  ])("for the characters in %j", (name) => {
    expect(isTableNameAllowed(name)).toBe(false);
  });

  test.each([
    "fuck",
    "Shit Table",
    "FUUUCK",
    "sh1t",
    "kick ass",
    "Total Crap",
    "Crap's Table",
  ])("for the words in %s", (name) => {
    expect(isTableNameAllowed(name)).toBe(false);
  });

  test.each([
    "f u c k",
    "f - u - c - k",
    "F'uck",
    "fu-ck",
    "f&u&c&k you",
    "s-h-i-t",
    "c r a p",
    "c-r-a-p",
    "Cr'ap",
  ])("for the spelling of %s", (name) => {
    expect(isTableNameAllowed(name)).toBe(false);
  });

  // The package has the slurs, so none has to be typed out here.
  describe("for every word cuss is sure of", () => {
    const words = Object.keys(cuss).filter((word) => cuss[word] === 2);

    test.each<[string, (word: string) => string]>([
      ["alone", (word) => word],
      ["in capitals", (word) => word.toUpperCase()],
      ["among others", (word) => `my ${word} club`],
      ["with an 's", (word) => `${word}'s`],
      ["with punctuation after it", (word) => `${word}!`],
      ["with hyphens for spaces", (word) => word.replaceAll(" ", "-")],
      ["with hyphens in it", (word) => word.split("").join("-")],
    ])("%s", (_, spell) => {
      const names = words
        .map(spell)
        .filter((name) => name.length <= MAX_TABLE_NAME_LENGTH);

      expect(names.length).toBeGreaterThan(0);
      expect(names.filter(isTableNameAllowed)).toEqual([]);
    });

    test("with spaces in it", () => {
      const names = words
        .filter((word) => !word.includes(" "))
        .map((word) => word.split("").join(" "))
        .filter((name) => name.length <= MAX_TABLE_NAME_LENGTH);

      expect(names.filter(isTableNameAllowed)).toEqual([]);
    });
  });
});
