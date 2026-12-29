const CONNECTION_KINDS = ["remote", "local"] as const;
type ConnectionKind = (typeof CONNECTION_KINDS)[number];

/** Whether the page plays on the server, the default, or in the browser. */
export function connectionKind(): ConnectionKind {
  const wanted = import.meta.env.VITE_TABLE_CONNECTION ?? "remote";
  const kind = CONNECTION_KINDS.find((known) => known === wanted);
  if (kind === undefined) {
    throw new Error(`Unknown VITE_TABLE_CONNECTION: ${wanted}`);
  }
  return kind;
}
