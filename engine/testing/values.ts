/** Freezes the state all the way down, so a reducer that writes to its input throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

/** The path of the first place two plain values differ, or null when they're equal. */
export function firstDifference(
  actual: unknown,
  expected: unknown,
  path = "view",
): string | null {
  if (Object.is(actual, expected)) {
    return null;
  }
  if (
    typeof actual !== "object" ||
    typeof expected !== "object" ||
    actual === null ||
    expected === null ||
    Array.isArray(actual) !== Array.isArray(expected)
  ) {
    return `${path}: ${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`;
  }
  const actualEntries = new Map<string, unknown>(Object.entries(actual));
  const expectedEntries = new Map<string, unknown>(Object.entries(expected));
  const keys = new Set([...actualEntries.keys(), ...expectedEntries.keys()]);
  for (const key of keys) {
    const difference = firstDifference(
      actualEntries.get(key),
      expectedEntries.get(key),
      `${path}.${key}`,
    );
    if (difference !== null) {
      return difference;
    }
  }
  return null;
}
