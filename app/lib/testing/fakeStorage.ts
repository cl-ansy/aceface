import { vi } from "vitest";

type StorageName = "localStorage" | "sessionStorage";

function stubStorage(name: StorageName): void {
  const items = new Map<string, string>();
  vi.stubGlobal(name, {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
}

/** Gives the test a localStorage of its own, which vi.unstubAllGlobals takes back. */
export function stubLocalStorage(): void {
  stubStorage("localStorage");
}

/** The same for sessionStorage. Stubbing it again starts a new session. */
export function stubSessionStorage(): void {
  stubStorage("sessionStorage");
}

function refuse(): never {
  throw new DOMException("Storage is blocked", "SecurityError");
}

function blockStorage(name: StorageName): void {
  vi.stubGlobal(name, {
    getItem: refuse,
    setItem: refuse,
    removeItem: refuse,
  });
}

/** A browser that blocks storage throws as soon as it's read. */
export function blockLocalStorage(): void {
  blockStorage("localStorage");
}

export function blockSessionStorage(): void {
  blockStorage("sessionStorage");
}
