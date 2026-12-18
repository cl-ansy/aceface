import { createLocalTable } from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";

const LOCAL_CONNECTION = "local";

export function createTableConnection(): TableConnection {
  const kind = import.meta.env.VITE_TABLE_CONNECTION ?? LOCAL_CONNECTION;
  if (kind === LOCAL_CONNECTION) {
    return createLocalTable();
  }
  throw new Error(`Unknown VITE_TABLE_CONNECTION: ${kind}`);
}
