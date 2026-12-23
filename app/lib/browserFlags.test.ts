import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearFlag, hasFlag, setFlag } from "@/lib/browserFlags";
import { blockLocalStorage, stubLocalStorage } from "@/lib/testing/fakeStorage";

const KEY = "gambaly.aFlag";

beforeEach(() => {
  stubLocalStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("starts as no", () => {
  expect(hasFlag(KEY)).toBe(false);
});

it("is kept once set", () => {
  setFlag(KEY);

  expect(hasFlag(KEY)).toBe(true);
});

it("is no again once cleared", () => {
  setFlag(KEY);
  clearFlag(KEY);

  expect(hasFlag(KEY)).toBe(false);
});

describe("where storage is blocked", () => {
  beforeEach(blockLocalStorage);

  it("reads as no", () => {
    expect(hasFlag(KEY)).toBe(false);
  });

  it.each([
    ["set", setFlag],
    ["clear", clearFlag],
  ])("can still be asked to %s", (_name, change) => {
    expect(() => change(KEY)).not.toThrow();
  });
});
