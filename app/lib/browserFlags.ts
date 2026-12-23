/*
 * Yes-or-no facts this browser keeps for every tab. Where storage is blocked
 * they read as no and aren't kept.
 */

const SET = "1";

export function hasFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === SET;
  } catch {
    return false;
  }
}

export function setFlag(key: string): void {
  try {
    localStorage.setItem(key, SET);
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
