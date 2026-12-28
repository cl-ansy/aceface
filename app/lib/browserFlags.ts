/*
 * Yes-or-no facts this browser keeps, for every tab or for one tab's session.
 * Where storage is blocked they read as no and aren't kept.
 */

type FlagStorage = "localStorage" | "sessionStorage";

const SET = "1";

export function hasFlag(
  key: string,
  storage: FlagStorage = "localStorage",
): boolean {
  try {
    return globalThis[storage].getItem(key) === SET;
  } catch {
    return false;
  }
}

export function setFlag(
  key: string,
  storage: FlagStorage = "localStorage",
): void {
  try {
    globalThis[storage].setItem(key, SET);
  } catch {
    // Blocked, or full.
  }
}

export function clearFlag(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Blocked, so it was never set.
  }
}
