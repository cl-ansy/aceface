// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";

import { isOverlayOpen, isTextEntry } from "@/scene/common/hud/tableKeys";

afterEach(() => {
  document.body.replaceChildren();
});

describe("isTextEntry", () => {
  it("counts a text input", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "text" })).toBe(true);
  });

  it("counts a numeric input", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "number" })).toBe(true);
  });

  it("leaves out a button", () => {
    expect(isTextEntry({ tagName: "BUTTON" })).toBe(false);
  });

  it("leaves out a checkbox", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "checkbox" })).toBe(false);
  });

  it("counts a select", () => {
    expect(isTextEntry({ tagName: "SELECT" })).toBe(true);
  });

  it("counts an editable element", () => {
    expect(isTextEntry({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
});

describe("isOverlayOpen", () => {
  it.each(["dialog", "alertdialog", "menu"])("counts an open %s", (role) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", role);
    document.body.append(overlay);

    expect(isOverlayOpen()).toBe(true);
  });

  it("says no with nothing open", () => {
    expect(isOverlayOpen()).toBe(false);
  });
});
