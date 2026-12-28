export type LogDetails = Readonly<
  Record<string, string | number | null | undefined | ReadonlyArray<string>>
>;

/** Writes a table's log lines, each one line of JSON. Never pass it a card or the shoe's order. */
export type TableLog = {
  readonly logInfo: (log: string, details: LogDetails) => void;
  readonly logError: (
    log: string,
    error: unknown,
    details?: LogDetails,
  ) => void;
};

export function createTableLog(table: string): TableLog {
  return {
    logInfo(log, details) {
      console.info(JSON.stringify({ log, table, ...details }));
    },
    logError(log, error, details = {}) {
      const cause = error instanceof Error ? error.stack : String(error);
      console.error(JSON.stringify({ log, table, ...details, error: cause }));
    },
  };
}
