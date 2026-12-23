import { vi } from "vitest";

/** Gives the test a localStorage of its own, which vi.unstubAllGlobals takes back. */
export function stubLocalStorage(): void {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
}

function refuse(): never {
  throw new DOMException("Storage is blocked", "SecurityError");
}

/** A browser that blocks storage throws as soon as it's read. */
export function blockLocalStorage(): void {
  vi.stubGlobal("localStorage", {
    getItem: refuse,
    setItem: refuse,
    removeItem: refuse,
  });
}
