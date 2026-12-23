import { z } from "zod";

import { request } from "@/session/request";

const TABLES_PATH = "/api/tables";
const NOT_FOUND = 404;
const TOO_MANY_REQUESTS = 429;

export type TableRequestFailure = "tooManyTables" | "noAnswer" | "failed";

export type NewTableAnswer =
  | { readonly kind: "made"; readonly code: string }
  | { readonly kind: "failed"; readonly reason: TableRequestFailure };

export type TableLookup =
  | { readonly kind: "found"; readonly code: string }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly reason: "noAnswer" | "failed" };

const tableSchema = z.object({ code: z.string() });

/** Makes a table. It's never sent again by itself: each one that arrives makes another. */
export async function requestNewTable(): Promise<NewTableAnswer> {
  const response = await request(TABLES_PATH, { method: "POST" });
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (response.status === TOO_MANY_REQUESTS) {
    return { kind: "failed", reason: "tooManyTables" };
  }
  const code = await codeIn(response);
  return code === null
    ? { kind: "failed", reason: "failed" }
    : { kind: "made", code };
}

/** Whether a code has a table. Only a 404 means it hasn't. */
export async function findTable(code: string): Promise<TableLookup> {
  const response = await request(
    `${TABLES_PATH}?code=${encodeURIComponent(code)}`,
    { cache: "no-store" },
  );
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (response.status === NOT_FOUND) {
    return { kind: "missing" };
  }
  const found = await codeIn(response);
  return found === null
    ? { kind: "failed", reason: "failed" }
    : { kind: "found", code: found };
}

async function codeIn(response: Response): Promise<string | null> {
  if (!response.ok) {
    return null;
  }
  try {
    return tableSchema.parse(await response.json()).code;
  } catch {
    return null;
  }
}
